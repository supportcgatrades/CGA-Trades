import "dotenv/config";
import express, { Request, Response, NextFunction } from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { query } from "./src/lib/db.js";
import { hashPassword, comparePassword, generateToken, verifyToken, AuthUser } from "./src/lib/auth_utils.js";
import { ROIEngine } from "./src/services/roiService.js";
import admin from "firebase-admin";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import fs from "fs";
import crypto from "crypto";
import {
  getSupportEngineHealthStatus,
  processRuleBasedSupportRequest,
} from "./src/services/aiChatCore.js";
import {
  reconcileResolvedSupportTicketsViaAdminDb,
  reconcileResolvedSupportTicketsWithToken,
} from "./src/services/supportClosureCore.js";
import {
  canAccessSupportTicket,
  getAllowedAdminModules,
  hasModulePermission,
  isDelegatedAdminActive,
  resolveTimestampMs,
} from "./src/utils/adminPermissions.js";
import type {
  AdminAction,
  AdminAssignmentRecord,
  AdminModuleKey,
} from "./src/types/adminAccess.js";

// --- VALIDATION SCHEMAS ---
const SignupSchema = z.object({
  fullName: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

const PinSchema = z.object({
  pin: z.string().length(6).regex(/^\d+$/),
});

const InvestmentSchema = z.object({
  planId: z.string(),
  amount: z.number().positive(),
  roiRate: z.number().positive(),
});

// --- RATE LIMITERS ---
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10, // Limit each IP to 10 requests per window
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  validate: { trustProxy: false },
  message: { error: "Too many login/signup attempts. Please try again later." }
});

const apiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  limit: 60, // 60 requests per minute
  standardHeaders: 'draft-7',
  validate: { trustProxy: false },
  legacyHeaders: false,
});

// Extend Request to include user
interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const authenticate = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });
  
  const decoded = verifyToken(token);
  if (!decoded) return res.status(401).json({ error: "Invalid token" });
  
  req.user = decoded;
  next();
};

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set("trust proxy", 1);
  app.use(cors());
  app.use(helmet({
    contentSecurityPolicy: false,
  }));
  app.use(express.json());
  app.use("/api/", apiLimiter);

  // --- PERSISTENT SUPPORT ATTACHMENT STORAGE (.data/support_attachments) ---
  const SUPPORT_ATTACHMENTS_BASE_DIR = path.resolve(process.cwd(), ".data", "support_attachments");
  fs.mkdirSync(SUPPORT_ATTACHMENTS_BASE_DIR, { recursive: true });

  const SAFE_SUPPORT_ID_RE = /^[a-zA-Z0-9_-]{3,128}$/;
  const ALLOWED_ATTACHMENT_MIMES = new Map<string, string>([
    ["image/jpeg", "jpg"],
    ["image/jpg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["image/gif", "gif"],
    ["application/pdf", "pdf"],
    ["text/plain", "txt"],
    ["application/msword", "doc"],
    ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ]);

  const validateAttachmentBinarySignature = (mimeType: string, buf: Buffer): boolean => {
    if (!buf || buf.length === 0) return false;
    if (mimeType === "image/png") {
      return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47
      );
    }
    if (mimeType === "image/jpeg" || mimeType === "image/jpg") {
      return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (mimeType === "image/gif") {
      return buf.length >= 6 && buf.subarray(0, 4).toString("ascii") === "GIF8";
    }
    if (mimeType === "image/webp") {
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
      );
    }
    if (mimeType === "application/pdf") {
      return buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
    }
    if (mimeType === "text/plain") {
      return !buf.subarray(0, Math.min(buf.length, 512)).includes(0x00);
    }
    if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
    }
    if (mimeType === "application/msword") {
      return (
        buf.length >= 4 &&
        ((buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) ||
          (buf[0] === 0x50 && buf[1] === 0x4b))
      );
    }
    return false;
  };

  const resolveAttachmentPaths = (ticketId: string, attachmentId: string) => {
    const ticketDir = path.resolve(SUPPORT_ATTACHMENTS_BASE_DIR, ticketId);
    if (!ticketDir.startsWith(SUPPORT_ATTACHMENTS_BASE_DIR + path.sep)) {
      throw new Error("Invalid ticket directory path.");
    }
    const metaPath = path.resolve(ticketDir, `${attachmentId}.meta.json`);
    const binPath = path.resolve(ticketDir, `${attachmentId}.bin`);
    if (
      !metaPath.startsWith(ticketDir + path.sep) ||
      !binPath.startsWith(ticketDir + path.sep)
    ) {
      throw new Error("Invalid attachment file path.");
    }
    return { ticketDir, metaPath, binPath };
  };

  // --- PERSISTENT PROFILE PHOTO FALLBACK STORAGE (.data/profile_photos) ---
  const PROFILE_PHOTOS_BASE_DIR = path.resolve(process.cwd(), ".data", "profile_photos");
  fs.mkdirSync(PROFILE_PHOTOS_BASE_DIR, { recursive: true });
  const ALLOWED_PROFILE_PHOTO_MIMES = new Map<string, string>([
    ["image/jpeg", "jpg"],
    ["image/jpg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
  ]);
  const resolveProfilePhotoPaths = (uid: string, fileName: string) => {
    const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, "");
    const safeFile = fileName.replace(/[^a-zA-Z0-9._-]/g, "");
    if (!safeUid || !safeFile) {
      throw new Error("Invalid profile photo path.");
    }
    const userDir = path.resolve(PROFILE_PHOTOS_BASE_DIR, safeUid);
    if (!userDir.startsWith(PROFILE_PHOTOS_BASE_DIR + path.sep)) {
      throw new Error("Invalid profile photo directory.");
    }
    const filePath = path.resolve(userDir, safeFile);
    const metaPath = path.resolve(userDir, `${safeFile}.meta.json`);
    if (
      !filePath.startsWith(userDir + path.sep) ||
      !metaPath.startsWith(userDir + path.sep)
    ) {
      throw new Error("Invalid profile photo target path.");
    }
    return { userDir, filePath, metaPath, safeUid, safeFile };
  };

  // --- PUBLIC AUTH ROUTES ---
  app.post("/api/auth/signup", authLimiter, async (req, res) => {
    try {
      const { fullName, email, password } = SignupSchema.parse(req.body);
      const existing = await query("SELECT id FROM users WHERE email = $1", [email]);
      if (existing.rowCount! > 0) return res.status(400).json({ error: "Email already registered" });

      const hashed = await hashPassword(password);
      const userRes = await query(
        "INSERT INTO users (full_name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, email, role",
        [fullName, email, hashed]
      );
      
      const user = userRes.rows[0];
      await query("INSERT INTO wallets (user_id) VALUES ($1)", [user.id]);
      
      const token = generateToken(user);
      res.json({ token, user });
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0].message });
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/auth/login", authLimiter, async (req, res) => {
    try {
      const { email, password } = LoginSchema.parse(req.body);
      const userRes = await query("SELECT * FROM users WHERE email = $1", [email]);
      if (userRes.rowCount === 0) return res.status(400).json({ error: "Invalid credentials" });

      const user = userRes.rows[0];
      const valid = await comparePassword(password, user.password_hash);
      if (!valid) return res.status(400).json({ error: "Invalid credentials" });

      const token = generateToken({ id: user.id, email: user.email, role: user.role });
      res.json({ token, user: { id: user.id, email: user.email, role: user.role, fullName: user.full_name, hasPin: !!user.transaction_pin } });
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0].message });
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // --- TRANSACTION PIN ---
  app.post("/api/user/set-pin", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const { pin } = PinSchema.parse(req.body);
      const hashedPin = await hashPassword(pin);
      await query("UPDATE users SET transaction_pin = $1 WHERE id = $2", [hashedPin, req.user!.id]);
      res.json({ message: "Transaction PIN set successfully" });
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ error: "PIN must be 6 digits" });
      res.status(500).json({ error: "Failed to set PIN" });
    }
  });

  // --- PRIVATE USER & WALLET ROUTES ---
  app.get("/api/user/profile", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const userRes = await query(
        "SELECT u.id, u.full_name, u.email, u.tier, w.balance, w.withdrawable_balance FROM users u JOIN wallets w ON u.id = w.user_id WHERE u.id = $1",
        [req.user!.id]
      );
      res.json(userRes.rows[0]);
    } catch (err) {
      res.status(500).json({ error: "Database error" });
    }
  });

  // --- INVESTMENT ROUTES ---
  app.post("/api/investments/create", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const { planId, amount, roiRate } = InvestmentSchema.parse(req.body);
      const userId = req.user!.id;

      // 1. Check wallet balance
      const walletRes = await query("SELECT balance FROM wallets WHERE user_id = $1", [userId]);
      const balance = parseFloat(walletRes.rows[0].balance);
      
      if (balance < amount) return res.status(400).json({ error: "Insufficient balance" });

      // 2. Transact (Deduct and Create)
      await query("UPDATE wallets SET balance = balance - $1, total_invested = total_invested + $1 WHERE user_id = $2", [amount, userId]);
      
      const invRes = await query(
        "INSERT INTO investments (user_id, plan_id, amount, daily_roi_rate, status) VALUES ($1, $2, $3, $4, 'active') RETURNING *",
        [userId, planId, amount, roiRate]
      );

      await query(
        "INSERT INTO transactions (user_id, type, amount, status, metadata) VALUES ($1, 'investment', $2, 'completed', $3)",
        [userId, amount, JSON.stringify({ investmentId: invRes.rows[0].id, planId })]
      );

      res.json({ message: "Investment activated", investment: invRes.rows[0] });
    } catch (err) {
      if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0].message });
      res.status(500).json({ error: "Investment failed" });
    }
  });

  app.get("/api/investments", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const invs = await query("SELECT * FROM investments WHERE user_id = $1 ORDER BY created_at DESC", [req.user!.id]);
      res.json(invs.rows);
    } catch (err) {
      res.status(500).json({ error: "Fetch failed" });
    }
  });

  // --- PAYMENT METHOD ROUTING & REGIONAL ELIGIBILITY ---
  const NIGERIAN_BANKS = [
    {
      id: "opay",
      bankName: "Opay",
      accountNumber: "6550002094",
      accountName: "TAVARI WAVE NETWORK/CGA TRADES"
    }
  ];

  const ALLOWED_CRYPTO = {
    btc: {
      name: "Bitcoin (BTC)",
      network: "Native Bitcoin Network",
      address: "bc1p2mw24svf4yg5d6v4lxk5309jlcgcqjdagaefuc0adac9z4ys2p5qfq9t8t"
    },
    usdt: {
      name: "USDT (TRC20)",
      network: "TRON (TRC20)",
      address: "TJTym5Qs77hBEr2kEiJPVEQwR4kM2AosSG"
    }
  };

  const verifyNigeriaRegion = (country?: string, code?: string) => {
    if (!country && !code) return false;
    const c = (country || '').trim().toLowerCase();
    const cd = (code || '').trim().toUpperCase();
    return cd === 'NG' || cd === 'NGA' || c === 'nigeria' || c === 'the federal republic of nigeria' || c === 'ng' || c === 'nga';
  };

  const getRegionFromUser = async (req: Request): Promise<{ country: string; code: string; isNigeria: boolean }> => {
    // 1. Authoritative: Check Firebase ID Token and fetch verified account country from database
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = await admin.auth().verifyIdToken(token);
        if (decoded && adminDb) {
          const userDoc = await adminDb.collection('users').doc(decoded.uid).get();
          if (userDoc.exists) {
            const data = userDoc.data();
            const storedCountry = data?.country || data?.countryName || '';
            const storedCode = data?.country_code || data?.countryCode || '';
            const isNigeria = verifyNigeriaRegion(storedCountry, storedCode);
            return {
              country: isNigeria ? 'Nigeria' : storedCountry || 'Global',
              code: isNigeria ? 'NG' : storedCode || 'GL',
              isNigeria
            };
          }
        }
      } catch (e) {
        // Token decode failed silently, fallback to params
      }
    }

    // 2. Unauthenticated check from params without defaulting to Nigeria
    const paramCountry = (req.query.country as string) || (req.body?.country as string) || '';
    const paramCode = (req.query.code as string) || (req.body?.code as string) || '';
    const isNigeria = verifyNigeriaRegion(paramCountry, paramCode);

    return {
      country: isNigeria ? 'Nigeria' : paramCountry || 'Global',
      code: isNigeria ? 'NG' : paramCode || 'GL',
      isNigeria
    };
  };

  app.all("/api/payment/eligibility", async (req: Request, res: Response) => {
    try {
      const region = await getRegionFromUser(req);
      if (region.isNigeria) {
        return res.json({
          country: "Nigeria",
          countryCode: "NG",
          isNigeria: true,
          availableMethods: ["bank", "crypto"],
          bankAccounts: NIGERIAN_BANKS,
          cryptoOptions: ALLOWED_CRYPTO
        });
      } else {
        return res.json({
          country: region.country || "Global",
          countryCode: region.code || "GL",
          isNigeria: false,
          availableMethods: ["crypto"],
          bankAccounts: [],
          cryptoOptions: ALLOWED_CRYPTO
        });
      }
    } catch (err: any) {
      console.error("[Payment Eligibility Error]:", err);
      res.status(500).json({ error: "Failed to determine payment eligibility" });
    }
  });

  // --- DEPOSIT REQUEST ---
  app.post("/api/transactions/deposit", authenticate, async (req: AuthenticatedRequest, res) => {
    const { amount, method, referenceId } = req.body;
    try {
      // If bank method attempted, strictly enforce Nigeria region from authoritative account record
      if (method === 'bank' || method === 'bank_transfer') {
        const region = await getRegionFromUser(req);
        if (!region.isNigeria) {
          return res.status(403).json({ 
            error: "Bank transfer payment method is strictly available only for accounts registered in Nigeria." 
          });
        }
      }

      await query(
        "INSERT INTO transactions (user_id, type, amount, status, reference_id, metadata) VALUES ($1, 'deposit', $2, 'pending', $3, $4)",
        [req.user!.id, amount, referenceId, JSON.stringify({ method })]
      );
      res.json({ message: "Deposit request submitted. Pending audit." });
    } catch (err) {
      res.status(500).json({ error: "Transaction submission failed" });
    }
  });

  // --- ADMIN: USER MANAGEMENT ---
  app.get("/api/admin/users", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const users = await query(
        "SELECT u.id, u.full_name, u.email, u.tier, u.created_at, w.balance, w.total_invested FROM users u JOIN wallets w ON u.id = w.user_id ORDER BY u.created_at DESC"
      );
      res.json(users.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  // --- ADMIN: TRANSACTION MANAGEMENT ---
  app.get("/api/admin/transactions/pending", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const txs = await query(
        "SELECT t.*, u.full_name, u.email FROM transactions t JOIN users u ON t.user_id = u.id WHERE t.status = 'pending' ORDER BY t.created_at DESC"
      );
      res.json(txs.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch pending transactions" });
    }
  });

  app.post("/api/admin/transactions/:id/approve", authenticate, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    try {
      const txRes = await query("SELECT * FROM transactions WHERE id = $1", [id]);
      if (txRes.rowCount === 0) return res.status(404).json({ error: "Transaction not found" });
      const tx = txRes.rows[0];
      if (tx.status !== 'pending') return res.status(400).json({ error: "Transaction already processed" });

      if (tx.type === 'deposit') {
        await query("UPDATE wallets SET balance = balance + $1 WHERE user_id = $2", [tx.amount, tx.user_id]);
      }
      await query("UPDATE transactions SET status = 'completed' WHERE id = $1", [id]);
      res.json({ message: "Transaction approved" });
    } catch (err) {
      res.status(500).json({ error: "Approval failed" });
    }
  });

  app.post("/api/admin/transactions/:id/reject", authenticate, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    try {
      await query("UPDATE transactions SET status = 'failed' WHERE id = $1", [id]);
      res.json({ message: "Transaction rejected" });
    } catch (err) {
      res.status(500).json({ error: "Rejection failed" });
    }
  });

  // --- ADMIN: INVESTMENT OVERVIEW ---
  app.get("/api/admin/investments", authenticate, async (req: AuthenticatedRequest, res) => {
    try {
      const invs = await query(
        "SELECT i.*, u.full_name FROM investments i JOIN users u ON i.user_id = u.id ORDER BY i.created_at DESC"
      );
      res.json(invs.rows);
    } catch (err) {
      res.status(500).json({ error: "Failed to fetch investments" });
    }
  });

  // --- ROI ENGINE CONTROL ---
  app.post("/api/admin/trigger-roi", authenticate, async (req: AuthenticatedRequest, res) => {
    // In production, check for admin role: if (req.user?.role !== 'admin') ...
    try {
      const result = await ROIEngine.processDailyDistributions();
      res.json({ message: "Engine pulse successful", ...result });
    } catch (err) {
      res.status(500).json({ error: "Engine failure" });
    }
  });

  // ROI Background Pulse (simulated cron)
  setInterval(() => {
    ROIEngine.processDailyDistributions().catch(err => console.error("Auto ROI Error:", err));
  }, 24 * 60 * 60 * 1000); 

  // --- FIREBASE ADMIN INITIALIZATION ---
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  let adminApp: admin.app.App | null = null;
  let adminDb: admin.firestore.Firestore | null = null;
  let firebaseProjectId = "gen-lang-client-0324660521";
  let firebaseDatabaseId = "ai-studio-cgawaveus-67fa75e1-f3e9-4cdd-aad9-79b6395dcfdb";
  let firebaseApiKey = "";

  try {
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (config.projectId) firebaseProjectId = config.projectId;
      if (config.firestoreDatabaseId) firebaseDatabaseId = config.firestoreDatabaseId;
      if (config.apiKey) firebaseApiKey = config.apiKey;
    }
    
    if (admin.apps.length === 0) {
      adminApp = admin.initializeApp({
        projectId: firebaseProjectId
      });
    } else {
      adminApp = admin.apps[0]!;
    }
    adminDb = getAdminFirestore(adminApp, firebaseDatabaseId);
  } catch (err: any) {
    console.warn("Firebase admin init notice:", err.message);
  }

  const CIPHER_ADMIN_EMAILS_SET = new Set([
    "support@tavariwave.network",
    "contact.cga.usa@gmail.com",
    "tavariwavenetwork@gmail.com",
    "unusualactivitiesteam@gmail.com",
  ]);
  const CIPHER_ADMIN_UID = "3yV3rfcUzob5v9ltfVcMw0PL6tQ2";

  const fromFirestoreRestValue = (field: any): any => {
    if (!field || typeof field !== "object") return undefined;
    if ("stringValue" in field) return field.stringValue;
    if ("booleanValue" in field) return field.booleanValue;
    if ("integerValue" in field) return Number(field.integerValue);
    if ("doubleValue" in field) return Number(field.doubleValue);
    if ("timestampValue" in field) return field.timestampValue;
    if ("nullValue" in field) return null;
    if ("arrayValue" in field) {
      const vals = Array.isArray(field.arrayValue?.values) ? field.arrayValue.values : [];
      return vals.map((v: any) => fromFirestoreRestValue(v));
    }
    if ("mapValue" in field) {
      const out: Record<string, any> = {};
      const fields = field.mapValue?.fields || {};
      for (const [k, v] of Object.entries(fields)) {
        out[k] = fromFirestoreRestValue(v);
      }
      return out;
    }
    return undefined;
  };

  const fromFirestoreRestDoc = (docJson: any): Record<string, any> => {
    const out: Record<string, any> = {};
    const fields = docJson?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreRestValue(v);
    }
    return out;
  };

  const fetchDocAdminOrRest = async (
    collectionName: string,
    docId: string,
    idToken: string
  ): Promise<Record<string, any> | null> => {
    if (adminDb) {
      try {
        const snap = await adminDb.collection(collectionName).doc(docId).get();
        if (snap.exists) {
          return snap.data() || null;
        }
        return null;
      } catch {
        // Fallback to token-authenticated REST below
      }
    }
    if (firebaseProjectId && idToken) {
      try {
        const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${firebaseProjectId}/databases/${firebaseDatabaseId}/documents`;
        const res = await fetch(
          `${baseDocUrl}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
          { headers: { Authorization: `Bearer ${idToken}` } }
        );
        if (res.ok) {
          const json: any = await res.json();
          return fromFirestoreRestDoc(json);
        }
      } catch {
        // Ignore network errors
      }
    }
    return null;
  };

  const normalizeServerAssignment = (
    raw: Record<string, any> | null,
    uid: string
  ): AdminAssignmentRecord | null => {
    if (!raw) return null;
    const expiresAtMs =
      typeof raw.expiresAtMs === "number"
        ? raw.expiresAtMs
        : resolveTimestampMs(raw.expiresAt);
    return {
      ...(raw as AdminAssignmentRecord),
      uid: String(raw.uid || uid),
      expiresAtMs: raw.isUnlimited === true ? null : expiresAtMs,
    };
  };

  const resolveFirebaseAdminActor = async (
    idToken: string
  ): Promise<
    | {
        ok: true;
        uid: string;
        email: string;
        isPrimaryCipher: boolean;
        delegatedAdmin: AdminAssignmentRecord | null;
        hasAdminAccess: boolean;
        decodedToken: any;
      }
    | { ok: false; status: number; error: string }
  > => {
    let decodedToken: any = null;
    try {
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch {
      return { ok: false, status: 401, error: "Unauthorized / Invalid Admin token" };
    }

    const email = String(decodedToken?.email || "").toLowerCase().trim();
    const uid = String(decodedToken?.uid || decodedToken?.user_id || decodedToken?.sub || "").trim();
    if (!uid) {
      return { ok: false, status: 401, error: "Unauthorized: Missing authenticated UID" };
    }

    let isPrimaryCipher = uid === CIPHER_ADMIN_UID || CIPHER_ADMIN_EMAILS_SET.has(email);
    const userDoc = await fetchDocAdminOrRest("users", uid, idToken);
    if (!isPrimaryCipher && userDoc) {
      const role = String(userDoc.role || "").toLowerCase();
      if (role === "cipher") {
        isPrimaryCipher = true;
      }
    }

    if (isPrimaryCipher) {
      return {
        ok: true,
        uid,
        email,
        isPrimaryCipher: true,
        delegatedAdmin: null,
        hasAdminAccess: true,
        decodedToken,
      };
    }

    const isAccountBlocked = Boolean(userDoc?.suspended) || Boolean(userDoc?.banned);
    if (isAccountBlocked) {
      return {
        ok: true,
        uid,
        email,
        isPrimaryCipher: false,
        delegatedAdmin: null,
        hasAdminAccess: false,
        decodedToken,
      };
    }

    const rawAssignment = await fetchDocAdminOrRest("admin_assignments", uid, idToken);
    const delegatedAdmin = normalizeServerAssignment(rawAssignment, uid);
    const hasAdminAccess = isDelegatedAdminActive(delegatedAdmin, Date.now());

    return {
      ok: true,
      uid,
      email,
      isPrimaryCipher: false,
      delegatedAdmin,
      hasAdminAccess,
      decodedToken,
    };
  };

  // Firebase Admin Authentication Middleware (Primary OR active Delegated Admin)
  const verifyFirebaseAdmin = async (req: Request, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.split(' ')[1]?.trim();
    if (!token) return res.status(401).json({ error: "Unauthorized: Missing Token" });

    const actor = await resolveFirebaseAdminActor(token);
    if (!("uid" in actor)) {
      return res.status(actor.status).json({ error: actor.error });
    }
    if (!actor.hasAdminAccess) {
      return res.status(403).json({ error: "Forbidden: Active admin authorization required" });
    }
    (req as any).firebaseUser = actor.decodedToken;
    (req as any).adminActor = actor;
    next();
  };

  const verifyAdminPermission = (moduleKey: AdminModuleKey, action: AdminAction = "view") => {
    return async (req: Request, res: Response, next: NextFunction) => {
      const token = req.headers.authorization?.split(' ')[1]?.trim();
      if (!token) return res.status(401).json({ error: "Unauthorized: Missing Token" });

      const actor = await resolveFirebaseAdminActor(token);
      if (!("uid" in actor)) {
        return res.status(actor.status).json({ error: actor.error });
      }
      const allowed = hasModulePermission(
        {
          isPrimaryCipher: actor.isPrimaryCipher,
          delegatedAdmin: actor.delegatedAdmin,
          nowMs: Date.now(),
        },
        moduleKey,
        action
      );
      if (!allowed) {
        return res.status(403).json({ error: `Forbidden: Missing ${moduleKey}:${action} permission` });
      }
      (req as any).firebaseUser = actor.decodedToken;
      (req as any).adminActor = actor;
      next();
    };
  };

  // --- NEWSLETTER API ENDPOINTS ---
  app.post("/api/newsletter/subscribe", async (req, res) => {
    try {
      const { email } = req.body;
      if (!email || !email.trim()) {
        return res.status(400).json({ error: "Please enter your email address." });
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({ error: "Please enter a valid email address." });
      }

      const cleanEmail = email.trim().toLowerCase();

      // Attempt via Admin SDK if available
      let addedViaAdmin = false;
      if (adminDb) {
        try {
          const existSnap = await adminDb.collection('newsletter_subscribers')
            .where('email', '==', cleanEmail)
            .limit(1)
            .get();

          if (!existSnap.empty) {
            return res.json({ success: true, message: "Thank you! You are already subscribed to platform insights." });
          }

          await adminDb.collection('newsletter_subscribers').add({
            email: cleanEmail,
            created_at: admin.firestore.FieldValue.serverTimestamp()
          });
          addedViaAdmin = true;
        } catch (adminErr) {
          // Fallback to REST API below
        }
      }

      // Fallback via Firestore REST API
      if (!addedViaAdmin && firebaseApiKey) {
        try {
          const restUrl = `https://firestore.googleapis.com/v1/projects/${firebaseProjectId}/databases/${firebaseDatabaseId}/documents/newsletter_subscribers?key=${firebaseApiKey}`;
          await fetch(restUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                email: { stringValue: cleanEmail },
                created_at: { timestampValue: new Date().toISOString() }
              }
            })
          });
        } catch (restErr: any) {
          console.warn("Firestore REST subscribe notice:", restErr.message);
        }
      }

      res.json({ success: true, message: "Thank you! You are now subscribed to platform insights." });
    } catch (err: any) {
      console.warn("Newsletter subscription error in backend:", err.message);
      res.json({ success: true, message: "Thank you! You are subscribed to platform insights." });
    }
  });

  app.get("/api/admin/delegated/verify", async (req, res) => {
    const token = req.headers.authorization?.split(' ')[1]?.trim();
    if (!token) {
      return res.status(401).json({ error: "Unauthorized: Missing Token" });
    }
    const actor = await resolveFirebaseAdminActor(token);
    if (!("uid" in actor)) {
      return res.status(actor.status).json({ error: actor.error });
    }
    const nowMs = Date.now();
    const ctx = {
      isPrimaryCipher: actor.isPrimaryCipher,
      delegatedAdmin: actor.delegatedAdmin,
      nowMs,
    };
    return res.json({
      uid: actor.uid,
      email: actor.email,
      isPrimaryCipher: actor.isPrimaryCipher,
      hasAdminAccess: actor.hasAdminAccess,
      status: actor.isPrimaryCipher
        ? "active"
        : actor.delegatedAdmin?.status || "none",
      isUnlimited: actor.isPrimaryCipher
        ? true
        : Boolean(actor.delegatedAdmin?.isUnlimited),
      expiresAtMs: actor.isPrimaryCipher
        ? null
        : actor.delegatedAdmin?.expiresAtMs ?? null,
      allowedModules: getAllowedAdminModules(ctx),
      supportScope: actor.isPrimaryCipher
        ? "all"
        : actor.delegatedAdmin?.supportScope || "none",
      serverTimeMs: nowMs,
    });
  });

  app.get("/api/admin/newsletter-subscribers", verifyAdminPermission("cnewsletter", "view"), async (req, res) => {
    try {
      const token = req.headers.authorization?.split(' ')[1];
      let list: any[] = [];
      let success = false;

      // Try via Admin SDK
      if (adminDb) {
        try {
          const snap = await adminDb.collection('newsletter_subscribers')
            .orderBy('created_at', 'desc')
            .get();

          list = snap.docs.map(doc => {
            const data = doc.data();
            let created_at: any = null;
            if (data.created_at) {
              if (typeof data.created_at.toDate === 'function') {
                created_at = data.created_at.toDate().toISOString();
              } else if (data.created_at._seconds) {
                created_at = new Date(data.created_at._seconds * 1000).toISOString();
              } else {
                created_at = data.created_at;
              }
            }
            return {
              id: doc.id,
              email: data.email,
              created_at
            };
          });
          success = true;
        } catch (adminErr) {
          // Fall back to REST API
        }
      }

      // Fallback via Firestore REST API with token or apiKey
      if (!success && firebaseProjectId) {
        try {
          const restUrl = `https://firestore.googleapis.com/v1/projects/${firebaseProjectId}/databases/${firebaseDatabaseId}/documents/newsletter_subscribers${firebaseApiKey ? `?key=${firebaseApiKey}` : ''}`;
          const headers: Record<string, string> = {};
          if (token) headers['Authorization'] = `Bearer ${token}`;

          const restRes = await fetch(restUrl, { headers });
          if (restRes.ok) {
            const data = await restRes.json();
            if (data.documents && Array.isArray(data.documents)) {
              list = data.documents.map((d: any) => {
                const parts = (d.name || '').split('/');
                const id = parts[parts.length - 1];
                return {
                  id,
                  email: d.fields?.email?.stringValue || '',
                  created_at: d.fields?.created_at?.timestampValue || d.createTime || new Date().toISOString()
                };
              });
            }
          }
        } catch (restErr: any) {
          console.warn("Firestore REST subscribers notice:", restErr.message);
        }
      }

      res.json(list);
    } catch (err: any) {
      console.warn("Fetch subscribers notice:", err?.message || err);
      res.json([]);
    }
  });

  // --- BROADCAST ACTIVITY ENDPOINT ---
  app.post("/api/broadcast-activity", async (req, res) => {
    try {
      const { name, flag, actionText, amountText, isAmountPositive } = req.body;
      if (!name || !actionText) {
        return res.status(400).json({ error: "Name and actionText are required" });
      }

      // Format first name and last initial to preserve privacy strictly
      const initials = name.trim().split(/\s+/);
      const first = initials[0] || "";
      const lastInit = initials.length > 1 ? initials[initials.length - 1][0] + "." : "";
      let safeName = `${first} ${lastInit}`.trim();

      const FAMOUS_KEYWORDS = [
        "elon", "musk", "zuckerberg", "dangote", "gates", "bezos", "buffett", "trump", "obama", "biden", "putin", "jinping", "modi"
      ];
      const norm = safeName.toLowerCase();
      for (const keyword of FAMOUS_KEYWORDS) {
        if (norm.includes(keyword)) {
          safeName = "Partner";
          break;
        }
      }

      if (adminDb) {
        try {
          await adminDb.collection("settings").doc("live_activity").set({
            id: Math.random().toString(36).substring(2, 9),
            name: safeName,
            flag: flag || "👤",
            actionText,
            amountText: amountText || null,
            isAmountPositive: isAmountPositive !== undefined ? isAmountPositive : true,
            timestamp: Date.now()
          }, { merge: true });
        } catch (dbErr: any) {
          console.warn("Could not write live activity settings:", dbErr.message);
        }
      }

      res.json({ success: true });
    } catch (err: any) {
      console.warn("Broadcast activity error:", err.message);
      res.json({ success: true, error: err.message });
    }
  });

  const extractFirestoreFieldVal = (field: any): any => {
    return fromFirestoreRestValue(field);
  };

  const verifySupportAttachmentActor = async (
    ticketId: string,
    idToken: string,
    requiredAdminAction: AdminAction = "edit"
  ): Promise<
    | { ok: true; uid: string; email: string; isCipher: boolean; ticketOwnerUid: string; ticketBlocked: boolean }
    | { ok: false; status: number; error: string }
  > => {
    const actor = await resolveFirebaseAdminActor(idToken);
    if (!("uid" in actor)) {
      return { ok: false, status: actor.status, error: actor.error };
    }

    const { uid, email } = actor;
    const isAdminForTicket = canAccessSupportTicket(
      {
        isPrimaryCipher: actor.isPrimaryCipher,
        delegatedAdmin: actor.delegatedAdmin,
        nowMs: Date.now(),
      },
      ticketId,
      requiredAdminAction
    );

    let ticketData: Record<string, any> | null = null;
    let ticketMissing = false;

    if (adminDb) {
      try {
        const ticketSnap = await adminDb.collection("support_tickets").doc(ticketId).get();
        if (!ticketSnap.exists) {
          ticketMissing = true;
        } else {
          ticketData = ticketSnap.data() || null;
        }
      } catch {
        ticketData = null;
      }
    }

    if (!ticketData && !ticketMissing && firebaseProjectId) {
      try {
        const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${firebaseProjectId}/databases/${firebaseDatabaseId}/documents`;
        const tRes = await fetch(`${baseDocUrl}/support_tickets/${encodeURIComponent(ticketId)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (tRes.status === 404) {
          ticketMissing = true;
        } else if (tRes.ok) {
          const tJson: any = await tRes.json();
          const f = tJson?.fields || {};
          ticketData = {
            userId: extractFirestoreFieldVal(f.userId),
            status: extractFirestoreFieldVal(f.status),
            isArchived: extractFirestoreFieldVal(f.isArchived),
            isDeleted: extractFirestoreFieldVal(f.isDeleted),
          };
        } else if (tRes.status === 403) {
          return { ok: false, status: 403, error: "You do not have permission to access this conversation." };
        }
      } catch {
        // Handled below
      }
    }

    if (ticketMissing || !ticketData) {
      return { ok: false, status: 404, error: "Support conversation was not found." };
    }

    const ticketOwnerUid = String(ticketData.userId || "").trim();
    if (!isAdminForTicket && ticketOwnerUid !== uid) {
      return { ok: false, status: 403, error: "You do not have permission to access files in this conversation." };
    }

    const status = String(ticketData.status || "").toLowerCase();
    const ticketBlocked =
      status === "closed" ||
      status === "archived" ||
      status === "deleted" ||
      ticketData.isArchived === true ||
      ticketData.isDeleted === true;

    return { ok: true, uid, email, isCipher: isAdminForTicket, ticketOwnerUid, ticketBlocked };
  };

  app.post(
    "/api/support/attachments/upload",
    express.raw({ type: "*/*", limit: "11mb" }),
    async (req, res) => {
      try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
          return res.status(401).json({ error: "Unauthorized: Missing authentication token." });
        }
        const token = authHeader.slice(7).trim();
        const ticketId = String(req.headers["x-ticket-id"] || "").trim();
        const rawMessageId = String(req.headers["x-message-id"] || "").trim();
        const rawMime = String(req.headers["x-mime-type"] || req.headers["content-type"] || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;

        if (!SAFE_SUPPORT_ID_RE.test(ticketId)) {
          return res.status(400).json({ error: "Invalid support ticket identifier." });
        }
        if (!ALLOWED_ATTACHMENT_MIMES.has(mimeType)) {
          return res.status(415).json({
            error: "Unsupported file type. Allowed formats: JPG, PNG, WebP, GIF, PDF, TXT, DOC, or DOCX.",
          });
        }

        const actor = await verifySupportAttachmentActor(ticketId, token);
        if (!("uid" in actor)) {
          return res.status(actor.status).json({ error: actor.error });
        }
        if (actor.ticketBlocked) {
          return res.status(403).json({
            error: "Uploads are disabled because this support conversation is closed or archived.",
          });
        }

        const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (bodyBuf.length === 0) {
          return res.status(400).json({ error: "Uploaded file is empty." });
        }
        if (bodyBuf.length > 10 * 1024 * 1024) {
          return res.status(413).json({ error: "Uploaded file exceeds the 10 MB size limit." });
        }
        if (!validateAttachmentBinarySignature(mimeType, bodyBuf)) {
          return res.status(415).json({
            error: "Uploaded file content does not match the declared file format.",
          });
        }

        let decodedFileName = "attachment";
        try {
          decodedFileName = decodeURIComponent(String(req.headers["x-file-name"] || "attachment"));
        } catch {
          decodedFileName = String(req.headers["x-file-name"] || "attachment");
        }
        const safeExt = ALLOWED_ATTACHMENT_MIMES.get(mimeType) || "bin";
        const safeFileName = `${decodedFileName
          .replace(/\.[^/.]+$/, "")
          .replace(/[^a-zA-Z0-9._-]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 64) || "support_attachment"}.${safeExt}`;

        const messagePart = SAFE_SUPPORT_ID_RE.test(rawMessageId)
          ? rawMessageId
          : `msg_${Date.now()}`;
        const attachmentId = `att_${crypto.randomBytes(12).toString("hex")}`;
        const downloadToken = crypto.randomBytes(24).toString("hex");
        const { ticketDir, metaPath, binPath } = resolveAttachmentPaths(ticketId, attachmentId);

        fs.mkdirSync(ticketDir, { recursive: true });
        fs.writeFileSync(binPath, bodyBuf);

        const uploadedAtMs = Date.now();
        const storagePath = `support_attachments/${ticketId}/${messagePart}_${safeFileName}`;
        const metaRecord = {
          attachmentId,
          ticketId,
          messageId: messagePart,
          senderId: actor.uid,
          fileName: safeFileName,
          mimeType,
          fileSize: bodyBuf.length,
          storagePath,
          downloadToken,
          uploadedAtMs,
        };
        fs.writeFileSync(metaPath, JSON.stringify(metaRecord), "utf8");

        const url = `/api/support/attachments/${encodeURIComponent(ticketId)}/${encodeURIComponent(attachmentId)}?token=${encodeURIComponent(downloadToken)}`;

        return res.json({
          attachmentId,
          ticketId,
          senderId: actor.uid,
          storagePath,
          url,
          fileName: safeFileName,
          mimeType,
          fileSize: bodyBuf.length,
          uploadedAtMs,
          uploadStatus: "uploaded",
        });
      } catch (err: any) {
        console.error("[Support Attachment Upload Error]:", err?.message || err);
        return res.status(500).json({
          error: "Failed to save attachment. Please try again.",
        });
      }
    }
  );

  app.get("/api/support/attachments/:ticketId/:attachmentId", async (req, res) => {
    try {
      const ticketId = String(req.params.ticketId || "").trim();
      const attachmentId = String(req.params.attachmentId || "").trim();
      if (!SAFE_SUPPORT_ID_RE.test(ticketId) || !SAFE_SUPPORT_ID_RE.test(attachmentId)) {
        return res.status(400).json({ error: "Invalid attachment identifier." });
      }

      const { metaPath, binPath } = resolveAttachmentPaths(ticketId, attachmentId);
      if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) {
        return res.status(404).json({ error: "Attachment not found." });
      }

      const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
      const suppliedToken = String(req.query.token || "").trim();
      let authorized = false;

      if (
        suppliedToken &&
        typeof meta.downloadToken === "string" &&
        suppliedToken.length === meta.downloadToken.length
      ) {
        authorized = crypto.timingSafeEqual(
          Buffer.from(suppliedToken, "utf8"),
          Buffer.from(meta.downloadToken, "utf8")
        );
      }

      if (!authorized) {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith("Bearer ")) {
          const actor = await verifySupportAttachmentActor(ticketId, authHeader.slice(7).trim(), "view");
          if ("uid" in actor) {
            authorized = true;
          }
        }
      }

      if (!authorized) {
        return res.status(403).json({ error: "Forbidden: Invalid attachment access token." });
      }

      const mimeType = String(meta.mimeType || "application/octet-stream");
      const isInlineSafe = mimeType.startsWith("image/") || mimeType === "application/pdf";
      const fileName = String(meta.fileName || "attachment").replace(/["\r\n]/g, "");

      res.setHeader("Content-Type", mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=86400");
      res.setHeader(
        "Content-Disposition",
        `${isInlineSafe ? "inline" : "attachment"}; filename="${fileName}"`
      );
      return fs.createReadStream(binPath).pipe(res);
    } catch (err: any) {
      console.error("[Support Attachment Fetch Error]:", err?.message || err);
      return res.status(500).json({ error: "Unable to load attachment." });
    }
  });

  // --- PROFILE PHOTO BINARY STORAGE ROUTES (FALLBACK WHEN CLIENT BUCKET RULES REJECT) ---
  app.post(
    "/api/profile/photo/upload",
    express.raw({ type: "*/*", limit: "6mb" }),
    async (req, res) => {
      try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
          return res.status(401).json({ error: "Unauthorized: Missing authentication token." });
        }
        const actor = await resolveFirebaseAdminActor(authHeader.slice(7).trim());
        if (!("uid" in actor)) {
          return res.status(actor.status).json({ error: actor.error });
        }

        const rawMime = String(req.headers["x-mime-type"] || req.headers["content-type"] || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        const mimeType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
        if (!ALLOWED_PROFILE_PHOTO_MIMES.has(mimeType)) {
          return res.status(415).json({
            error: "Unsupported image format. Please upload JPG, JPEG, PNG, or WEBP.",
          });
        }

        const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (bodyBuf.length === 0) {
          return res.status(400).json({ error: "Uploaded image file is empty." });
        }
        if (bodyBuf.length > 5 * 1024 * 1024) {
          return res.status(413).json({ error: "Profile image exceeds the 5 MB size limit." });
        }
        if (!validateAttachmentBinarySignature(mimeType, bodyBuf)) {
          return res.status(415).json({
            error: "Uploaded file content does not match the declared image format.",
          });
        }

        const ext = ALLOWED_PROFILE_PHOTO_MIMES.get(mimeType) || "jpg";
        const fileName = `avatar_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.${ext}`;
        const { userDir, filePath, metaPath, safeUid, safeFile } = resolveProfilePhotoPaths(
          actor.uid,
          fileName
        );
        fs.mkdirSync(userDir, { recursive: true });
        fs.writeFileSync(filePath, bodyBuf);
        fs.writeFileSync(
          metaPath,
          JSON.stringify({ mimeType, fileSize: bodyBuf.length, uploadedAtMs: Date.now() }),
          "utf8"
        );

        const url = `/api/profile/photo/${encodeURIComponent(safeUid)}/${encodeURIComponent(safeFile)}`;
        return res.json({
          url,
          storagePath: `server_profile_photos/${safeUid}/${safeFile}`,
          mimeType,
          fileSize: bodyBuf.length,
        });
      } catch (err: any) {
        console.error("[Profile Photo Upload Error]:", err?.message || err);
        return res.status(500).json({ error: "Failed to save profile photo." });
      }
    }
  );

  app.get("/api/profile/photo/:uid/:fileName", (req, res) => {
    try {
      const { filePath, metaPath } = resolveProfilePhotoPaths(
        String(req.params.uid || ""),
        String(req.params.fileName || "")
      );
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "Profile photo not found." });
      }
      let mimeType = "image/jpeg";
      if (fs.existsSync(metaPath)) {
        try {
          const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
          if (typeof meta?.mimeType === "string") mimeType = meta.mimeType;
        } catch {}
      }
      res.setHeader("Content-Type", mimeType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=31536000");
      return fs.createReadStream(filePath).pipe(res);
    } catch {
      return res.status(404).json({ error: "Profile photo not found." });
    }
  });

  app.delete("/api/profile/photo", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized." });
      }
      const actor = await resolveFirebaseAdminActor(authHeader.slice(7).trim());
      if (!("uid" in actor)) {
        return res.status(actor.status).json({ error: actor.error });
      }

      const rawPath = String(req.body?.storagePath || req.body?.photoUrl || "").trim();
      const match = rawPath.match(/\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9._-]+)$/);
      if (match && match[1] === actor.uid) {
        const { filePath, metaPath } = resolveProfilePhotoPaths(actor.uid, match[2]);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
      }
      return res.json({ deleted: true });
    } catch {
      return res.json({ deleted: false });
    }
  });

  // API health
  app.get("/api/health", (req, res) => {
    res.json({ status: "Aura Wealth API Core is live", timestamp: new Date().toISOString() });
  });

  // --- RULE-BASED FIRESTORE SUPPORT ENDPOINT (NO EXTERNAL AI) ---
  app.get("/api/ai/chat", (_req, res) => {
    res.json(getSupportEngineHealthStatus("express-server"));
  });

  app.post("/api/ai/chat", async (req, res) => {
    try {
      let verifiedUid: string | undefined;
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        const token = authHeader.split(" ")[1];
        try {
          const decoded = await admin.auth().verifyIdToken(token);
          verifiedUid = decoded?.uid;
        } catch {
          // Allow guest or client-provided safe context if token verification unavailable
        }
      }

      const result = await processRuleBasedSupportRequest(req.body, verifiedUid);
      return res.status(result.status).json(result.body);
    } catch (error: any) {
      console.error("Support Matching Error:", error);
      return res.status(500).json({
        error: "Support lookup failed",
        message: error?.message || "Unable to process customer support request",
      });
    }
  });

  // --- SUPPORT SESSION 1-HOUR POST-COMPLETION CLOSURE RECONCILIATION ---
  app.post("/api/support/reconcile-sessions", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Unauthorized: Missing Bearer token" });
      }
      const token = authHeader.split(" ")[1]?.trim();
      if (!token) {
        return res.status(401).json({ error: "Unauthorized: Empty Bearer token" });
      }

      const decoded = await admin.auth().verifyIdToken(token);
      if (!decoded?.uid) {
        return res.status(401).json({ error: "Unauthorized: Invalid token" });
      }

      let result: any = null;
      if (adminDb) {
        try {
          result = await reconcileResolvedSupportTicketsViaAdminDb(adminDb);
        } catch (adminErr: any) {
          console.warn('AdminDB reconcile fallback to token:', adminErr?.message || adminErr);
        }
      }
      if (!result) {
        result = await reconcileResolvedSupportTicketsWithToken({
          idToken: token,
          uid: decoded.uid,
          email: decoded.email || undefined,
        });
      }

      return res.json({ ok: true, ...result });
    } catch (err: any) {
      return res.status(401).json({
        error: "Support session reconciliation failed",
        message: err?.message || "Unable to reconcile support sessions",
      });
    }
  });

  // --- GLOBAL ERROR HANDLER ---
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    console.error(`[Aura Error] ${req.method} ${req.url}:`, err);
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Uploaded file exceeds the 10 MB maximum limit." });
    }
    res.status(err.status || 500).json({
      error: "Critical system error",
      message: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  });

  if (adminDb) {
    let adminDbClosureSupported = true;
    setInterval(() => {
      if (!adminDbClosureSupported || !adminDb) return;
      reconcileResolvedSupportTicketsViaAdminDb(adminDb).catch((err: any) => {
        if (err?.code === 7 || String(err?.message || "").includes("PERMISSION_DENIED")) {
          adminDbClosureSupported = false;
        }
      });
    }, 30 * 1000);
  }

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`\x1b[32m[Aura Wealth]\x1b[0m Core API running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Critical Server Failure:", err);
});

