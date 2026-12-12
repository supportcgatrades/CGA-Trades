import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bot,
  Building2,
  Camera,
  Check,
  CheckCircle,
  ChevronDown,
  Clock,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderPlus,
  Headset,
  HelpCircle,
  Image as ImageIcon,
  Link2,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  Power,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  WifiOff,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  deleteObject,
  ref as storageRef,
} from 'firebase/storage';
import { toast } from 'sonner';
import { auth, db, storage } from '../../lib/firebase';
import { useTheme } from '../../contexts/ThemeContext';
import { isConversationAiEnabled } from '../../contexts/ChatbotContext';
import { resolveInvestmentPlanByAmount } from '../../services/paymentRouting';
import { cn } from '../../lib/utils';
import {
  buildSupportMessageDoc,
  sanitizeFirestoreData,
} from '../../utils/firestoreSupportUtils';
import {
  doesTicketMatchSearchQuery,
  formatSupportChatId,
} from '../../utils/supportChatId';
import {
  formatAttachmentByteSize,
  isImageMimeType,
  prepareAgentProfileDataUrl,
  PreparedAgentAvatarData,
  prepareSupportAttachmentFile,
  uploadSupportAttachmentToStorage,
  validateSupportAttachmentFile,
} from '../../services/supportImageService';
import {
  AUTHORITATIVE_ALL_FAQ_QUESTIONS,
  DEFAULT_SUPPORT_AGENT_PROFILES,
  DEFAULT_SUPPORT_KB_ENTRIES,
  DEFAULT_WELCOME_QUESTIONS,
  reconcileKnowledgeBaseEntries,
  resolveAgentPhotoSrc,
  SUPPORT_KB_CATEGORIES,
  SupportAgentProfile,
  SupportDynamicContextType,
  SupportKbCategoryItem,
  SupportKnowledgeEntry,
  SupportKnowledgePublicationStatus,
  SupportUnansweredQuestion,
  SupportUnansweredQuestionStatus,
  SupportWelcomeQuestion,
} from '../../data/supportKnowledgeDefaults';
import {
  areQuestionsEquivalent,
  computeCanonicalQuestionKey,
  findPotentialDuplicateKbEntries,
  inferSupportCategory,
  normalizeQueryText,
} from '../../services/supportKbMatcher';

export const FEMALE_SUPPORT_AGENTS = [
  'Sarah',
  'Julie',
  'Olivia',
  'Sophia',
  'Isabella',
  'Amelia',
  'Charlotte',
  'Ava',
  'Grace',
  'Emily',
  'Victoria',
  'Chloe',
  'Cynthia',
] as const;

export const MALE_SUPPORT_AGENTS = [
  'Daniel',
  'James',
  'Michael',
  'David',
  'Ethan',
  'Benjamin',
  'Lucas',
  'Noah',
] as const;

export const SUPPORT_AGENT_NAMES: readonly string[] = [
  ...FEMALE_SUPPORT_AGENTS,
  ...MALE_SUPPORT_AGENTS,
];

const CUSTOM_AGENT_SENTINEL = '__custom__';

function isValidSupportAgentName(name?: string | null): name is string {
  const clean = (name || '').trim();
  if (!clean || clean.length > 60) return false;
  if (clean.toLowerCase().includes('cipher')) return false;
  return true;
}

function sanitizeDisplayAgentName(name?: string | null): string | null {
  const clean = (name || '').trim();
  if (!clean || clean.toLowerCase().includes('cipher')) return null;
  return clean;
}

const HOLDING_QUICK_REPLY_TEXT =
  'Kindly hold on for a moment while we prepare your dedicated payment details.';
const RESOLUTION_CONFIRM_QUESTION =
  'Has your issue been resolved? Is there anything else we can assist you with?';

const OFFICIAL_AGENT_TEMPLATES: Array<{
  id: string;
  label: string;
  category: string;
  body: string;
}> = [
  {
    id: 'agent_tpl_clarify_out_of_scope',
    label: 'Clarify & Suggest All FAQs (Out-of-Scope Query)',
    category: 'Agent Guidance',
    body:
      "I'm sorry, I don't clearly understand what you mean — that question isn't in our verified database or within the standard virtual assistant scope. Please clarify your question in more detail so I can assist you directly, or let me know which topic from our Frequently Asked Questions you'd like help with:\n\n" +
      AUTHORITATIVE_ALL_FAQ_QUESTIONS.slice(0, 12)
        .map((q, idx) => `${idx + 1}. ${q}`)
        .join('\n') +
      `\n\nYou can also view every question anytime on our FAQ page or contact ${'support.cgatrades@gmail.com'}.`,
  },
  {
    id: 'agent_tpl_company_oversight',
    label: 'About CGA Trades, Oversight & No Profit Guarantees',
    category: 'General Information',
    body:
      'CGA Trades (Capital Growth Alliance — https://www.cgatrades.com, "You Invest, We Trade, You Earn.") manages client capital through structured investment plans executed across institutional NDD/STP brokerages with 24/7 Human Oversight (0.0% unmonitored trading) and continuous Portfolio Monitoring.\n\nPlease note: Trading involves market risk and returns depend on market performance and plan terms — CGA Trades does not promise fixed or guaranteed profits.',
  },
  {
    id: 'agent_tpl_referral_vs_milestones',
    label: '5% Referral Commission vs. Tiered Milestone Bonuses',
    category: 'Rewards & Referrals',
    body:
      'CGA Trades offers two distinct referral rewards:\n• **5% Referral Commission**: Earned when users you invite sign up with your link and invest on the platform.\n• **Tiered Referral Milestone Bonuses** (one-time milestone rewards):\n  - 15 Referrals: $20\n  - 30 Referrals: $45\n  - 50 Referrals: $90\n  - 100 Referrals: $240\n  - 250 Referrals: $500\n  - 500 Referrals: $1,500',
  },
  {
    id: 'agent_tpl_points_vs_twn',
    label: 'CGA Points (PTS) vs. CGA Token (TWN)',
    category: 'Rewards & Token',
    body:
      'CGA Points (PTS) and CGA Token (TWN) are separate rewards:\n• **CGA Points (PTS)**: Activity and milestone points earned from platform actions.\n• **CGA Token (TWN)**: The dedicated ecosystem digital token (partnering across 11 verified partners including OPay).\nPoints are not directly interchangeable with TWN outside official ecosystem programs.',
  },
  {
    id: 'agent_tpl_nigeria_compliance',
    label: 'Nigeria Compliance (CAC, SEC Nigeria, NAICOM) & OPay',
    category: 'Compliance & Nigeria',
    body:
      'In Nigeria, CGA Trades aligns with local corporate compliance frameworks involving the Corporate Affairs Commission (CAC — corporate entity registration, distinct from financial-services licensing), SEC Nigeria capital-market standards, and NAICOM asset-safeguard practices. Verified local Naira deposits/withdrawals are supported via our OPay payment rail alongside our global USD/crypto options.',
  },
  {
    id: 'agent_tpl_security_endpoint',
    label: 'Security & CGA_SECURED_ENDPOINT_1024',
    category: 'Security & Support',
    body:
      'Your account is protected by our proprietary CGA_SECURED_ENDPOINT_1024 protocol, AES-256 encryption, SSL transport security, Transaction PIN / 2FA protection, and multi-signature cold storage.\n\nOfficial support desk: support.cgatrades@gmail.com (never share your password, PIN, or 2FA codes).',
  },
];

export type SupportDeskTab =
  | 'live_support'
  | 'tickets'
  | 'archive'
  | 'unanswered'
  | 'knowledge_base'
  | 'welcome_questions'
  | 'agents';
type SupportFilterType =
  | 'all'
  | 'bank_transfer'
  | 'queued'
  | 'awaiting_admin'
  | 'awaiting_customer'
  | 'has_images'
  | 'open'
  | 'assigned'
  | 'pending'
  | 'resolved';

interface CipherCustomerSupportProps {
  supportTickets: any[];
  users: any[];
  selectedSupportTicket: any;
  setSelectedSupportTicket: React.Dispatch<React.SetStateAction<any>>;
  seenSupportTicketIds: string[];
  setSeenSupportTicketIds: React.Dispatch<React.SetStateAction<string[]>>;
  adminUid?: string;
  initialSubTab?: SupportDeskTab;
  initialSubTabNonce?: number;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canManage?: boolean;
  canAccessTicket?: (ticketId: string) => boolean;
}

function toMs(val: any): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val?.toMillis === 'function') return val.toMillis();
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  const parsed = Date.parse(String(val));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatDateLabel(val: any): string {
  const ms = toMs(val);
  if (!ms) return 'N/A';
  return new Date(ms).toLocaleString();
}

function formatTicketArchiveReason(reason?: string): string {
  switch (reason) {
    case 'customer_confirmed_resolved':
      return 'Customer Confirmed Resolved';
    case 'inactivity_timeout':
      return 'Inactivity Timeout';
    case 'post_resolution_timeout':
      return 'Post-Resolution Timeout';
    case 'manual_admin_archive':
      return 'Manually Archived';
    default:
      return reason ? String(reason).replace(/_/g, ' ') : 'Resolved / Archived';
  }
}

function getTicketRowStatus(
  ticket: any,
  isLight = false
): {
  label: 'Archived' | 'Assigned' | 'Queue' | 'Resolved' | 'Closed' | 'Pending' | 'Open';
  toneClass: string;
} {
  const rawStatus = String(ticket?.status || '').toLowerCase();
  const hasValidAgent = isValidSupportAgentName(ticket?.assignedAgentName);
  if (rawStatus === 'archived' || ticket?.isArchived === true) {
    return {
      label: 'Archived',
      toneClass: isLight
        ? 'bg-slate-100 text-slate-700 border-slate-300'
        : 'bg-slate-500/20 text-slate-300 border-slate-500/35',
    };
  }
  if (rawStatus === 'closed') {
    return {
      label: 'Closed',
      toneClass: isLight
        ? 'bg-slate-100 text-slate-600 border-slate-300'
        : 'bg-slate-500/20 text-slate-300 border-slate-500/30',
    };
  }
  if (rawStatus === 'resolved') {
    return {
      label: 'Resolved',
      toneClass: isLight
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    };
  }
  if (
    rawStatus === 'assigned' ||
    (ticket?.handlingMode === 'human' && hasValidAgent)
  ) {
    return {
      label: 'Assigned',
      toneClass: isLight
        ? 'bg-blue-50 text-blue-700 border-blue-200'
        : 'bg-blue-500/15 text-blue-300 border-blue-500/30',
    };
  }
  if (rawStatus === 'queued' || ticket?.handlingMode === 'queued') {
    return {
      label: 'Queue',
      toneClass: isLight
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  if (rawStatus === 'pending') {
    return {
      label: 'Pending',
      toneClass: isLight
        ? 'bg-purple-50 text-purple-700 border-purple-200'
        : 'bg-purple-500/15 text-purple-300 border-purple-500/30',
    };
  }
  return {
    label: 'Open',
    toneClass: isLight
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  };
}

function getCustomerAvatarUrl(ticket: any, matchedProfile: any): string {
  const direct = matchedProfile?.photoURL || ticket?.photoURL;
  if (typeof direct === 'string' && direct.trim()) {
    return direct.trim();
  }
  const seed =
    ticket?.username ||
    matchedProfile?.username ||
    ticket?.name ||
    ticket?.guestName ||
    ticket?.userId ||
    ticket?.id ||
    'cga_customer';
  return `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(String(seed))}`;
}

function getCustomerInitials(name?: string): string {
  const clean = String(name || 'CGA Customer').trim();
  if (!clean) return 'CG';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function makeKbEntryId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `kb_${slug || 'entry'}_${Date.now().toString(36)}`;
}

function makeWelcomeQuestionId(questionText: string): string {
  const slug = questionText
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `wq_${slug || 'prompt'}_${Date.now().toString(36)}`;
}

function makeKbCategoryId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `cat_${slug || 'topic'}_${Date.now().toString(36)}`;
}

function makeSupportAgentId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `agent_${slug || 'rep'}_${Date.now().toString(36)}`;
}

function renderFormattedPreviewAnswer(text: string, isLight = false): React.ReactNode {
  const clean = String(text || '').trim();
  if (!clean) {
    return (
      <span className={cn('italic', isLight ? 'text-slate-400' : 'text-white/40')}>
        Enter an answer to preview how customers will see it...
      </span>
    );
  }

  const lines = clean.split('\n');
  return lines.map((line, lIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <React.Fragment key={lIdx}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={pIdx} className={cn('font-bold', isLight ? 'text-slate-900' : 'text-white')}>
                {part.slice(2, -2)}
              </strong>
            );
          }
          if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return (
              <code
                key={pIdx}
                className={cn(
                  'px-1 py-0.5 rounded font-mono text-[11px]',
                  isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/20 text-emerald-300'
                )}
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={pIdx}>{part}</React.Fragment>;
        })}
        {lIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function getEffectiveKbStatus(entry: SupportKnowledgeEntry): SupportKnowledgePublicationStatus {
  if (entry.publicationStatus) return entry.publicationStatus;
  return entry.isActive ? 'published' : 'unpublished';
}

type CanonicalUnansweredFilter =
  | 'all'
  | 'new'
  | 'under_review'
  | 'answer_drafted'
  | 'published'
  | 'archived';

function normalizeUnansweredStatus(
  status?: SupportUnansweredQuestionStatus | string
): Exclude<CanonicalUnansweredFilter, 'all'> {
  switch (status) {
    case 'under_review':
      return 'under_review';
    case 'answer_drafted':
      return 'answer_drafted';
    case 'published':
    case 'resolved':
      return 'published';
    case 'archived':
    case 'dismissed':
      return 'archived';
    case 'new':
    case 'unanswered':
    default:
      return 'new';
  }
}

function formatUnansweredStatusLabel(status: Exclude<CanonicalUnansweredFilter, 'all'>): string {
  switch (status) {
    case 'new':
      return 'New';
    case 'under_review':
      return 'Under review';
    case 'answer_drafted':
      return 'Answer drafted';
    case 'published':
      return 'Published';
    case 'archived':
      return 'Archived';
  }
}

// Module-level registry so the 2-second post-approval greeting completes reliably
// even if the admin switches between tickets or tabs within Cipher Control Panel.
const pendingGreetingTasks = new Map<string, Promise<void>>();

async function scheduleOrCompleteAgentGreeting(params: {
  ticketId: string;
  chosenAgent: string;
  approvalSeq: number;
  adminUid?: string;
  delayMs: number;
}): Promise<void> {
  const { ticketId, chosenAgent, approvalSeq, adminUid, delayMs } = params;
  const taskKey = `${ticketId}_${approvalSeq}`;
  if (pendingGreetingTasks.has(taskKey)) {
    return pendingGreetingTasks.get(taskKey);
  }

  const task = (async () => {
    try {
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }

      const greetingText = `Hello, my name is ${chosenAgent}. How may I be of help to you today?`;
      const greetingMsgId = `greet_${ticketId}_${approvalSeq}`;
      const greetingRef = doc(db, 'support_tickets', ticketId, 'messages', greetingMsgId);

      // Idempotent guard: never create a duplicate greeting for this approval sequence
      const existingSnap = await getDoc(greetingRef).catch(() => null);
      if (!existingSnap || !existingSnap.exists()) {
        const greetingPayload = buildSupportMessageDoc({
          ticketId,
          senderType: 'admin',
          senderName: chosenAgent,
          senderUid: adminUid || 'support_desk',
          text: greetingText,
          metadata: {
            isAssignmentGreeting: true,
            approvalSeq,
          },
          createdAtSentinel: serverTimestamp(),
        });
        await setDoc(greetingRef, greetingPayload);
      }

      await updateDoc(
        doc(db, 'support_tickets', ticketId),
        sanitizeFirestoreData({
          agentTypingUntilMs: 0,
          greetingSentForSeq: approvalSeq,
          lastMessage: greetingText,
          lastSenderType: 'admin',
          unreadForAdmin: false,
          unreadForUser: true,
          updated_at: serverTimestamp(),
        })
      );
    } catch (err) {
      console.error('Failed to finalize delayed agent greeting:', err);
    } finally {
      pendingGreetingTasks.delete(taskKey);
    }
  })();

  pendingGreetingTasks.set(taskKey, task);
  return task;
}

interface KbFormState {
  id: string | null;
  title: string;
  category: string;
  alternativeQuestions: string[];
  altInput: string;
  keywordsText: string;
  answer: string;
  followUpEntryIds: string[];
  followUpQuestions: string[];
  followUpInput: string;
  showPreview: boolean;
  dynamicContextType: SupportDynamicContextType;
  triggersLiveSupport: boolean;
  publicationStatus: SupportKnowledgePublicationStatus;
  sortOrder: number;
}

const EMPTY_KB_FORM: KbFormState = {
  id: null,
  title: '',
  category: SUPPORT_KB_CATEGORIES[0],
  alternativeQuestions: [],
  altInput: '',
  keywordsText: '',
  answer: '',
  followUpEntryIds: [],
  followUpQuestions: [],
  followUpInput: '',
  showPreview: false,
  dynamicContextType: 'none',
  triggersLiveSupport: false,
  publicationStatus: 'published',
  sortOrder: 100,
};

interface UnansweredReviewState {
  item: SupportUnansweredQuestion;
  title: string;
  category: string;
  alternativeQuestions: string[];
  altInput: string;
  keywordsText: string;
  answer: string;
  followUpEntryIds: string[];
  followUpQuestions: string[];
  followUpInput: string;
  showPreview: boolean;
  dynamicContextType: SupportDynamicContextType;
  triggersLiveSupport: boolean;
  publishTargetMode: 'create_new' | 'update_existing';
  targetExistingEntryId: string;
}

interface AgentFormState {
  id: string | null;
  displayName: string;
  gender: 'female' | 'male' | 'neutral';
  roleTitle: string;
  photoUrl: string;
  photoDataUrl: string;
  photoMimeType?: 'image/webp' | 'image/jpeg' | 'image/png';
  photoWidth?: number;
  photoHeight?: number;
  photoByteSize?: number;
  storagePath: string;
  isActive: boolean;
}

const EMPTY_AGENT_FORM: AgentFormState = {
  id: null,
  displayName: '',
  gender: 'female',
  roleTitle: 'Customer Support Specialist',
  photoUrl: '',
  photoDataUrl: '',
  storagePath: '',
  isActive: true,
};

interface WelcomeDraftItem {
  id: string;
  questionText: string;
  isActive: boolean;
  displayOrder: number;
  category: string;
  linkedEntryId: string;
  isExistingInFirestore: boolean;
}

export default function CipherCustomerSupport({
  supportTickets,
  users,
  selectedSupportTicket,
  setSelectedSupportTicket,
  seenSupportTicketIds,
  setSeenSupportTicketIds,
  adminUid,
  initialSubTab,
  initialSubTabNonce,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  canManage = true,
  canAccessTicket,
}: CipherCustomerSupportProps) {
  const { effectiveTheme } = useTheme();
  const isLight = effectiveTheme === 'light';
  const canCreateSupport = canCreate || canManage;
  const canEditSupport = canEdit || canManage;
  const canDeleteSupport = canDelete || canManage;
  const canModifySupport = canCreateSupport || canEditSupport || canManage;
  const checkTicketAllowed = useMemo(
    () => canAccessTicket || (() => true),
    [canAccessTicket]
  );
  const [activeTab, setActiveTab] = useState<SupportDeskTab>(initialSubTab || 'live_support');
  const [pendingDeleteTicket, setPendingDeleteTicket] = useState<any | null>(null);
  const [isDeletingTicket, setIsDeletingTicket] = useState(false);

  // --- LIVE TICKET STATES ---
  const [filter, setFilter] = useState<SupportFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [transcript, setTranscript] = useState<any[]>([]);
  const [replyText, setReplyText] = useState('');
  const [selectedAgentOption, setSelectedAgentOption] = useState<string>('');
  const [customAgentName, setCustomAgentName] = useState<string>('');
  const [isAssigningAgent, setIsAssigningAgent] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isTogglingVa, setIsTogglingVa] = useState(false);
  const [showSessionControls, setShowSessionControls] = useState(false);
  const [showAgentTemplatePicker, setShowAgentTemplatePicker] = useState(false);
  const [agentTemplateSearch, setAgentTemplateSearch] = useState('');
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [adminTypingClockNow, setAdminTypingClockNow] = useState(() => Date.now());
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [adminPendingImage, setAdminPendingImage] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);
  const [adminImageProgress, setAdminImageProgress] = useState<number | null>(null);
  const [adminImageError, setAdminImageError] = useState<string | null>(null);
  const [adminLightboxImage, setAdminLightboxImage] = useState<{
    url: string;
    fileName?: string;
    mimeType?: string;
  } | null>(null);

  // --- ARCHIVE FILTER & INACTIVITY CONFIG STATES ---
  const [copiedChatId, setCopiedChatId] = useState<string | null>(null);
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveDateFilter, setArchiveDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [archiveAgentFilter, setArchiveAgentFilter] = useState<string>('all');
  const [archiveTypeFilter, setArchiveTypeFilter] = useState<
    'all' | 'bank_transfer' | 'live_support' | 'general'
  >('all');
  const [archiveHasImagesOnly, setArchiveHasImagesOnly] = useState(false);
  const [archiveReasonFilter, setArchiveReasonFilter] = useState<string>('all');
  const [inactivityTimeoutMinutes, setInactivityTimeoutMinutes] = useState<number>(5);
  const [inactivityWarningLeadMinutes, setInactivityWarningLeadMinutes] = useState<number>(5);
  const [inactivityAutoEnabled, setInactivityAutoEnabled] = useState<boolean>(true);
  const [isSavingInactivityConfig, setIsSavingInactivityConfig] = useState<boolean>(false);

  useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab);
      setSelectedSupportTicket(null);
    }
  }, [initialSubTab, initialSubTabNonce, setSelectedSupportTicket]);

  // --- KNOWLEDGE BASE & DYNAMIC CATEGORIES STATES ---
  const [kbEntries, setKbEntries] = useState<SupportKnowledgeEntry[]>([]);
  const [kbLoaded, setKbLoaded] = useState(false);
  const [kbMetaSeeded, setKbMetaSeeded] = useState<boolean | null>(null);
  const [kbCategoryDocs, setKbCategoryDocs] = useState<SupportKbCategoryItem[]>([]);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [categoriesMetaSeeded, setCategoriesMetaSeeded] = useState<boolean | null>(null);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDesc, setNewCategoryDesc] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [editCategoryDesc, setEditCategoryDesc] = useState('');
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [pendingDeleteCatId, setPendingDeleteCatId] = useState<string | null>(null);

  const [kbSearch, setKbSearch] = useState('');
  const [kbCategoryFilter, setKbCategoryFilter] = useState<string>('all');
  const [kbStatusFilter, setKbStatusFilter] = useState<'all' | SupportKnowledgePublicationStatus>('all');
  const [isKbEditorOpen, setIsKbEditorOpen] = useState(false);
  const [kbForm, setKbForm] = useState<KbFormState>(EMPTY_KB_FORM);
  const [isSavingKb, setIsSavingKb] = useState(false);
  const [isSyncingDefaults, setIsSyncingDefaults] = useState(false);
  const [pendingDeleteKbId, setPendingDeleteKbId] = useState<string | null>(null);

  // --- SUPPORT AGENT PROFILES STATES ---
  const [supportAgents, setSupportAgents] = useState<SupportAgentProfile[]>([]);
  const [agentsLoaded, setAgentsLoaded] = useState(false);
  const [agentsMetaSeeded, setAgentsMetaSeeded] = useState<boolean | null>(null);
  const [isAgentModalOpen, setIsAgentModalOpen] = useState(false);
  const [agentForm, setAgentForm] = useState<AgentFormState>(EMPTY_AGENT_FORM);
  const [agentPendingPhoto, setAgentPendingPhoto] = useState<PreparedAgentAvatarData | null>(null);
  const [isProcessingAgentPhoto, setIsProcessingAgentPhoto] = useState(false);
  const [agentRemoveExistingPhoto, setAgentRemoveExistingPhoto] = useState(false);
  const [agentPhotoError, setAgentPhotoError] = useState<string | null>(null);
  const [isSavingAgent, setIsSavingAgent] = useState(false);
  const [isSyncingAgents, setIsSyncingAgents] = useState(false);
  const [pendingDeleteAgentId, setPendingDeleteAgentId] = useState<string | null>(null);

  // --- UNANSWERED QUESTIONS STATES ---
  const [unansweredList, setUnansweredList] = useState<SupportUnansweredQuestion[]>([]);
  const [uqStatusFilter, setUqStatusFilter] = useState<CanonicalUnansweredFilter>('all');
  const [uqSearch, setUqSearch] = useState('');
  const [uqReview, setUqReview] = useState<UnansweredReviewState | null>(null);
  const [isSavingUqReview, setIsSavingUqReview] = useState(false);
  const [pendingDeleteUqId, setPendingDeleteUqId] = useState<string | null>(null);

  // --- WELCOME QUESTIONS MANAGER STATES ---
  const [welcomeDocs, setWelcomeDocs] = useState<SupportWelcomeQuestion[]>([]);
  const [welcomeLoaded, setWelcomeLoaded] = useState(false);
  const [welcomeMetaSeeded, setWelcomeMetaSeeded] = useState<boolean | null>(null);
  const [welcomeDrafts, setWelcomeDrafts] = useState<WelcomeDraftItem[]>([]);
  const [welcomeDirty, setWelcomeDirty] = useState(false);
  const [newWelcomeText, setNewWelcomeText] = useState('');
  const [newWelcomeCategory, setNewWelcomeCategory] = useState<string>('');
  const [newWelcomeLinkedEntryId, setNewWelcomeLinkedEntryId] = useState<string>('');
  const [newWelcomeActive, setNewWelcomeActive] = useState(true);
  const [editingWelcomeId, setEditingWelcomeId] = useState<string | null>(null);
  const [isPublishingWelcome, setIsPublishingWelcome] = useState(false);

  const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true
  );
  const [adminViewportBox, setAdminViewportBox] = useState<{
    height: number | null;
    offsetTop: number;
  }>({
    height: null,
    offsetTop: 0,
  });

  const transcriptBoxRef = useRef<HTMLDivElement>(null);
  const adminShouldAutoScrollRef = useRef(true);
  const detailPanelRef = useRef<HTMLDivElement>(null);
  const sessionPopoverRef = useRef<HTMLDivElement>(null);
  const adminFileInputRef = useRef<HTMLInputElement>(null);
  const adminTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAdminTypingWriteMsRef = useRef(0);
  const lastAdminTypingTicketIdRef = useRef<string | null>(null);
  const autoSeedTriggeredRef = useRef(false);
  const autoSeedWelcomeTriggeredRef = useRef(false);
  const autoSeedCategoriesTriggeredRef = useRef(false);
  const autoSeedAgentsTriggeredRef = useRef(false);
  const consolidateUqInFlightRef = useRef(false);

  const liveTicket = useMemo(() => {
    if (!selectedSupportTicket) return null;
    if (!checkTicketAllowed(selectedSupportTicket.id)) return null;
    return supportTickets.find((t) => t.id === selectedSupportTicket.id) || selectedSupportTicket;
  }, [supportTickets, selectedSupportTicket, checkTicketAllowed]);

  useEffect(() => {
    if (selectedSupportTicket?.id && !checkTicketAllowed(selectedSupportTicket.id)) {
      setSelectedSupportTicket(null);
    }
  }, [selectedSupportTicket?.id, checkTicketAllowed, setSelectedSupportTicket]);

  const managedAgentsList = useMemo<SupportAgentProfile[]>(() => {
    if (supportAgents.length > 0) return supportAgents;
    if (agentsMetaSeeded === true) return [];
    return DEFAULT_SUPPORT_AGENT_PROFILES.map((a) => ({
      ...a,
      isActive: true,
    }));
  }, [supportAgents, agentsMetaSeeded]);

  const activeManagedAgents = useMemo(() => {
    return managedAgentsList.filter((a) => a.isActive !== false);
  }, [managedAgentsList]);

  const liveAssignedValidAgent = useMemo(() => {
    if (!liveTicket?.assignedAgentName) return '';
    return isValidSupportAgentName(liveTicket.assignedAgentName)
      ? liveTicket.assignedAgentName.trim()
      : '';
  }, [liveTicket?.assignedAgentName]);

  const matchedAssignedAgentProfile = useMemo(() => {
    if (!liveTicket) return null;
    const byId = liveTicket.assignedAgentId
      ? managedAgentsList.find((a) => a.id === liveTicket.assignedAgentId)
      : undefined;
    if (byId) return byId;
    if (liveAssignedValidAgent) {
      const lower = liveAssignedValidAgent.toLowerCase();
      return managedAgentsList.find((a) => a.displayName.toLowerCase() === lower) || null;
    }
    return null;
  }, [liveTicket, managedAgentsList, liveAssignedValidAgent]);

  const resolvedSelectedAgentName = useMemo(() => {
    if (selectedAgentOption === CUSTOM_AGENT_SENTINEL) {
      return customAgentName.trim();
    }
    return selectedAgentOption.trim();
  }, [selectedAgentOption, customAgentName]);

  const selectedAgentProfilePreview = useMemo(() => {
    if (!resolvedSelectedAgentName) return null;
    const lower = resolvedSelectedAgentName.toLowerCase();
    return activeManagedAgents.find((a) => a.displayName.toLowerCase() === lower) || null;
  }, [resolvedSelectedAgentName, activeManagedAgents]);

  // Sync selector when switching tickets; never auto-pick random names or 'Cipher'
  useEffect(() => {
    if (!liveTicket?.id) {
      setSelectedAgentOption('');
      setCustomAgentName('');
      return;
    }
    const existing = sanitizeDisplayAgentName(liveTicket.assignedAgentName);
    if (existing) {
      const matchesManaged = activeManagedAgents.some(
        (a) => a.displayName.toLowerCase() === existing.toLowerCase()
      );
      if (matchesManaged) {
        const canonical = activeManagedAgents.find(
          (a) => a.displayName.toLowerCase() === existing.toLowerCase()
        );
        setSelectedAgentOption(canonical ? canonical.displayName : existing);
        setCustomAgentName('');
      } else {
        setSelectedAgentOption(CUSTOM_AGENT_SENTINEL);
        setCustomAgentName(existing);
      }
    } else {
      setSelectedAgentOption('');
      setCustomAgentName('');
    }
  }, [liveTicket?.id, liveTicket?.assignedAgentName, activeManagedAgents]);

  // Recover any assigned human ticket whose approval greeting hasn't finished yet
  useEffect(() => {
    if (!canEditSupport) return;
    for (const ticket of supportTickets) {
      if (
        ticket?.id &&
        checkTicketAllowed(ticket.id) &&
        ticket.status === 'assigned' &&
        ticket.handlingMode === 'human' &&
        Number(ticket.assignmentApprovalSeq || 0) > Number(ticket.greetingSentForSeq || 0)
      ) {
        const chosenAgent = sanitizeDisplayAgentName(ticket.assignedAgentName);
        if (!chosenAgent) continue;
        const seq = Number(ticket.assignmentApprovalSeq);
        const remainingMs = Math.max(
          0,
          Math.min(2000, Number(ticket.agentTypingUntilMs || 0) - Date.now())
        );
        scheduleOrCompleteAgentGreeting({
          ticketId: ticket.id,
          chosenAgent,
          approvalSeq: seq,
          adminUid,
          delayMs: remainingMs,
        });
      }
    }
  }, [supportTickets, adminUid, canEditSupport, checkTicketAllowed]);

  // Subscribe to Knowledge Base, Unanswered Questions, and Welcome Questions
  useEffect(() => {
    const unsubKb = onSnapshot(
      collection(db, 'support_knowledge_base'),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportKnowledgeEntry[];
        rows.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
        setKbEntries(rows);
        setKbLoaded(true);
      },
      (err) => {
        console.error('Support KB listener error:', err);
        setKbLoaded(true);
      }
    );

    const unsubMeta = onSnapshot(
      doc(db, 'settings', 'support_kb_meta'),
      (snap) => {
        setKbMetaSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      () => {
        setKbMetaSeeded(false);
      }
    );

    const unsubUq = onSnapshot(
      collection(db, 'support_unanswered_questions'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportUnansweredQuestion[];
        list.sort(
          (a, b) =>
            Math.max(toMs(b.lastAskedAt), toMs(b.updatedAt), toMs(b.createdAt)) -
            Math.max(toMs(a.lastAskedAt), toMs(a.updatedAt), toMs(a.createdAt))
        );
        setUnansweredList(list);
      },
      (err) => {
        console.error('Unanswered questions listener error:', err);
      }
    );

    const unsubWq = onSnapshot(
      collection(db, 'support_welcome_questions'),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportWelcomeQuestion[];
        rows.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
        setWelcomeDocs(rows);
        setWelcomeLoaded(true);
      },
      (err) => {
        console.error('Welcome questions listener error:', err);
        setWelcomeLoaded(true);
      }
    );

    const unsubWqMeta = onSnapshot(
      doc(db, 'settings', 'support_welcome_meta'),
      (snap) => {
        setWelcomeMetaSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      () => {
        setWelcomeMetaSeeded(false);
      }
    );

    const unsubCats = onSnapshot(
      collection(db, 'support_kb_categories'),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportKbCategoryItem[];
        rows.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
        setKbCategoryDocs(rows);
        setCategoriesLoaded(true);
      },
      (err) => {
        console.error('Support KB categories listener error:', err);
        setCategoriesLoaded(true);
      }
    );

    const unsubCatsMeta = onSnapshot(
      doc(db, 'settings', 'support_categories_meta'),
      (snap) => {
        setCategoriesMetaSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      () => {
        setCategoriesMetaSeeded(false);
      }
    );

    const unsubAgents = onSnapshot(
      collection(db, 'support_agents'),
      (snap) => {
        const rows = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportAgentProfile[];
        rows.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
        setSupportAgents(rows);
        setAgentsLoaded(true);
      },
      (err) => {
        console.error('Support agents listener error:', err);
        setAgentsLoaded(true);
      }
    );

    const unsubAgentsMeta = onSnapshot(
      doc(db, 'settings', 'support_agents_meta'),
      (snap) => {
        setAgentsMetaSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      () => {
        setAgentsMetaSeeded(false);
      }
    );

    const unsubInactivityCfg = onSnapshot(
      doc(db, 'settings', 'support_inactivity_config'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as any;
        const isV3 = Number(d.sequenceVersion || 0) >= 3;
        if (isV3) {
          const rawReminder = d.inactivityTimeoutMinutes ?? d.reminderDelayMinutes ?? 5;
          if (typeof rawReminder === 'number' && Number.isFinite(rawReminder)) {
            setInactivityTimeoutMinutes(Math.max(1, Math.min(60, Math.round(rawReminder))));
          }
          const rawCloseAfter = d.closeAfterReminderMinutes ?? d.warningLeadMinutes ?? 5;
          if (typeof rawCloseAfter === 'number' && Number.isFinite(rawCloseAfter)) {
            setInactivityWarningLeadMinutes(Math.max(1, Math.min(120, Math.round(rawCloseAfter))));
          }
        } else {
          setInactivityTimeoutMinutes(5);
          setInactivityWarningLeadMinutes(5);
        }
        const rawEnabled = d.enabled ?? d.autoArchiveEnabled;
        if (typeof rawEnabled === 'boolean') {
          setInactivityAutoEnabled(rawEnabled);
        }
      },
      () => {}
    );

    return () => {
      unsubKb();
      unsubMeta();
      unsubUq();
      unsubWq();
      unsubWqMeta();
      unsubCats();
      unsubCatsMeta();
      unsubAgents();
      unsubAgentsMeta();
      unsubInactivityCfg();
    };
  }, []);

  // Keep working Welcome Questions draft synced when admin does not have unsaved local edits
  useEffect(() => {
    if (!welcomeLoaded || welcomeDirty) return;
    const sourceList =
      welcomeDocs.length > 0
        ? welcomeDocs
        : welcomeMetaSeeded === true
        ? []
        : DEFAULT_WELCOME_QUESTIONS.map((q) => ({ ...q }));

    setWelcomeDrafts(
      sourceList
        .slice()
        .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
        .map((q, index) => ({
          id: q.id,
          questionText: q.questionText,
          isActive: q.isActive !== false,
          displayOrder: index,
          category: q.category || '',
          linkedEntryId: q.linkedEntryId || '',
          isExistingInFirestore: welcomeDocs.some((d) => d.id === q.id),
        }))
    );
  }, [welcomeDocs, welcomeLoaded, welcomeMetaSeeded, welcomeDirty]);

  // Automatically initialize Firestore KB with migrated CGA knowledge once if unseeded
  useEffect(() => {
    if (!canModifySupport) return;
    if (!kbLoaded || kbMetaSeeded === null || autoSeedTriggeredRef.current) return;
    if (kbMetaSeeded === true || kbEntries.length > 0) {
      if (kbEntries.length > 0 && kbMetaSeeded === false) {
        autoSeedTriggeredRef.current = true;
        setDoc(
          doc(db, 'settings', 'support_kb_meta'),
          { seeded: true, updatedAt: serverTimestamp(), entryCount: kbEntries.length },
          { merge: true }
        ).catch(() => {});
      }
      return;
    }

    autoSeedTriggeredRef.current = true;
    (async () => {
      try {
        await Promise.all(
          DEFAULT_SUPPORT_KB_ENTRIES.map((entry) =>
            setDoc(
              doc(db, 'support_knowledge_base', entry.id),
              sanitizeFirestoreData({
                id: entry.id,
                title: entry.title,
                alternativeQuestions: entry.alternativeQuestions,
                answer: entry.answer,
                category: entry.category,
                keywords: entry.keywords,
                followUpEntryIds: entry.followUpEntryIds || [],
                followUpQuestions: entry.followUpQuestions || [],
                isActive: true,
                publicationStatus: 'published',
                triggersLiveSupport: Boolean(entry.triggersLiveSupport),
                dynamicContextType: entry.dynamicContextType || 'none',
                sortOrder: entry.sortOrder,
                createdByName: 'CGA Administration',
                updatedByName: 'CGA Administration',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            )
          )
        );
        await setDoc(
          doc(db, 'settings', 'support_kb_meta'),
          {
            seeded: true,
            seededAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            entryCount: DEFAULT_SUPPORT_KB_ENTRIES.length,
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Automatic KB seed notice:', err);
      }
    })();
  }, [kbLoaded, kbMetaSeeded, kbEntries.length]);

  // Automatically initialize Firestore KB Categories once if unseeded
  useEffect(() => {
    if (!canModifySupport) return;
    if (!categoriesLoaded || categoriesMetaSeeded === null || autoSeedCategoriesTriggeredRef.current) return;
    if (categoriesMetaSeeded === true || kbCategoryDocs.length > 0) {
      if (kbCategoryDocs.length > 0 && categoriesMetaSeeded === false) {
        autoSeedCategoriesTriggeredRef.current = true;
        setDoc(
          doc(db, 'settings', 'support_categories_meta'),
          { seeded: true, updatedAt: serverTimestamp(), count: kbCategoryDocs.length },
          { merge: true }
        ).catch(() => {});
      }
      return;
    }

    autoSeedCategoriesTriggeredRef.current = true;
    (async () => {
      try {
        const batch = writeBatch(db);
        SUPPORT_KB_CATEGORIES.forEach((catName, idx) => {
          const slug = catName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 48);
          const id = `cat_${slug || idx}`;
          batch.set(
            doc(db, 'support_kb_categories', id),
            sanitizeFirestoreData({
              id,
              name: catName,
              displayOrder: idx,
              isActive: true,
              updatedByName: 'CGA Administration',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        });
        batch.set(
          doc(db, 'settings', 'support_categories_meta'),
          {
            seeded: true,
            seededAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            count: SUPPORT_KB_CATEGORIES.length,
          },
          { merge: true }
        );
        await batch.commit();
      } catch (err) {
        console.error('Automatic KB categories seed notice:', err);
      }
    })();
  }, [categoriesLoaded, categoriesMetaSeeded, kbCategoryDocs.length]);

  // Automatically initialize Firestore Support Agent profiles once if unseeded
  useEffect(() => {
    if (!canModifySupport) return;
    if (!agentsLoaded || agentsMetaSeeded === null || autoSeedAgentsTriggeredRef.current) return;
    if (agentsMetaSeeded === true || supportAgents.length > 0) {
      if (supportAgents.length > 0 && agentsMetaSeeded === false) {
        autoSeedAgentsTriggeredRef.current = true;
        setDoc(
          doc(db, 'settings', 'support_agents_meta'),
          { seeded: true, updatedAt: serverTimestamp(), count: supportAgents.length },
          { merge: true }
        ).catch(() => {});
      }
      return;
    }

    autoSeedAgentsTriggeredRef.current = true;
    (async () => {
      try {
        const batch = writeBatch(db);
        DEFAULT_SUPPORT_AGENT_PROFILES.forEach((agent) => {
          batch.set(
            doc(db, 'support_agents', agent.id),
            sanitizeFirestoreData({
              id: agent.id,
              displayName: agent.displayName,
              gender: agent.gender,
              roleTitle: agent.roleTitle,
              isActive: true,
              updatedByName: 'CGA Administration',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        });
        batch.set(
          doc(db, 'settings', 'support_agents_meta'),
          {
            seeded: true,
            seededAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            count: DEFAULT_SUPPORT_AGENT_PROFILES.length,
          },
          { merge: true }
        );
        await batch.commit();
      } catch (err) {
        console.error('Automatic support agents seed notice:', err);
      }
    })();
  }, [agentsLoaded, agentsMetaSeeded, supportAgents.length]);

  // Automatically initialize Firestore Welcome Questions once if unseeded
  useEffect(() => {
    if (!canModifySupport) return;
    if (!welcomeLoaded || welcomeMetaSeeded === null || autoSeedWelcomeTriggeredRef.current) return;
    if (welcomeMetaSeeded === true || welcomeDocs.length > 0) {
      if (welcomeDocs.length > 0 && welcomeMetaSeeded === false) {
        autoSeedWelcomeTriggeredRef.current = true;
        setDoc(
          doc(db, 'settings', 'support_welcome_meta'),
          {
            seeded: true,
            updatedAt: serverTimestamp(),
            activeCount: welcomeDocs.filter((d) => d.isActive).length,
          },
          { merge: true }
        ).catch(() => {});
      }
      return;
    }

    autoSeedWelcomeTriggeredRef.current = true;
    (async () => {
      try {
        await Promise.all(
          DEFAULT_WELCOME_QUESTIONS.map((item) =>
            setDoc(
              doc(db, 'support_welcome_questions', item.id),
              sanitizeFirestoreData({
                id: item.id,
                questionText: item.questionText,
                isActive: item.isActive,
                displayOrder: item.displayOrder,
                category: item.category,
                linkedEntryId: item.linkedEntryId,
                updatedByName: 'CGA Administration',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              })
            )
          )
        );
        await setDoc(
          doc(db, 'settings', 'support_welcome_meta'),
          {
            seeded: true,
            seededAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            activeCount: DEFAULT_WELCOME_QUESTIONS.length,
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Automatic Welcome Questions seed notice:', err);
      }
    })();
  }, [welcomeLoaded, welcomeMetaSeeded, welcomeDocs.length]);

  // Automatically consolidate equivalent open Unanswered Questions in Firestore
  useEffect(() => {
    if (!canModifySupport) return;
    if (consolidateUqInFlightRef.current || unansweredList.length < 2) return;

    const openItems = unansweredList.filter((item) => {
      const st = normalizeUnansweredStatus(item.status);
      return st === 'new' || st === 'under_review' || st === 'answer_drafted';
    });
    if (openItems.length < 2) return;

    // Group equivalent questions cleanly, preserving any already-drafted/oldest primary
    const clusters: SupportUnansweredQuestion[][] = [];
    for (const item of openItems) {
      const targetCluster = clusters.find((cluster) =>
        areQuestionsEquivalent(cluster[0].questionText, item.questionText)
      );
      if (targetCluster) {
        targetCluster.push(item);
      } else {
        clusters.push([item]);
      }
    }

    const multiClusters = clusters.filter((c) => c.length > 1);
    if (multiClusters.length === 0) return;

    consolidateUqInFlightRef.current = true;
    (async () => {
      try {
        for (const cluster of multiClusters) {
          // Prefer an item that already has a draft answer or earliest createdAt
          const sorted = [...cluster].sort((a, b) => {
            const aHasDraft = a.draftAnswer ? 1 : 0;
            const bHasDraft = b.draftAnswer ? 1 : 0;
            if (aHasDraft !== bHasDraft) return bHasDraft - aHasDraft;
            return toMs(a.createdAt) - toMs(b.createdAt);
          });

          const primary = sorted[0];
          const duplicates = sorted.slice(1);
          const mergedCount = cluster.reduce(
            (sum, q) => sum + Math.max(1, Number(q.occurrenceCount || 1)),
            0
          );

          const phrasingsSet = new Set<string>(primary.alternativePhrasings || []);
          const primaryNorm = normalizeQueryText(primary.questionText);
          for (const dup of duplicates) {
            const qText = String(dup.questionText || '').trim();
            if (qText && normalizeQueryText(qText) !== primaryNorm) {
              phrasingsSet.add(qText);
            }
            for (const alt of dup.alternativePhrasings || []) {
              const cleanAlt = String(alt || '').trim();
              if (cleanAlt && normalizeQueryText(cleanAlt) !== primaryNorm) {
                phrasingsSet.add(cleanAlt);
              }
            }
          }

          const latestAskedMs = Math.max(
            ...cluster.map((q) => Math.max(toMs(q.lastAskedAt), toMs(q.updatedAt), toMs(q.createdAt)))
          );

          await updateDoc(
            doc(db, 'support_unanswered_questions', primary.id),
            sanitizeFirestoreData({
              occurrenceCount: Math.min(100000, mergedCount),
              canonicalKey: primary.canonicalKey || computeCanonicalQuestionKey(primary.questionText),
              suggestedCategory: primary.suggestedCategory || inferSupportCategory(primary.questionText),
              alternativePhrasings: Array.from(phrasingsSet).slice(0, 50),
              lastAskedAt:
                latestAskedMs > toMs(primary.lastAskedAt || primary.createdAt)
                  ? serverTimestamp()
                  : undefined,
              updatedAt: serverTimestamp(),
            })
          );

          for (const dup of duplicates) {
            await deleteDoc(doc(db, 'support_unanswered_questions', dup.id));
          }
        }
      } catch (err) {
        console.warn('Unanswered question grouping consolidation notice:', err);
      } finally {
        consolidateUqInFlightRef.current = false;
      }
    })();
  }, [unansweredList]);

  // Periodically trigger backend reconciliation so completed/resolved chats close cleanly 1 hour after resolution
  useEffect(() => {
    let cancelled = false;
    const triggerReconcile = async () => {
      try {
        const currentUser = auth.currentUser;
        if (!currentUser) return;
        const token = await currentUser.getIdToken();
        if (!token || cancelled) return;
        await fetch('/api/support/reconcile-sessions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        }).catch(() => {});
      } catch {
        // Silent background reconcile failure
      }
    };

    triggerReconcile();
    const timer = setInterval(triggerReconcile, 20 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const matchedUserProfile = useMemo(() => {
    if (!liveTicket || liveTicket.isGuest) return null;
    return (
      users.find(
        (u) =>
          u.id === liveTicket.userId ||
          u.uid === liveTicket.userId ||
          (liveTicket.email && u.email === liveTicket.email)
      ) || null
    );
  }, [liveTicket, users]);

  // Track browser online/offline connectivity
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Reset UI states when switching tickets
  useEffect(() => {
    adminShouldAutoScrollRef.current = true;
    setAvatarLoadFailed(false);
    setShowSessionControls(false);
    setAdminPendingImage((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setAdminImageProgress(null);
    setAdminImageError(null);
    setAdminLightboxImage(null);
  }, [liveTicket?.id]);

  // Pin mobile admin conversation window inside visualViewport so soft keyboard keeps composer visible
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 1024px)') : null;
    const updateBreakpoint = () => {
      setIsDesktopViewport(mq ? mq.matches : window.innerWidth >= 1024);
    };
    updateBreakpoint();
    mq?.addEventListener?.('change', updateBreakpoint);
    window.addEventListener('resize', updateBreakpoint);
    return () => {
      mq?.removeEventListener?.('change', updateBreakpoint);
      window.removeEventListener('resize', updateBreakpoint);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !liveTicket?.id || isDesktopViewport) return;

    const syncViewport = () => {
      const vv = window.visualViewport;
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
      if (vv) {
        setAdminViewportBox({
          height: Math.round(vv.height),
          offsetTop: Math.max(0, Math.round(vv.offsetTop)),
        });
      } else {
        setAdminViewportBox({
          height: window.innerHeight,
          offsetTop: 0,
        });
      }
    };

    syncViewport();
    const rafId = window.requestAnimationFrame(syncViewport);
    const vv = window.visualViewport;
    window.addEventListener('resize', syncViewport);
    if (vv) {
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncViewport);
      if (vv) {
        vv.removeEventListener('resize', syncViewport);
        vv.removeEventListener('scroll', syncViewport);
      }
    };
  }, [liveTicket?.id, activeTab, isDesktopViewport]);

  // Close session popover when clicking outside
  useEffect(() => {
    if (!showSessionControls) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        sessionPopoverRef.current &&
        !sessionPopoverRef.current.contains(e.target as Node)
      ) {
        setShowSessionControls(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [showSessionControls]);

  // Tick typing clock while customer or VA typing TTL is active
  useEffect(() => {
    const custUntil = Number(liveTicket?.customerTypingUntilMs || 0);
    const vaUntil = Number(liveTicket?.vaTypingUntilMs || 0);
    const now = Date.now();
    if (custUntil <= now && vaUntil <= now) return;

    setAdminTypingClockNow(now);
    const interval = setInterval(() => {
      const current = Date.now();
      setAdminTypingClockNow(current);
      if (custUntil <= current && vaUntil <= current) {
        clearInterval(interval);
      }
    }, 350);

    return () => clearInterval(interval);
  }, [liveTicket?.customerTypingUntilMs, liveTicket?.vaTypingUntilMs]);

  // Clear admin typing signal on unmount
  useEffect(() => {
    return () => {
      if (adminTypingTimerRef.current) {
        clearTimeout(adminTypingTimerRef.current);
      }
      if (lastAdminTypingTicketIdRef.current && lastAdminTypingWriteMsRef.current > 0) {
        const tid = lastAdminTypingTicketIdRef.current;
        updateDoc(doc(db, 'support_tickets', tid), { agentTypingUntilMs: 0 }).catch(() => {});
      }
    };
  }, []);

  // Real-time transcript listener (with offline/pending metadata & Map deduplication)
  useEffect(() => {
    if (!liveTicket?.id || !checkTicketAllowed(liveTicket.id)) {
      setTranscript([]);
      return;
    }

    const msgCol = collection(db, 'support_tickets', liveTicket.id, 'messages');
    const unsubscribe = onSnapshot(
      msgCol,
      { includeMetadataChanges: true },
      (snap) => {
        const deduped = new Map<string, any>();
        snap.docs.forEach((d) => {
          deduped.set(d.id, {
            id: d.id,
            ...d.data(),
            hasPendingWrites: d.metadata.hasPendingWrites,
          });
        });
        const list = Array.from(deduped.values());
        list.sort((a: any, b: any) => {
          const tA = a.clientTimestamp || toMs(a.created_at);
          const tB = b.clientTimestamp || toMs(b.created_at);
          return tA - tB;
        });
        setTranscript(list);
      },
      (err) => console.error('Admin support transcript sync error:', err)
    );

    return () => unsubscribe();
  }, [liveTicket?.id]);

  // Keep transcript scrolled internally without scrolling the outer admin <main> viewport,
  // while preserving scroll position if the admin scrolled up to read earlier messages.
  useEffect(() => {
    const box = transcriptBoxRef.current;
    if (box && adminShouldAutoScrollRef.current) {
      box.scrollTop = box.scrollHeight;
    }
  }, [
    transcript.length,
    liveTicket?.id,
    liveTicket?.customerTypingUntilMs,
    liveTicket?.vaTypingUntilMs,
    adminViewportBox.height,
  ]);

  const sortedTickets = useMemo(() => {
    return supportTickets
      .filter((t) => checkTicketAllowed(t.id))
      .sort((a, b) => {
        const aTime = Math.max(toMs(a.updated_at), toMs(a.created_at));
        const bTime = Math.max(toMs(b.updated_at), toMs(b.created_at));
        return bTime - aTime;
      });
  }, [supportTickets, checkTicketAllowed]);

  const nonDeletedTickets = useMemo(() => {
    return sortedTickets.filter(
      (t) => t.status !== 'deleted' && t.isDeleted !== true
    );
  }, [sortedTickets]);

  const activeTickets = useMemo(() => {
    return nonDeletedTickets.filter(
      (t) =>
        t.status !== 'archived' &&
        t.isArchived !== true
    );
  }, [nonDeletedTickets]);

  const archivedTickets = useMemo(() => {
    return nonDeletedTickets
      .filter(
        (t) =>
          t.status === 'archived' || t.isArchived === true
      )
      .sort((a, b) => {
        const aTime = Math.max(toMs(a.archivedAt), Number(a.archivedAtMs || 0), toMs(a.updated_at), toMs(a.created_at));
        const bTime = Math.max(toMs(b.archivedAt), Number(b.archivedAtMs || 0), toMs(b.updated_at), toMs(b.created_at));
        return bTime - aTime;
      });
  }, [nonDeletedTickets]);

  const filteredTickets = useMemo(() => {
    const trimmedSearch = searchQuery.trim();
    const sourceList = trimmedSearch ? nonDeletedTickets : activeTickets;
    return sourceList.filter((t) => {
      const isBank = Boolean(t.bankTransferRequest || t.category === 'bank_transfer_request');
      const awaitingAdmin =
        t.lastSenderType === 'user' || t.awaitingPaymentVerification === true;
      const awaitingCustomer =
        (t.lastSenderType === 'admin' || t.resolutionPromptPending === true) &&
        t.awaitingPaymentVerification !== true;
      const hasImages = Boolean(t.hasAttachments || t.screenshot);

      if (filter === 'bank_transfer' && !isBank) return false;
      if (filter === 'queued' && t.status !== 'queued' && t.handlingMode !== 'queued') return false;
      if (filter === 'awaiting_admin' && !awaitingAdmin) return false;
      if (filter === 'awaiting_customer' && !awaitingCustomer) return false;
      if (filter === 'has_images' && !hasImages) return false;
      if (
        filter === 'open' &&
        t.status !== 'open' &&
        t.status !== 'reopened' &&
        t.status !== 'in-progress'
      ) {
        return false;
      }
      if (filter === 'assigned' && t.status !== 'assigned' && t.handlingMode !== 'human') {
        return false;
      }
      if (filter === 'pending' && t.status !== 'pending') return false;
      if (filter === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') return false;

      if (!trimmedSearch) return true;
      return doesTicketMatchSearchQuery(t, trimmedSearch);
    });
  }, [activeTickets, nonDeletedTickets, filter, searchQuery]);

  const archiveAgentOptions = useMemo(() => {
    const names = new Set<string>();
    for (const t of archivedTickets) {
      const a = sanitizeDisplayAgentName(t.assignedAgentName);
      if (a) names.add(a);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [archivedTickets]);

  const filteredArchivedTickets = useMemo(() => {
    const trimmedArchiveSearch = archiveSearch.trim();
    const nowMs = Date.now();
    return archivedTickets.filter((t) => {
      const isBank = Boolean(t.bankTransferRequest || t.category === 'bank_transfer_request');
      const isLive = Boolean(t.handlingMode === 'human' || isValidSupportAgentName(t.assignedAgentName));
      if (archiveTypeFilter === 'bank_transfer' && !isBank) return false;
      if (archiveTypeFilter === 'live_support' && (!isLive || isBank)) return false;
      if (archiveTypeFilter === 'general' && (isBank || isLive)) return false;

      if (archiveHasImagesOnly && !t.hasAttachments && !t.screenshot) return false;

      if (archiveAgentFilter !== 'all') {
        const agent = sanitizeDisplayAgentName(t.assignedAgentName) || '';
        if (agent.toLowerCase() !== archiveAgentFilter.toLowerCase()) return false;
      }

      if (archiveReasonFilter !== 'all') {
        if ((t.resolutionReason || 'other') !== archiveReasonFilter) return false;
      }

      if (archiveDateFilter !== 'all') {
        const archivedAtMs = Math.max(
          Number(t.archivedAtMs || 0),
          toMs(t.archivedAt),
          toMs(t.updated_at),
          toMs(t.created_at)
        );
        const cutoffMs =
          archiveDateFilter === 'today'
            ? nowMs - 24 * 60 * 60 * 1000
            : archiveDateFilter === '7d'
            ? nowMs - 7 * 24 * 60 * 60 * 1000
            : nowMs - 30 * 24 * 60 * 60 * 1000;
        if (archivedAtMs < cutoffMs) return false;
      }

      if (!trimmedArchiveSearch) return true;
      return doesTicketMatchSearchQuery(t, trimmedArchiveSearch);
    });
  }, [
    archivedTickets,
    archiveSearch,
    archiveDateFilter,
    archiveAgentFilter,
    archiveTypeFilter,
    archiveHasImagesOnly,
    archiveReasonFilter,
  ]);

  const counts = useMemo(() => {
    const uqNew = unansweredList.filter((u) => normalizeUnansweredStatus(u.status) === 'new').length;
    const uqUnderReview = unansweredList.filter(
      (u) => normalizeUnansweredStatus(u.status) === 'under_review'
    ).length;
    const uqDrafted = unansweredList.filter(
      (u) => normalizeUnansweredStatus(u.status) === 'answer_drafted'
    ).length;
    const uqPublished = unansweredList.filter(
      (u) => normalizeUnansweredStatus(u.status) === 'published'
    ).length;
    const uqArchived = unansweredList.filter(
      (u) => normalizeUnansweredStatus(u.status) === 'archived'
    ).length;

    const liveSupportCount = activeTickets.filter(
      (t) =>
        t.status === 'queued' ||
        t.handlingMode === 'queued' ||
        t.status === 'assigned' ||
        t.handlingMode === 'human' ||
        t.category === 'live_support' ||
        Boolean(t.bankTransferRequest)
    ).length;

    return {
      all: activeTickets.length,
      liveSupport: liveSupportCount,
      archived: archivedTickets.length,
      bank: activeTickets.filter(
        (t) => t.bankTransferRequest || t.category === 'bank_transfer_request'
      ).length,
      queued: activeTickets.filter((t) => t.status === 'queued' || t.handlingMode === 'queued')
        .length,
      awaitingAdmin: activeTickets.filter(
        (t) => t.lastSenderType === 'user' || t.awaitingPaymentVerification === true
      ).length,
      awaitingCustomer: activeTickets.filter(
        (t) =>
          (t.lastSenderType === 'admin' || t.resolutionPromptPending === true) &&
          t.awaitingPaymentVerification !== true
      ).length,
      hasImages: activeTickets.filter((t) => Boolean(t.hasAttachments || t.screenshot)).length,
      active: activeTickets.filter(
        (t) =>
          t.status === 'open' ||
          t.status === 'assigned' ||
          t.status === 'reopened' ||
          t.status === 'in-progress'
      ).length,
      resolved: activeTickets.filter((t) => t.status === 'resolved' || t.status === 'closed')
        .length,
      kbPublished: kbEntries.filter((e) => getEffectiveKbStatus(e) === 'published').length,
      kbTotal: kbEntries.length,
      unansweredOpen: uqNew + uqUnderReview + uqDrafted,
      uqNew,
      uqUnderReview,
      uqDrafted,
      uqPublished,
      uqArchived,
      welcomeActive: welcomeDrafts.filter((w) => w.isActive).length,
      welcomeTotal: welcomeDrafts.length,
      agentsActive: activeManagedAgents.length,
      agentsTotal: managedAgentsList.length,
    };
  }, [
    activeTickets,
    archivedTickets.length,
    kbEntries,
    unansweredList,
    welcomeDrafts,
    activeManagedAgents.length,
    managedAgentsList.length,
  ]);

  const displayedTickets = useMemo(() => {
    if (searchQuery.trim().length > 0) {
      return filteredTickets;
    }
    if (activeTab === 'live_support') {
      return filteredTickets.filter(
        (t) =>
          t.status === 'queued' ||
          t.handlingMode === 'queued' ||
          t.status === 'assigned' ||
          t.handlingMode === 'human' ||
          t.category === 'live_support' ||
          Boolean(t.bankTransferRequest)
      );
    }
    return filteredTickets;
  }, [filteredTickets, activeTab, searchQuery]);

  const filteredKbEntries = useMemo(() => {
    const q = kbSearch.trim().toLowerCase();
    return kbEntries.filter((entry) => {
      const pubStatus = getEffectiveKbStatus(entry);
      if (kbCategoryFilter !== 'all' && entry.category !== kbCategoryFilter) return false;
      if (kbStatusFilter !== 'all' && pubStatus !== kbStatusFilter) return false;
      if (!q) return true;
      const hay = [
        entry.title,
        entry.category,
        entry.answer,
        ...(entry.alternativeQuestions || []),
        ...(entry.keywords || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [kbEntries, kbSearch, kbCategoryFilter, kbStatusFilter]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    if (kbCategoryDocs.length > 0) {
      for (const cat of kbCategoryDocs) {
        if (cat.isActive !== false && cat.name?.trim()) {
          set.add(cat.name.trim());
        }
      }
    } else if (categoriesMetaSeeded !== true) {
      for (const name of SUPPORT_KB_CATEGORIES) {
        set.add(name);
      }
    }
    for (const e of kbEntries) {
      if (e.category?.trim()) set.add(e.category.trim());
    }
    if (set.size === 0) {
      for (const name of SUPPORT_KB_CATEGORIES) {
        set.add(name);
      }
    }
    return Array.from(set);
  }, [kbCategoryDocs, categoriesMetaSeeded, kbEntries]);

  const filteredUnanswered = useMemo(() => {
    const q = uqSearch.trim().toLowerCase();
    return unansweredList.filter((u) => {
      const normStatus = normalizeUnansweredStatus(u.status);
      if (uqStatusFilter !== 'all' && normStatus !== uqStatusFilter) return false;
      if (!q) return true;
      const hay = [
        u.questionText,
        u.suggestedCategory,
        u.userName,
        u.draftTitle,
        u.draftAnswer,
        ...(u.alternativePhrasings || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [unansweredList, uqStatusFilter, uqSearch]);

  const kbDuplicateMatches = useMemo(() => {
    if (!isKbEditorOpen || !kbForm.title.trim()) return [];
    return findPotentialDuplicateKbEntries(
      kbForm.title,
      kbForm.alternativeQuestions,
      kbEntries,
      kbForm.id
    );
  }, [isKbEditorOpen, kbForm.id, kbForm.title, kbForm.alternativeQuestions, kbEntries]);

  const uqDuplicateKbMatches = useMemo(() => {
    if (!uqReview) return [];
    return findPotentialDuplicateKbEntries(
      uqReview.title,
      [uqReview.item.questionText, ...uqReview.alternativeQuestions],
      kbEntries
    );
  }, [uqReview, kbEntries]);

  const clearAdminTypingSignal = (ticketId?: string) => {
    const targetId = ticketId || lastAdminTypingTicketIdRef.current;
    if (adminTypingTimerRef.current) {
      clearTimeout(adminTypingTimerRef.current);
      adminTypingTimerRef.current = null;
    }
    const hadSignal = lastAdminTypingWriteMsRef.current > 0;
    lastAdminTypingWriteMsRef.current = 0;
    lastAdminTypingTicketIdRef.current = null;
    if (
      hadSignal &&
      targetId &&
      (typeof navigator === 'undefined' || navigator.onLine !== false)
    ) {
      updateDoc(doc(db, 'support_tickets', targetId), { agentTypingUntilMs: 0 }).catch(() => {});
    }
  };

  const notifyAdminTyping = (nextText: string) => {
    if (!liveTicket?.id || liveTicket.status === 'closed') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const trimmed = nextText.trim();
    if (!trimmed) {
      clearAdminTypingSignal(liveTicket.id);
      return;
    }

    const activeAgentName = liveAssignedValidAgent
      ? liveAssignedValidAgent
      : isValidSupportAgentName(resolvedSelectedAgentName)
      ? resolvedSelectedAgentName
      : 'Support Agent';

    const now = Date.now();
    lastAdminTypingTicketIdRef.current = liveTicket.id;

    if (now - lastAdminTypingWriteMsRef.current >= 1800) {
      lastAdminTypingWriteMsRef.current = now;
      updateDoc(
        doc(db, 'support_tickets', liveTicket.id),
        sanitizeFirestoreData({
          agentTypingName: activeAgentName,
          agentTypingUntilMs: now + 4500,
        })
      ).catch(() => {});
    }

    if (adminTypingTimerRef.current) {
      clearTimeout(adminTypingTimerRef.current);
    }
    const ticketIdForTimer = liveTicket.id;
    adminTypingTimerRef.current = setTimeout(() => {
      adminTypingTimerRef.current = null;
      lastAdminTypingWriteMsRef.current = 0;
      lastAdminTypingTicketIdRef.current = null;
      updateDoc(doc(db, 'support_tickets', ticketIdForTimer), {
        agentTypingUntilMs: 0,
      }).catch(() => {});
    }, 2800);
  };

  const handleSelectTicket = async (ticket: any) => {
    clearAdminTypingSignal();
    setSelectedSupportTicket(ticket);
    if (!seenSupportTicketIds.includes(ticket.id)) {
      const updated = [...seenSupportTicketIds, ticket.id];
      setSeenSupportTicketIds(updated);
      try {
        localStorage.setItem('seen_support_ticket_ids', JSON.stringify(updated));
      } catch {}
    }
    if (ticket.unreadForAdmin && canEditSupport) {
      updateDoc(doc(db, 'support_tickets', ticket.id), { unreadForAdmin: false }).catch(() => {});
    }
  };

  const handleCloseConversation = () => {
    clearAdminTypingSignal(liveTicket?.id);
    setShowSessionControls(false);
    setSelectedSupportTicket(null);
  };

  const handleToggleAiAssistant = async (ticket: any) => {
    if (!ticket?.id || isTogglingVa) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to modify support conversations.');
      return;
    }
    const currentlyEnabled = isConversationAiEnabled(ticket);
    const nextEnabled = !currentlyEnabled;
    setIsTogglingVa(true);
    try {
      // Strictly silent handover/takeover: update ONLY conversation control flags,
      // NEVER write any status or notification message into the chat transcript.
      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          aiAssistantEnabled: nextEnabled,
          virtualAssistantPaused: !nextEnabled,
          aiAssistantUpdatedBy: adminUid || 'CGA Administration',
          aiAssistantUpdatedAt: serverTimestamp(),
          vaTypingUntilMs: 0,
          updated_at: serverTimestamp(),
        })
      );
      toast.success(
        nextEnabled
          ? 'AI ASSISTANT turned ON for this conversation.'
          : 'AI ASSISTANT turned OFF for this conversation (silent handover).'
      );
    } catch (err: any) {
      toast.error('Failed to update AI ASSISTANT state: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsTogglingVa(false);
    }
  };

  const appendAdminSystemMessage = async (ticketId: string, text: string) => {
    const msgId = `sys_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payload = buildSupportMessageDoc({
      ticketId,
      senderType: 'system',
      senderName: 'CGA Support',
      text,
      createdAtSentinel: serverTimestamp(),
    });
    await setDoc(doc(db, 'support_tickets', ticketId, 'messages', msgId), payload);
  };

  const handleApproveAndAssign = async (ticket: any) => {
    if (!ticket?.id || isAssigningAgent) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to assign support agents.');
      return;
    }

    const chosenAgent = resolvedSelectedAgentName;
    if (!isValidSupportAgentName(chosenAgent)) {
      toast.error('Please select or enter a valid support agent name before approving.');
      return;
    }

    const matchedAgent =
      activeManagedAgents.find(
        (a) => a.displayName.toLowerCase() === chosenAgent.toLowerCase()
      ) ||
      managedAgentsList.find(
        (a) => a.displayName.toLowerCase() === chosenAgent.toLowerCase()
      ) ||
      null;

    const resolvedMatchedPhoto = resolveAgentPhotoSrc(matchedAgent);
    const alreadySameAgentAssigned =
      ticket.status === 'assigned' &&
      ticket.handlingMode === 'human' &&
      ticket.assignedAgentName === chosenAgent &&
      (ticket.assignedAgentId || '') === (matchedAgent?.id || '') &&
      (ticket.assignedAgentPhotoUrl || '') === (resolvedMatchedPhoto || '');

    if (alreadySameAgentAssigned) {
      toast.info(`${chosenAgent} is already assigned to this conversation.`);
      return;
    }

    setIsAssigningAgent(true);
    try {
      const nextSeq = Number(ticket.assignmentApprovalSeq || 0) + 1;
      const typingDurationMs = 2000;

      // Update ticket immediately so customer sees assigned agent's identity, photo & ~2s typing indicator.
      // Do NOT write any extra queue/approval announcement into chat messages.
      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          status: 'assigned',
          handlingMode: 'human',
          assignedAgentUid: adminUid || 'support_desk',
          assignedAgentId: matchedAgent?.id ? matchedAgent.id : deleteField(),
          assignedAgentName: chosenAgent,
          assignedAgentPhotoUrl: resolvedMatchedPhoto
            ? resolvedMatchedPhoto
            : deleteField(),
          assignmentApprovalSeq: nextSeq,
          agentTypingName: chosenAgent,
          agentTypingUntilMs: Date.now() + typingDurationMs,
          unreadForAdmin: false,
          unreadForUser: true,
          closeAfterMs: null,
          resolvedAtMs: null,
          updated_at: serverTimestamp(),
        })
      );

      await setDoc(
        doc(db, 'support_queue', ticket.id),
        {
          ticketId: ticket.id,
          ownerUid: ticket.userId || 'unknown',
          status: 'assigned',
          category: ticket.category || 'live_support',
          isGuest: Boolean(ticket.isGuest),
          queueEntryTime: ticket.queueEntryTime || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      void scheduleOrCompleteAgentGreeting({
        ticketId: ticket.id,
        chosenAgent,
        approvalSeq: nextSeq,
        adminUid,
        delayMs: typingDurationMs,
      });

      toast.success(`Assignment approved: ${chosenAgent} is joining this conversation.`);
    } catch (err: any) {
      toast.error('Failed to assign agent: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsAssigningAgent(false);
    }
  };

  const handleUpdateTicketState = async (
    ticket: any,
    nextStatus: 'open' | 'pending' | 'resolved' | 'reopened',
    nextHandlingMode?: 'ai' | 'human',
    systemNote?: string
  ) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to update ticket status.');
      return;
    }
    try {
      const nowMs = Date.now();
      const payload: Record<string, any> = {
        status: nextStatus,
        unreadForAdmin: false,
        updated_at: serverTimestamp(),
      };
      if (nextHandlingMode) payload.handlingMode = nextHandlingMode;
      if (nextStatus === 'resolved') {
        payload.unreadForUser = true;
        payload.resolvedAt = serverTimestamp();
        payload.resolvedAtMs = nowMs;
        payload.closeAfterMs = nowMs + 60 * 60 * 1000;
        payload.agentTypingUntilMs = 0;
      } else if (nextStatus === 'reopened' || nextStatus === 'open') {
        payload.resolvedAtMs = null;
        payload.closeAfterMs = null;
      }

      await updateDoc(doc(db, 'support_tickets', ticket.id), payload);

      if (nextStatus === 'resolved' || nextHandlingMode === 'ai') {
        await setDoc(
          doc(db, 'support_queue', ticket.id),
          {
            ticketId: ticket.id,
            ownerUid: ticket.userId || 'unknown',
            status: 'resolved',
            category: ticket.category || 'live_support',
            isGuest: Boolean(ticket.isGuest),
            queueEntryTime: ticket.queueEntryTime || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      if (systemNote) {
        await appendAdminSystemMessage(ticket.id, systemNote);
      }
      toast.success(
        nextStatus === 'resolved'
          ? 'Conversation marked resolved.'
          : `Updated status to ${nextStatus}`
      );
    } catch (err: any) {
      toast.error('Failed to update status: ' + (err?.message || 'Unknown error'));
    }
  };

  const resolveActiveAdminAgentIdentity = (ticket?: any): string => {
    const ticketAgent = sanitizeDisplayAgentName(ticket?.assignedAgentName);
    if (ticketAgent) return ticketAgent;
    if (isValidSupportAgentName(resolvedSelectedAgentName)) return resolvedSelectedAgentName;
    return 'Support Team';
  };

  const handleInitiateResolution = async (ticket: any) => {
    if (!ticket?.id || ticket.status === 'archived' || ticket.isArchived === true) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to resolve tickets.');
      return;
    }
    const activeAgentName = resolveActiveAdminAgentIdentity(ticket);
    const nowMs = Date.now();
    try {
      const msgId = `res_prompt_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
      const msgPayload = buildSupportMessageDoc({
        ticketId: ticket.id,
        senderType: 'admin',
        senderName: activeAgentName,
        senderUid: adminUid || 'support_desk',
        text: RESOLUTION_CONFIRM_QUESTION,
        metadata: {
          isResolutionPrompt: true,
        },
        createdAtSentinel: serverTimestamp(),
      });

      await setDoc(doc(db, 'support_tickets', ticket.id, 'messages', msgId), msgPayload);

      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          status: 'resolved',
          resolutionPromptPending: true,
          resolvedAt: serverTimestamp(),
          resolvedAtMs: nowMs,
          closeAfterMs: nowMs + 60 * 60 * 1000,
          resolvedByRole: 'admin',
          resolvedByName: activeAgentName,
          lastMessage: RESOLUTION_CONFIRM_QUESTION,
          lastSenderType: 'admin',
          unreadForAdmin: false,
          unreadForUser: true,
          agentTypingUntilMs: 0,
          updated_at: serverTimestamp(),
        })
      );

      await setDoc(
        doc(db, 'support_queue', ticket.id),
        {
          ticketId: ticket.id,
          ownerUid: ticket.userId || 'unknown',
          status: 'resolved',
          category: ticket.category || 'live_support',
          isGuest: Boolean(ticket.isGuest),
          queueEntryTime: ticket.queueEntryTime || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setShowSessionControls(false);
      toast.success('Resolution confirmation sent to customer.');
    } catch (err: any) {
      toast.error('Failed to initiate resolution prompt: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleManualArchiveTicket = async (ticket: any) => {
    if (!ticket?.id) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to archive tickets.');
      return;
    }
    const activeAgentName = resolveActiveAdminAgentIdentity(ticket);
    const nowMs = Date.now();
    try {
      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          status: 'archived',
          isArchived: true,
          resolutionPromptPending: false,
          archivedAt: serverTimestamp(),
          archivedAtMs: nowMs,
          archivedByRole: 'admin',
          archivedByName: activeAgentName,
          resolutionReason: 'manual_admin_archive',
          unreadForAdmin: false,
          unreadForUser: false,
          agentTypingUntilMs: 0,
          updated_at: serverTimestamp(),
        })
      );

      await setDoc(
        doc(db, 'support_queue', ticket.id),
        {
          ticketId: ticket.id,
          ownerUid: ticket.userId || 'unknown',
          status: 'resolved',
          category: ticket.category || 'live_support',
          isGuest: Boolean(ticket.isGuest),
          queueEntryTime: ticket.queueEntryTime || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await appendAdminSystemMessage(
        ticket.id,
        `Conversation moved to Admin Archive by ${activeAgentName}.`
      );
      setShowSessionControls(false);
      toast.success('Conversation moved to Admin Archive.');
    } catch (err: any) {
      toast.error('Failed to archive conversation: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleReopenArchivedConversation = async (ticket: any) => {
    if (!ticket?.id) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to reopen tickets.');
      return;
    }
    const activeAgentName = resolveActiveAdminAgentIdentity(ticket);
    const hasAgent = isValidSupportAgentName(ticket.assignedAgentName);
    try {
      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          status: 'reopened',
          isArchived: false,
          handlingMode: hasAgent ? 'human' : 'ai',
          resolutionPromptPending: false,
          resolvedAtMs: null,
          closeAfterMs: null,
          inactivityWarningSent: false,
          inactivityWarningSentAtMs: null,
          reopenedAt: serverTimestamp(),
          reopenedAtMs: Date.now(),
          reopenedByName: activeAgentName,
          unreadForAdmin: false,
          unreadForUser: true,
          updated_at: serverTimestamp(),
        })
      );

      await appendAdminSystemMessage(
        ticket.id,
        `Conversation reopened from Archive by ${activeAgentName}.`
      );

      setSelectedSupportTicket({ ...ticket, status: 'reopened', isArchived: false });
      setActiveTab('tickets');
      setShowSessionControls(false);
      toast.success('Conversation reopened and restored to active support.');
    } catch (err: any) {
      toast.error('Failed to reopen conversation: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleTogglePaymentVerification = async (ticket: any) => {
    if (!ticket?.id) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to update payment checks.');
      return;
    }
    const nextVal = !Boolean(ticket.awaitingPaymentVerification);
    try {
      await updateDoc(doc(db, 'support_tickets', ticket.id), {
        awaitingPaymentVerification: nextVal,
        updated_at: serverTimestamp(),
      });
      toast.success(
        nextVal
          ? 'Marked as Awaiting Payment Verification (exempt from inactivity archiving).'
          : 'Cleared Awaiting Payment Verification flag.'
      );
    } catch (err: any) {
      toast.error('Failed to update payment verification flag: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleConfirmDeleteTicket = async () => {
    const target = pendingDeleteTicket;
    if (!target?.id || isDeletingTicket) return;
    if (!canDeleteSupport) {
      toast.error('You do not have permission to delete conversations.');
      setPendingDeleteTicket(null);
      return;
    }
    setIsDeletingTicket(true);
    const nowMs = Date.now();
    try {
      await updateDoc(
        doc(db, 'support_tickets', target.id),
        sanitizeFirestoreData({
          status: 'deleted',
          isDeleted: true,
          deletedAt: serverTimestamp(),
          deletedAtMs: nowMs,
          deletedBy: adminUid || 'CGA Administration',
          resolutionPromptPending: false,
          unreadForAdmin: false,
          unreadForUser: false,
          agentTypingUntilMs: 0,
          vaTypingUntilMs: 0,
          updated_at: serverTimestamp(),
        })
      );

      await setDoc(
        doc(db, 'support_queue', target.id),
        {
          ticketId: target.id,
          ownerUid: target.userId || 'unknown',
          status: 'resolved',
          category: target.category || 'live_support',
          isGuest: Boolean(target.isGuest),
          queueEntryTime: target.queueEntryTime || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (liveTicket?.id === target.id) {
        setShowSessionControls(false);
        setSelectedSupportTicket(null);
      }
      setPendingDeleteTicket(null);
      toast.success('Conversation soft-deleted.');
    } catch (err: any) {
      toast.error('Failed to delete conversation: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsDeletingTicket(false);
    }
  };

  const handleSendHoldingReply = async (ticket: any) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to reply to support conversations.');
      return;
    }
    if (
      !ticket?.id ||
      ticket.status === 'archived' ||
      ticket.isArchived === true ||
      ticket.status === 'deleted' ||
      ticket.isDeleted === true ||
      ticket.status === 'closed' ||
      isSendingReply
    ) {
      return;
    }
    const activeAgentName = resolveActiveAdminAgentIdentity(ticket);
    const matchedAgent =
      activeManagedAgents.find(
        (a) => a.displayName.toLowerCase() === activeAgentName.toLowerCase()
      ) ||
      managedAgentsList.find(
        (a) => a.displayName.toLowerCase() === activeAgentName.toLowerCase()
      ) ||
      null;

    adminShouldAutoScrollRef.current = true;
    const resolvedHoldingPhoto = resolveAgentPhotoSrc(
      matchedAgent,
      ticket.assignedAgentPhotoUrl
    );
    const nowMs = Date.now();
    setIsSendingReply(true);
    try {
      const msgId = `hold_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
      const msgPayload = buildSupportMessageDoc({
        ticketId: ticket.id,
        senderType: 'admin',
        senderName: activeAgentName,
        senderUid: adminUid || 'support_desk',
        text: HOLDING_QUICK_REPLY_TEXT,
        metadata: { isHoldingQuickReply: true },
        createdAtSentinel: serverTimestamp(),
      });

      await setDoc(doc(db, 'support_tickets', ticket.id, 'messages', msgId), msgPayload);

      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          status: 'assigned',
          handlingMode: 'human',
          assignedAgentUid: adminUid || 'support_desk',
          assignedAgentId: matchedAgent?.id || ticket.assignedAgentId || undefined,
          assignedAgentName: activeAgentName,
          assignedAgentPhotoUrl: resolvedHoldingPhoto || undefined,
          agentTypingName: activeAgentName,
          agentTypingUntilMs: 0,
          lastMessage: HOLDING_QUICK_REPLY_TEXT,
          lastSenderType: 'admin',
          lastAgentActivityAtMs: nowMs,
          inactivityWarningSent: false,
          inactivityWarningSentAtMs: null,
          inactivityWarningSentForActivityMs: null,
          unreadForAdmin: false,
          unreadForUser: true,
          updated_at: serverTimestamp(),
        })
      );

      await setDoc(
        doc(db, 'support_queue', ticket.id),
        {
          ticketId: ticket.id,
          ownerUid: ticket.userId || 'unknown',
          status: 'assigned',
          category: ticket.category || 'live_support',
          isGuest: Boolean(ticket.isGuest),
          queueEntryTime: ticket.queueEntryTime || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast.success('Holding reply sent.');
    } catch (err: any) {
      toast.error('Failed to send holding message: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSendingReply(false);
    }
  };

  const handleCopyChatId = async (chatId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const clean = String(chatId || '').trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedChatId(clean);
      toast.success(`Copied Chat ID ${clean}`);
      setTimeout(() => {
        setCopiedChatId((curr) => (curr === clean ? null : curr));
      }, 2000);
    } catch {
      toast.error('Unable to copy Chat ID.');
    }
  };

  const handleSaveInactivityConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSupport) {
      toast.error('You do not have permission to update inactivity settings.');
      return;
    }
    if (isSavingInactivityConfig) return;
    const safeReminder = Math.max(1, Math.min(60, Math.round(inactivityTimeoutMinutes || 5)));
    const safeCloseAfter = Math.max(
      1,
      Math.min(120, Math.round(inactivityWarningLeadMinutes || 5))
    );
    setIsSavingInactivityConfig(true);
    try {
      await setDoc(
        doc(db, 'settings', 'support_inactivity_config'),
        {
          sequenceVersion: 3,
          enabled: inactivityAutoEnabled,
          inactivityTimeoutMinutes: safeReminder,
          reminderDelayMinutes: safeReminder,
          closeAfterReminderMinutes: safeCloseAfter,
          warningLeadMinutes: safeCloseAfter,
          updatedByName: 'CGA Administration',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setInactivityTimeoutMinutes(safeReminder);
      setInactivityWarningLeadMinutes(safeCloseAfter);
      toast.success(
        `Inactivity policy updated (${safeReminder}m reminder, ${safeCloseAfter}m closure).`
      );
    } catch (err: any) {
      toast.error('Failed to save inactivity configuration: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingInactivityConfig(false);
    }
  };

  const handleAdminSelectSupportImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAdminImageError(null);
    const validation = validateSupportAttachmentFile(file);
    if (!validation.valid) {
      setAdminImageError(validation.error || 'Unsupported or invalid attachment file.');
      return;
    }
    const previewUrl = validation.kind === 'image' ? URL.createObjectURL(file) : '';
    setAdminPendingImage((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl };
    });
  };

  const handleClearAdminPendingImage = () => {
    setAdminPendingImage((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setAdminImageError(null);
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSupport) {
      toast.error('View-only access: you do not have permission to send replies.');
      return;
    }
    const hasImage = Boolean(adminPendingImage);
    const cleanReply = replyText.trim();
    if (!liveTicket?.id || (!cleanReply && !hasImage) || isSendingReply) return;

    if (
      liveTicket.status === 'closed' ||
      liveTicket.status === 'archived' ||
      liveTicket.isArchived === true ||
      liveTicket.status === 'deleted' ||
      liveTicket.isDeleted === true
    ) {
      toast.error('This conversation is closed/read-only.');
      return;
    }

    const activeAgentName = liveAssignedValidAgent
      ? liveAssignedValidAgent
      : isValidSupportAgentName(resolvedSelectedAgentName)
      ? resolvedSelectedAgentName
      : null;

    if (!activeAgentName) {
      setShowSessionControls(true);
      toast.error('Please select a support agent name in Agent & Session first.');
      return;
    }

    const matchedAgent =
      activeManagedAgents.find(
        (a) => a.displayName.toLowerCase() === activeAgentName.toLowerCase()
      ) ||
      managedAgentsList.find(
        (a) => a.displayName.toLowerCase() === activeAgentName.toLowerCase()
      ) ||
      null;

    const offlineMode = typeof navigator !== 'undefined' && navigator.onLine === false;
    adminShouldAutoScrollRef.current = true;
    clearAdminTypingSignal(liveTicket.id);
    setReplyText('');
    setAdminImageError(null);
    setIsSendingReply(!offlineMode);

    try {
      const msgId = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let uploadedAttachment: any = undefined;
      let attachmentMessageType: 'image' | 'file' = 'image';

      if (adminPendingImage) {
        setAdminImageProgress(5);
        const prepared = await prepareSupportAttachmentFile(adminPendingImage.file);
        attachmentMessageType = prepared.messageType;
        try {
          uploadedAttachment = await uploadSupportAttachmentToStorage({
            ticketId: liveTicket.id,
            messageId: msgId,
            senderId: adminUid || 'support_desk',
            senderRole: 'admin',
            prepared,
            onProgress: (pct) => setAdminImageProgress(pct),
          });
        } finally {
          if (prepared.previewUrl) {
            try {
              URL.revokeObjectURL(prepared.previewUrl);
            } catch {}
          }
        }
        setAdminPendingImage((prev) => {
          if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
          return null;
        });
        setAdminImageProgress(null);
      }

      const displayText =
        cleanReply ||
        (uploadedAttachment
          ? attachmentMessageType === 'image'
            ? `[Image Attachment: ${uploadedAttachment.fileName}]`
            : `[File Attachment: ${uploadedAttachment.fileName}]`
          : '');

      const msgPayload = buildSupportMessageDoc({
        ticketId: liveTicket.id,
        senderType: 'admin',
        senderName: activeAgentName,
        senderUid: adminUid || 'support_desk',
        text: displayText,
        messageType: uploadedAttachment ? attachmentMessageType : 'text',
        attachment: uploadedAttachment,
        createdAtSentinel: serverTimestamp(),
      });

      const msgWrite = setDoc(
        doc(db, 'support_tickets', liveTicket.id, 'messages', msgId),
        msgPayload
      );

      const isBankTicket = Boolean(
        liveTicket.bankTransferRequest || liveTicket.category === 'bank_transfer_request'
      );
      const resolvedAdminPhoto = resolveAgentPhotoSrc(
        matchedAgent,
        liveTicket.assignedAgentPhotoUrl
      );
      const nowMs = Date.now();

      const ticketWrite = updateDoc(
        doc(db, 'support_tickets', liveTicket.id),
        sanitizeFirestoreData({
          status: 'assigned',
          handlingMode: 'human',
          assignedAgentUid: adminUid || 'support_desk',
          assignedAgentId: matchedAgent?.id || liveTicket.assignedAgentId || undefined,
          assignedAgentName: activeAgentName,
          assignedAgentPhotoUrl: resolvedAdminPhoto || undefined,
          agentTypingName: activeAgentName,
          agentTypingUntilMs: 0,
          lastMessage: msgPayload.text,
          lastSenderType: 'admin',
          lastAgentActivityAtMs: nowMs,
          hasAttachments: liveTicket.hasAttachments || Boolean(uploadedAttachment) || undefined,
          bankDetailsProvidedAtMs:
            isBankTicket && cleanReply !== HOLDING_QUICK_REPLY_TEXT
              ? liveTicket.bankDetailsProvidedAtMs || nowMs
              : liveTicket.bankDetailsProvidedAtMs,
          resolutionPromptPending: false,
          inactivityWarningSent: false,
          inactivityWarningSentAtMs: null,
          inactivityWarningSentForActivityMs: null,
          unreadForAdmin: false,
          unreadForUser: true,
          updated_at: serverTimestamp(),
        })
      );

      const queueWrite = setDoc(
        doc(db, 'support_queue', liveTicket.id),
        {
          ticketId: liveTicket.id,
          ownerUid: liveTicket.userId || 'unknown',
          status: 'assigned',
          category: liveTicket.category || 'live_support',
          isGuest: Boolean(liveTicket.isGuest),
          queueEntryTime: liveTicket.queueEntryTime || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (offlineMode) {
        Promise.all([msgWrite, ticketWrite, queueWrite]).catch((err) =>
          console.warn('Offline admin reply queued notice:', err)
        );
        toast.info('Offline: Reply queued locally and will send automatically once reconnected.');
      } else {
        await Promise.all([msgWrite, ticketWrite, queueWrite]);
        toast.success(`Reply delivered as ${activeAgentName}`);
      }
    } catch (err: any) {
      if (cleanReply) setReplyText(cleanReply);
      setAdminImageProgress(null);
      setAdminImageError(err?.message || 'Failed to upload image or send reply.');
      toast.error('Failed to send reply: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSendingReply(false);
    }
  };

  // --- DYNAMIC KNOWLEDGE CATEGORIES HANDLERS ---
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(canCreateSupport || canEditSupport)) {
      toast.error('You do not have permission to create categories.');
      return;
    }
    const cleanName = newCategoryName.trim().slice(0, 120);
    if (!cleanName || isSavingCategory) return;

    if (kbCategoryDocs.some((c) => c.name.trim().toLowerCase() === cleanName.toLowerCase())) {
      toast.error('A category with that name already exists.');
      return;
    }

    setIsSavingCategory(true);
    try {
      const catId = makeKbCategoryId(cleanName);
      const nextOrder =
        kbCategoryDocs.length > 0
          ? Math.max(...kbCategoryDocs.map((c) => c.displayOrder ?? 0)) + 1
          : 0;
      await setDoc(
        doc(db, 'support_kb_categories', catId),
        sanitizeFirestoreData({
          id: catId,
          name: cleanName,
          description: newCategoryDesc.trim().slice(0, 500) || undefined,
          displayOrder: nextOrder,
          isActive: true,
          updatedByName: 'CGA Administration',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await setDoc(
        doc(db, 'settings', 'support_categories_meta'),
        { seeded: true, updatedAt: serverTimestamp() },
        { merge: true }
      );
      setNewCategoryName('');
      setNewCategoryDesc('');
      toast.success(`Category "${cleanName}" created.`);
    } catch (err: any) {
      toast.error('Failed to create category: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleSaveCategoryEdit = async (cat: SupportKbCategoryItem) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to edit categories.');
      return;
    }
    const cleanName = editCategoryName.trim().slice(0, 120);
    if (!cleanName || isSavingCategory) return;

    const duplicate = kbCategoryDocs.some(
      (c) => c.id !== cat.id && c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      toast.error('Another category already uses this name.');
      return;
    }

    setIsSavingCategory(true);
    try {
      const batch = writeBatch(db);
      const cleanDesc = editCategoryDesc.trim().slice(0, 500);
      batch.update(doc(db, 'support_kb_categories', cat.id), {
        name: cleanName,
        description: cleanDesc ? cleanDesc : deleteField(),
        updatedByName: 'CGA Administration',
        updatedAt: serverTimestamp(),
      });

      if (cleanName !== cat.name) {
        const affectedEntries = kbEntries.filter((entry) => entry.category === cat.name);
        affectedEntries.forEach((entry) => {
          batch.update(doc(db, 'support_knowledge_base', entry.id), {
            category: cleanName,
            updatedByName: 'CGA Administration',
            updatedAt: serverTimestamp(),
          });
        });
      }

      await batch.commit();
      setEditingCategoryId(null);
      toast.success(`Category "${cleanName}" updated.`);
    } catch (err: any) {
      toast.error('Failed to update category: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleToggleCategoryActive = async (cat: SupportKbCategoryItem) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to edit categories.');
      return;
    }
    try {
      await updateDoc(doc(db, 'support_kb_categories', cat.id), {
        isActive: !cat.isActive,
        updatedByName: 'CGA Administration',
        updatedAt: serverTimestamp(),
      });
      toast.success(
        cat.isActive
          ? `Category "${cat.name}" deactivated.`
          : `Category "${cat.name}" activated.`
      );
    } catch (err: any) {
      toast.error('Failed to update category status: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!canDeleteSupport) {
      toast.error('You do not have permission to delete categories.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'support_kb_categories', catId));
      setPendingDeleteCatId(null);
      toast.success('Knowledge category deleted.');
    } catch (err: any) {
      toast.error('Failed to delete category: ' + (err?.message || 'Unknown error'));
    }
  };

  // --- SUPPORT AGENT PROFILES & PHOTO UPLOAD HANDLERS ---
  const openCreateAgentModal = () => {
    setAgentForm({ ...EMPTY_AGENT_FORM });
    setAgentPendingPhoto(null);
    setIsProcessingAgentPhoto(false);
    setAgentRemoveExistingPhoto(false);
    setAgentPhotoError(null);
    setIsAgentModalOpen(true);
  };

  const openEditAgentModal = (agent: SupportAgentProfile) => {
    setAgentForm({
      id: agent.id,
      displayName: agent.displayName || '',
      gender: agent.gender || 'female',
      roleTitle: agent.roleTitle || 'Customer Support Specialist',
      photoUrl: agent.photoUrl || '',
      photoDataUrl: agent.photoDataUrl || '',
      photoMimeType: agent.photoMimeType,
      photoWidth: agent.photoWidth,
      photoHeight: agent.photoHeight,
      photoByteSize: agent.photoByteSize,
      storagePath: agent.storagePath || '',
      isActive: agent.isActive !== false,
    });
    setAgentPendingPhoto(null);
    setIsProcessingAgentPhoto(false);
    setAgentRemoveExistingPhoto(false);
    setAgentPhotoError(null);
    setIsAgentModalOpen(true);
  };

  const handleAgentPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAgentPhotoError(null);
    setIsProcessingAgentPhoto(true);
    try {
      const prepared = await prepareAgentProfileDataUrl(file);
      setAgentPendingPhoto(prepared);
      setAgentRemoveExistingPhoto(false);
    } catch (err: any) {
      const message = err?.message || 'Failed to process agent profile photo.';
      setAgentPhotoError(message);
      toast.error(message);
    } finally {
      setIsProcessingAgentPhoto(false);
    }
  };

  const handleSaveAgentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingAgent || isProcessingAgentPhoto) return;
    if ((agentForm.id ? !canEditSupport : !canCreateSupport) && !canEditSupport) {
      toast.error('You do not have permission to save agent profiles.');
      return;
    }

    const cleanName = agentForm.displayName.trim().slice(0, 80);
    if (!isValidSupportAgentName(cleanName)) {
      toast.error('Please enter a valid support agent display name.');
      return;
    }

    const dupName = supportAgents.some(
      (a) =>
        a.id !== agentForm.id &&
        a.displayName.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (dupName) {
      toast.error('Another support agent profile already uses this name.');
      return;
    }

    setAgentPhotoError(null);
    setIsSavingAgent(true);
    try {
      const targetId = agentForm.id || makeSupportAgentId(cleanName);
      const isCreate = !agentForm.id || !supportAgents.some((a) => a.id === agentForm.id);
      const previousAgentName = !isCreate
        ? (supportAgents.find((a) => a.id === targetId)?.displayName || '').trim()
        : '';

      const oldStoragePathToCleanup =
        (agentPendingPhoto || agentRemoveExistingPhoto) && agentForm.storagePath
          ? agentForm.storagePath
          : '';

      let nextPhotoDataUrl = agentRemoveExistingPhoto ? '' : agentForm.photoDataUrl.trim();
      let nextPhotoUrl = agentRemoveExistingPhoto ? '' : agentForm.photoUrl.trim();
      let nextMimeType = agentRemoveExistingPhoto ? undefined : agentForm.photoMimeType;
      let nextWidth = agentRemoveExistingPhoto ? undefined : agentForm.photoWidth;
      let nextHeight = agentRemoveExistingPhoto ? undefined : agentForm.photoHeight;
      let nextByteSize = agentRemoveExistingPhoto ? undefined : agentForm.photoByteSize;
      let nextStoragePath = agentRemoveExistingPhoto || agentPendingPhoto ? '' : agentForm.storagePath.trim();

      if (agentPendingPhoto) {
        nextPhotoDataUrl = agentPendingPhoto.dataUrl;
        nextPhotoUrl = '';
        nextMimeType = agentPendingPhoto.mimeType;
        nextWidth = agentPendingPhoto.width;
        nextHeight = agentPendingPhoto.height;
        nextByteSize = agentPendingPhoto.byteSize;
        nextStoragePath = '';
      }

      if (oldStoragePathToCleanup) {
        try {
          deleteObject(storageRef(storage, oldStoragePathToCleanup)).catch(() => {});
        } catch {}
      }

      const finalEffectivePhotoUrl = nextPhotoDataUrl || nextPhotoUrl || '';
      const cleanRole = agentForm.roleTitle.trim().slice(0, 120);

      if (isCreate) {
        await setDoc(
          doc(db, 'support_agents', targetId),
          sanitizeFirestoreData({
            id: targetId,
            displayName: cleanName,
            gender: agentForm.gender,
            roleTitle: cleanRole || undefined,
            photoUrl: nextPhotoUrl || undefined,
            photoDataUrl: nextPhotoDataUrl || undefined,
            photoMimeType: nextMimeType,
            photoWidth: nextWidth,
            photoHeight: nextHeight,
            photoByteSize: nextByteSize,
            photoUpdatedAt: agentPendingPhoto ? serverTimestamp() : undefined,
            isActive: agentForm.isActive,
            updatedByName: 'CGA Administration',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        await updateDoc(
          doc(db, 'support_agents', targetId),
          sanitizeFirestoreData({
            displayName: cleanName,
            gender: agentForm.gender,
            roleTitle: cleanRole ? cleanRole : deleteField(),
            photoUrl: nextPhotoUrl ? nextPhotoUrl : deleteField(),
            photoDataUrl: nextPhotoDataUrl ? nextPhotoDataUrl : deleteField(),
            photoMimeType: nextMimeType ? nextMimeType : deleteField(),
            photoWidth: typeof nextWidth === 'number' ? nextWidth : deleteField(),
            photoHeight: typeof nextHeight === 'number' ? nextHeight : deleteField(),
            photoByteSize: typeof nextByteSize === 'number' ? nextByteSize : deleteField(),
            photoUpdatedAt: agentPendingPhoto
              ? serverTimestamp()
              : agentRemoveExistingPhoto
              ? deleteField()
              : undefined,
            storagePath: nextStoragePath ? nextStoragePath : deleteField(),
            isActive: agentForm.isActive,
            updatedByName: 'CGA Administration',
            updatedAt: serverTimestamp(),
          })
        );
      }

      await setDoc(
        doc(db, 'settings', 'support_agents_meta'),
        { seeded: true, updatedAt: serverTimestamp() },
        { merge: true }
      );

      // Propagate updated displayName & compressed photo immediately to any active assigned tickets
      const assignedTickets = supportTickets.filter(
        (t) =>
          t.status !== 'closed' &&
          t.handlingMode === 'human' &&
          (t.assignedAgentId === targetId ||
            (!t.assignedAgentId &&
              t.assignedAgentName &&
              (t.assignedAgentName.trim().toLowerCase() === cleanName.toLowerCase() ||
                (previousAgentName &&
                  t.assignedAgentName.trim().toLowerCase() === previousAgentName.toLowerCase()))))
      );
      if (assignedTickets.length > 0) {
        await Promise.all(
          assignedTickets.map((t) =>
            updateDoc(
              doc(db, 'support_tickets', t.id),
              sanitizeFirestoreData({
                assignedAgentId: targetId,
                assignedAgentName: cleanName,
                assignedAgentPhotoUrl: finalEffectivePhotoUrl
                  ? finalEffectivePhotoUrl
                  : deleteField(),
                updated_at: serverTimestamp(),
              })
            ).catch(() => {})
          )
        );
      }

      setIsAgentModalOpen(false);
      setAgentForm(EMPTY_AGENT_FORM);
      setAgentPendingPhoto(null);
      setIsProcessingAgentPhoto(false);
      setAgentRemoveExistingPhoto(false);
      setAgentPhotoError(null);
      toast.success(`Support agent "${cleanName}" saved.`);
    } catch (err: any) {
      const msg = err?.message || 'Unknown error';
      setAgentPhotoError('Save failed: ' + msg);
      toast.error('Failed to save support agent profile: ' + msg);
    } finally {
      setIsSavingAgent(false);
    }
  };

  const handleToggleAgentActive = async (agent: SupportAgentProfile) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to modify agent profiles.');
      return;
    }
    const existsInFirestore = supportAgents.some((a) => a.id === agent.id);
    try {
      if (existsInFirestore) {
        await updateDoc(doc(db, 'support_agents', agent.id), {
          isActive: !agent.isActive,
          updatedByName: 'CGA Administration',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(
          doc(db, 'support_agents', agent.id),
          sanitizeFirestoreData({
            id: agent.id,
            displayName: agent.displayName,
            gender: agent.gender,
            roleTitle: agent.roleTitle,
            isActive: !agent.isActive,
            updatedByName: 'CGA Administration',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
      toast.success(
        agent.isActive
          ? `${agent.displayName} deactivated from assignment list.`
          : `${agent.displayName} activated for assignment.`
      );
    } catch (err: any) {
      toast.error('Failed to update agent status: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleDeleteAgentProfile = async (agent: SupportAgentProfile) => {
    if (!canDeleteSupport) {
      toast.error('You do not have permission to delete agent profiles.');
      return;
    }
    try {
      if (agent.storagePath) {
        deleteObject(storageRef(storage, agent.storagePath)).catch(() => {});
      }
      await deleteDoc(doc(db, 'support_agents', agent.id));
      setPendingDeleteAgentId(null);
      toast.success(`Agent "${agent.displayName}" removed.`);
    } catch (err: any) {
      toast.error('Failed to delete agent profile: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleSyncDefaultAgents = async () => {
    if (!canCreateSupport && !canEditSupport) {
      toast.error('You do not have permission to sync default agents.');
      return;
    }
    if (isSyncingAgents) return;
    setIsSyncingAgents(true);
    try {
      const existingNames = new Set(supportAgents.map((a) => a.displayName.trim().toLowerCase()));
      const missing = DEFAULT_SUPPORT_AGENT_PROFILES.filter(
        (d) => !existingNames.has(d.displayName.toLowerCase()) && !supportAgents.some((a) => a.id === d.id)
      );
      if (missing.length > 0) {
        const batch = writeBatch(db);
        missing.forEach((agent) => {
          batch.set(
            doc(db, 'support_agents', agent.id),
            sanitizeFirestoreData({
              id: agent.id,
              displayName: agent.displayName,
              gender: agent.gender,
              roleTitle: agent.roleTitle,
              isActive: true,
              updatedByName: 'CGA Administration',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        });
        batch.set(
          doc(db, 'settings', 'support_agents_meta'),
          { seeded: true, updatedAt: serverTimestamp() },
          { merge: true }
        );
        await batch.commit();
        toast.success(`Added ${missing.length} default support agent profiles.`);
      } else {
        await setDoc(
          doc(db, 'settings', 'support_agents_meta'),
          { seeded: true, updatedAt: serverTimestamp() },
          { merge: true }
        );
        toast.info('All default support agent profiles are already present.');
      }
    } catch (err: any) {
      toast.error('Failed to sync default agents: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSyncingAgents(false);
    }
  };

  // --- KNOWLEDGE BASE HANDLERS ---
  const openCreateKbModal = (prefill?: Partial<KbFormState>) => {
    setKbForm({
      ...EMPTY_KB_FORM,
      category: availableCategories[0] || SUPPORT_KB_CATEGORIES[0],
      ...prefill,
    });
    setIsKbEditorOpen(true);
  };

  const openEditKbModal = (entry: SupportKnowledgeEntry) => {
    setKbForm({
      id: entry.id,
      title: entry.title || '',
      category: entry.category || availableCategories[0] || SUPPORT_KB_CATEGORIES[0],
      alternativeQuestions: [...(entry.alternativeQuestions || [])],
      altInput: '',
      keywordsText: (entry.keywords || []).join(', '),
      answer: entry.answer || '',
      followUpEntryIds: [...(entry.followUpEntryIds || [])],
      followUpQuestions: [...(entry.followUpQuestions || [])],
      followUpInput: '',
      showPreview: false,
      dynamicContextType: entry.dynamicContextType || 'none',
      triggersLiveSupport: Boolean(entry.triggersLiveSupport),
      publicationStatus: getEffectiveKbStatus(entry),
      sortOrder: typeof entry.sortOrder === 'number' ? entry.sortOrder : 100,
    });
    setIsKbEditorOpen(true);
  };

  const handleAddKbAlternativeQuestion = () => {
    const candidate = kbForm.altInput.trim();
    if (!candidate) return;
    if (kbForm.alternativeQuestions.some((q) => q.toLowerCase() === candidate.toLowerCase())) {
      setKbForm((prev) => ({ ...prev, altInput: '' }));
      return;
    }
    setKbForm((prev) => ({
      ...prev,
      alternativeQuestions: [...prev.alternativeQuestions, candidate].slice(0, 40),
      altInput: '',
    }));
  };

  const handleRemoveKbAlternativeQuestion = (index: number) => {
    setKbForm((prev) => ({
      ...prev,
      alternativeQuestions: prev.alternativeQuestions.filter((_, idx) => idx !== index),
    }));
  };

  const handleToggleKbFollowUpId = (targetId: string) => {
    setKbForm((prev) => {
      const exists = prev.followUpEntryIds.includes(targetId);
      if (exists) {
        return {
          ...prev,
          followUpEntryIds: prev.followUpEntryIds.filter((id) => id !== targetId),
        };
      }
      if (prev.followUpEntryIds.length >= 12) {
        toast.info('Maximum 12 linked follow-up KB entries allowed.');
        return prev;
      }
      return {
        ...prev,
        followUpEntryIds: [...prev.followUpEntryIds, targetId],
      };
    });
  };

  const handleAddKbCustomFollowUp = () => {
    const clean = kbForm.followUpInput.trim();
    if (!clean) return;
    if (kbForm.followUpQuestions.some((q) => q.toLowerCase() === clean.toLowerCase())) {
      setKbForm((prev) => ({ ...prev, followUpInput: '' }));
      return;
    }
    if (kbForm.followUpQuestions.length >= 12) {
      toast.info('Maximum 12 custom follow-up questions allowed.');
      return;
    }
    setKbForm((prev) => ({
      ...prev,
      followUpQuestions: [...prev.followUpQuestions, clean.slice(0, 200)],
      followUpInput: '',
    }));
  };

  const handleRemoveKbCustomFollowUp = (idx: number) => {
    setKbForm((prev) => ({
      ...prev,
      followUpQuestions: prev.followUpQuestions.filter((_, i) => i !== idx),
    }));
  };

  const persistKbForm = async (overrideStatus?: SupportKnowledgePublicationStatus) => {
    if (isSavingKb) return;
    if (kbForm.id ? !canEditSupport : !canCreateSupport) {
      toast.error('You do not have permission to save knowledge base entries.');
      return;
    }

    const cleanTitle = kbForm.title.trim();
    const cleanAnswer = kbForm.answer.trim();
    const cleanCategory = kbForm.category.trim() || 'Frequently asked questions';
    if (!cleanTitle || !cleanAnswer) {
      toast.error('Question and approved answer are required.');
      return;
    }

    const pendingAlt = kbForm.altInput.trim();
    const altQuestions = Array.from(
      new Set(
        [...kbForm.alternativeQuestions, ...(pendingAlt ? [pendingAlt] : [])]
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 40);

    const keywords = Array.from(
      new Set(
        kbForm.keywordsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 50);

    const pendingFollowUp = kbForm.followUpInput.trim();
    const followUpQuestions = Array.from(
      new Set(
        [...kbForm.followUpQuestions, ...(pendingFollowUp ? [pendingFollowUp] : [])]
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 12);

    const followUpEntryIds = Array.from(
      new Set(kbForm.followUpEntryIds.filter((fid) => fid && fid !== kbForm.id))
    ).slice(0, 12);

    const targetStatus: SupportKnowledgePublicationStatus =
      overrideStatus || kbForm.publicationStatus || 'published';
    const nextIsActive = targetStatus === 'published';

    setIsSavingKb(true);
    try {
      const entryId = kbForm.id || makeKbEntryId(cleanTitle);
      const isCreate = !kbForm.id;

      if (isCreate) {
        await setDoc(
          doc(db, 'support_knowledge_base', entryId),
          sanitizeFirestoreData({
            id: entryId,
            title: cleanTitle.slice(0, 300),
            alternativeQuestions: altQuestions,
            answer: cleanAnswer.slice(0, 8000),
            category: cleanCategory.slice(0, 120),
            keywords,
            followUpEntryIds,
            followUpQuestions,
            isActive: nextIsActive,
            publicationStatus: targetStatus,
            triggersLiveSupport: kbForm.triggersLiveSupport,
            dynamicContextType: kbForm.dynamicContextType,
            sortOrder: Number(kbForm.sortOrder) || 100,
            adminManualEdit: true,
            createdByName: 'CGA Administration',
            updatedByName: 'CGA Administration',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        await updateDoc(
          doc(db, 'support_knowledge_base', entryId),
          sanitizeFirestoreData({
            title: cleanTitle.slice(0, 300),
            alternativeQuestions: altQuestions,
            answer: cleanAnswer.slice(0, 8000),
            category: cleanCategory.slice(0, 120),
            keywords,
            followUpEntryIds,
            followUpQuestions,
            isActive: nextIsActive,
            publicationStatus: targetStatus,
            triggersLiveSupport: kbForm.triggersLiveSupport,
            dynamicContextType: kbForm.dynamicContextType,
            sortOrder: Number(kbForm.sortOrder) || 100,
            adminManualEdit: true,
            updatedByName: 'CGA Administration',
            updatedAt: serverTimestamp(),
          })
        );
      }

      await setDoc(
        doc(db, 'settings', 'support_kb_meta'),
        {
          seeded: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setIsKbEditorOpen(false);
      setKbForm(EMPTY_KB_FORM);
      toast.success(
        targetStatus === 'published'
          ? 'Knowledge base answer published to chatbot.'
          : targetStatus === 'draft'
          ? 'Knowledge base answer saved as draft.'
          : `Knowledge base entry saved (${targetStatus}).`
      );
    } catch (err: any) {
      toast.error('Failed to save knowledge base entry: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingKb(false);
    }
  };

  const handleSaveKbEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistKbForm();
  };

  const handleSetKbPublicationStatus = async (
    entry: SupportKnowledgeEntry,
    nextStatus: SupportKnowledgePublicationStatus
  ) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to update knowledge base status.');
      return;
    }
    try {
      await updateDoc(
        doc(db, 'support_knowledge_base', entry.id),
        sanitizeFirestoreData({
          isActive: nextStatus === 'published',
          publicationStatus: nextStatus,
          updatedByName: 'CGA Administration',
          updatedAt: serverTimestamp(),
        })
      );
      await setDoc(
        doc(db, 'settings', 'support_kb_meta'),
        { seeded: true, updatedAt: serverTimestamp() },
        { merge: true }
      );
      toast.success(
        nextStatus === 'published'
          ? `"${entry.title}" published to chatbot.`
          : nextStatus === 'unpublished'
          ? `"${entry.title}" unpublished.`
          : `"${entry.title}" moved to ${nextStatus}.`
      );
    } catch (err: any) {
      toast.error('Failed to update publication status: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleDeleteKbEntry = async (entryId: string) => {
    if (!canDeleteSupport) {
      toast.error('You do not have permission to delete knowledge base entries.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'support_knowledge_base', entryId));
      setPendingDeleteKbId(null);
      toast.success('Knowledge base entry deleted.');
    } catch (err: any) {
      toast.error('Failed to delete entry: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleSyncMissingDefaults = async () => {
    if (!canCreateSupport && !canEditSupport) {
      toast.error('You do not have permission to sync default KB entries.');
      return;
    }
    if (isSyncingDefaults) return;
    setIsSyncingDefaults(true);
    try {
      const existingIds = new Set(kbEntries.map((e) => e.id));
      const missing = DEFAULT_SUPPORT_KB_ENTRIES.filter((d) => !existingIds.has(d.id));

      for (const entry of missing) {
        await setDoc(
          doc(db, 'support_knowledge_base', entry.id),
          sanitizeFirestoreData({
            id: entry.id,
            title: entry.title,
            alternativeQuestions: entry.alternativeQuestions,
            answer: entry.answer,
            category: entry.category,
            keywords: entry.keywords,
            followUpEntryIds: entry.followUpEntryIds || [],
            followUpQuestions: entry.followUpQuestions || [],
            isActive: true,
            publicationStatus: 'published',
            triggersLiveSupport: Boolean(entry.triggersLiveSupport),
            dynamicContextType: entry.dynamicContextType || 'none',
            sortOrder: entry.sortOrder,
            createdByName: 'CGA Administration',
            updatedByName: 'CGA Administration',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      await setDoc(
        doc(db, 'settings', 'support_kb_meta'),
        {
          seeded: true,
          updatedAt: serverTimestamp(),
          entryCount: existingIds.size + missing.length,
        },
        { merge: true }
      );

      toast.success(
        missing.length > 0
          ? `Added ${missing.length} default knowledge base entries.`
          : 'All default CGA knowledge base entries are already present.'
      );
    } catch (err: any) {
      toast.error('Sync failed: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSyncingDefaults(false);
    }
  };

  // --- UNANSWERED QUESTIONS WORKFLOW HANDLERS ---
  const openUnansweredReview = (item: SupportUnansweredQuestion) => {
    const initialTitle = item.draftTitle || item.questionText;
    const initialAltSet = new Set<string>([
      ...(item.draftAlternativeQuestions || []),
      ...(item.alternativePhrasings || []),
    ]);
    if (
      item.draftTitle &&
      normalizeQueryText(item.draftTitle) !== normalizeQueryText(item.questionText)
    ) {
      initialAltSet.add(item.questionText);
    }
    const initialAlt = Array.from(initialAltSet).filter(
      (q) => q.trim() && normalizeQueryText(q) !== normalizeQueryText(initialTitle)
    );
    const defaultKeywords =
      item.draftKeywords && item.draftKeywords.length > 0
        ? item.draftKeywords.join(', ')
        : item.normalizedQuestion
            .split(' ')
            .filter(Boolean)
            .slice(0, 6)
            .join(', ');

    const candidateDup = findPotentialDuplicateKbEntries(
      initialTitle,
      [item.questionText, ...initialAlt],
      kbEntries
    )[0];

    setUqReview({
      item,
      title: initialTitle,
      category:
        item.draftCategory ||
        item.suggestedCategory ||
        inferSupportCategory(item.questionText) ||
        availableCategories[0] ||
        SUPPORT_KB_CATEGORIES[0],
      alternativeQuestions: initialAlt,
      altInput: '',
      keywordsText: defaultKeywords,
      answer: item.draftAnswer || '',
      followUpEntryIds: candidateDup?.followUpEntryIds ? [...candidateDup.followUpEntryIds] : [],
      followUpQuestions: candidateDup?.followUpQuestions ? [...candidateDup.followUpQuestions] : [],
      followUpInput: '',
      showPreview: false,
      dynamicContextType: 'none',
      triggersLiveSupport: false,
      publishTargetMode: candidateDup ? 'update_existing' : 'create_new',
      targetExistingEntryId: candidateDup?.id || item.linkedEntryId || '',
    });
  };

  const handleAddUqAlternative = () => {
    if (!uqReview) return;
    const clean = uqReview.altInput.trim();
    if (!clean) return;
    if (
      uqReview.alternativeQuestions.some((q) => q.toLowerCase() === clean.toLowerCase()) ||
      uqReview.title.toLowerCase() === clean.toLowerCase()
    ) {
      setUqReview((prev) => (prev ? { ...prev, altInput: '' } : null));
      return;
    }
    setUqReview((prev) =>
      prev
        ? {
            ...prev,
            alternativeQuestions: [...prev.alternativeQuestions, clean].slice(0, 40),
            altInput: '',
          }
        : null
    );
  };

  const handleRemoveUqAlternative = (idx: number) => {
    setUqReview((prev) =>
      prev
        ? {
            ...prev,
            alternativeQuestions: prev.alternativeQuestions.filter((_, i) => i !== idx),
          }
        : null
    );
  };

  const handleToggleUqFollowUpId = (targetId: string) => {
    setUqReview((prev) => {
      if (!prev) return null;
      const exists = prev.followUpEntryIds.includes(targetId);
      if (exists) {
        return {
          ...prev,
          followUpEntryIds: prev.followUpEntryIds.filter((id) => id !== targetId),
        };
      }
      if (prev.followUpEntryIds.length >= 12) {
        toast.info('Maximum 12 linked follow-up KB entries allowed.');
        return prev;
      }
      return {
        ...prev,
        followUpEntryIds: [...prev.followUpEntryIds, targetId],
      };
    });
  };

  const handleAddUqCustomFollowUp = () => {
    if (!uqReview) return;
    const clean = uqReview.followUpInput.trim();
    if (!clean) return;
    if (uqReview.followUpQuestions.some((q) => q.toLowerCase() === clean.toLowerCase())) {
      setUqReview((prev) => (prev ? { ...prev, followUpInput: '' } : null));
      return;
    }
    if (uqReview.followUpQuestions.length >= 12) {
      toast.info('Maximum 12 custom follow-up questions allowed.');
      return;
    }
    setUqReview((prev) =>
      prev
        ? {
            ...prev,
            followUpQuestions: [...prev.followUpQuestions, clean.slice(0, 200)],
            followUpInput: '',
          }
        : null
    );
  };

  const handleRemoveUqCustomFollowUp = (idx: number) => {
    setUqReview((prev) =>
      prev
        ? {
            ...prev,
            followUpQuestions: prev.followUpQuestions.filter((_, i) => i !== idx),
          }
        : null
    );
  };

  const handleSaveUqDraftOrStatus = async (
    nextStatus: 'under_review' | 'answer_drafted' | 'archived'
  ) => {
    if (!uqReview || isSavingUqReview) return;
    if (!canEditSupport) {
      toast.error('You do not have permission to update unanswered questions.');
      return;
    }
    setIsSavingUqReview(true);
    try {
      const pendingAlt = uqReview.altInput.trim();
      const altList = Array.from(
        new Set([
          ...uqReview.alternativeQuestions,
          ...(pendingAlt ? [pendingAlt] : []),
        ])
      )
        .filter(Boolean)
        .slice(0, 40);

      const kwList = uqReview.keywordsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 50);

      await updateDoc(
        doc(db, 'support_unanswered_questions', uqReview.item.id),
        sanitizeFirestoreData({
          status: nextStatus,
          suggestedCategory: uqReview.category.slice(0, 120),
          draftTitle: uqReview.title.trim().slice(0, 300) || undefined,
          draftAnswer: uqReview.answer.trim().slice(0, 8000) || undefined,
          draftCategory: uqReview.category.trim().slice(0, 120) || undefined,
          draftAlternativeQuestions: altList,
          draftKeywords: kwList,
          resolvedByName: 'CGA Administration',
          updatedAt: serverTimestamp(),
        })
      );

      toast.success(
        nextStatus === 'answer_drafted'
          ? 'Answer draft saved.'
          : nextStatus === 'under_review'
          ? 'Marked as Under review.'
          : 'Unanswered question archived.'
      );
      setUqReview(null);
    } catch (err: any) {
      toast.error('Failed to update unanswered question: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingUqReview(false);
    }
  };

  const handlePublishUqAnswer = async () => {
    if (!uqReview || isSavingUqReview) return;
    if (!canEditSupport && !canCreateSupport) {
      toast.error('You do not have permission to publish answers to the Knowledge Base.');
      return;
    }
    const cleanTitle = uqReview.title.trim();
    const cleanAnswer = uqReview.answer.trim();
    const cleanCategory = uqReview.category.trim() || 'Frequently asked questions';

    if (!cleanTitle || !cleanAnswer) {
      toast.error('Please enter both a question title and an approved answer before publishing.');
      return;
    }

    setIsSavingUqReview(true);
    try {
      const pendingAlt = uqReview.altInput.trim();
      const allIncomingAlts = Array.from(
        new Set(
          [
            uqReview.item.questionText,
            ...(uqReview.item.alternativePhrasings || []),
            ...uqReview.alternativeQuestions,
            ...(pendingAlt ? [pendingAlt] : []),
          ]
            .map((s) => String(s || '').trim())
            .filter(
              (s) => s && normalizeQueryText(s) !== normalizeQueryText(cleanTitle)
            )
        )
      ).slice(0, 40);

      const keywords = Array.from(
        new Set(
          uqReview.keywordsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).slice(0, 50);

      const pendingFollowUp = uqReview.followUpInput.trim();
      const customFollowUps = Array.from(
        new Set(
          [...uqReview.followUpQuestions, ...(pendingFollowUp ? [pendingFollowUp] : [])]
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).slice(0, 12);

      let finalEntryId = '';
      const existingTarget =
        uqReview.publishTargetMode === 'update_existing'
          ? kbEntries.find((e) => e.id === uqReview.targetExistingEntryId)
          : undefined;

      if (existingTarget) {
        finalEntryId = existingTarget.id;
        const mergedAlts = Array.from(
          new Set(
            [
              ...(existingTarget.alternativeQuestions || []),
              ...(normalizeQueryText(cleanTitle) !== normalizeQueryText(existingTarget.title)
                ? [cleanTitle]
                : []),
              ...allIncomingAlts,
            ].filter(
              (s) => s && normalizeQueryText(s) !== normalizeQueryText(existingTarget.title)
            )
          )
        ).slice(0, 40);

        const mergedKeywords = Array.from(
          new Set([...(existingTarget.keywords || []), ...keywords])
        ).slice(0, 50);

        const mergedFollowUpIds = Array.from(
          new Set([
            ...(existingTarget.followUpEntryIds || []),
            ...uqReview.followUpEntryIds.filter((fid) => fid !== existingTarget.id),
          ])
        ).slice(0, 12);

        const mergedFollowUpQuestions = Array.from(
          new Set([...(existingTarget.followUpQuestions || []), ...customFollowUps])
        ).slice(0, 12);

        await updateDoc(
          doc(db, 'support_knowledge_base', existingTarget.id),
          sanitizeFirestoreData({
            alternativeQuestions: mergedAlts,
            answer: cleanAnswer.slice(0, 8000),
            category: cleanCategory.slice(0, 120),
            keywords: mergedKeywords,
            followUpEntryIds: mergedFollowUpIds,
            followUpQuestions: mergedFollowUpQuestions,
            isActive: true,
            publicationStatus: 'published',
            updatedByName: 'CGA Administration',
            updatedAt: serverTimestamp(),
          })
        );
      } else {
        finalEntryId = makeKbEntryId(cleanTitle);
        await setDoc(
          doc(db, 'support_knowledge_base', finalEntryId),
          sanitizeFirestoreData({
            id: finalEntryId,
            title: cleanTitle.slice(0, 300),
            alternativeQuestions: allIncomingAlts,
            answer: cleanAnswer.slice(0, 8000),
            category: cleanCategory.slice(0, 120),
            keywords,
            followUpEntryIds: uqReview.followUpEntryIds.slice(0, 12),
            followUpQuestions: customFollowUps,
            isActive: true,
            publicationStatus: 'published',
            triggersLiveSupport: uqReview.triggersLiveSupport,
            dynamicContextType: uqReview.dynamicContextType,
            sortOrder: 100,
            createdByName: 'CGA Administration',
            updatedByName: 'CGA Administration',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      await setDoc(
        doc(db, 'settings', 'support_kb_meta'),
        { seeded: true, updatedAt: serverTimestamp() },
        { merge: true }
      );

      await updateDoc(
        doc(db, 'support_unanswered_questions', uqReview.item.id),
        sanitizeFirestoreData({
          status: 'published',
          draftTitle: cleanTitle.slice(0, 300),
          draftAnswer: cleanAnswer.slice(0, 8000),
          draftCategory: cleanCategory.slice(0, 120),
          draftAlternativeQuestions: allIncomingAlts,
          draftKeywords: keywords,
          linkedEntryId: finalEntryId,
          resolvedByName: 'CGA Administration',
          updatedAt: serverTimestamp(),
        })
      );

      toast.success(
        existingTarget
          ? `Merged into existing entry "${existingTarget.title}" and published to chatbot.`
          : 'Answer published to Chatbot Knowledge Base.'
      );
      setUqReview(null);
    } catch (err: any) {
      toast.error('Failed to publish answer: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSavingUqReview(false);
    }
  };

  const handleQuickUqStatus = async (
    id: string,
    status: 'under_review' | 'archived' | 'new'
  ) => {
    if (!canEditSupport) {
      toast.error('You do not have permission to update unanswered questions.');
      return;
    }
    try {
      await updateDoc(
        doc(db, 'support_unanswered_questions', id),
        sanitizeFirestoreData({
          status,
          resolvedByName: 'CGA Administration',
          updatedAt: serverTimestamp(),
        })
      );
      toast.success(`Question marked as ${formatUnansweredStatusLabel(status)}.`);
    } catch (err: any) {
      toast.error('Failed to update unanswered question: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleDeleteUnanswered = async (id: string) => {
    if (!canDeleteSupport) {
      toast.error('You do not have permission to delete unanswered questions.');
      return;
    }
    try {
      await deleteDoc(doc(db, 'support_unanswered_questions', id));
      setPendingDeleteUqId(null);
      toast.success('Unanswered question removed.');
    } catch (err: any) {
      toast.error('Failed to delete unanswered question: ' + (err?.message || 'Unknown error'));
    }
  };

  // --- WELCOME QUESTIONS MANAGER HANDLERS ---
  const handleAddWelcomeQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateSupport && !canEditSupport) {
      toast.error('You do not have permission to add welcome questions.');
      return;
    }
    const clean = newWelcomeText.trim();
    if (!clean) {
      toast.error('Please enter a welcome question prompt.');
      return;
    }
    const newId = makeWelcomeQuestionId(clean);
    setWelcomeDrafts((prev) => [
      ...prev,
      {
        id: newId,
        questionText: clean.slice(0, 300),
        isActive: newWelcomeActive,
        displayOrder: prev.length,
        category: newWelcomeCategory.trim(),
        linkedEntryId: newWelcomeLinkedEntryId.trim(),
        isExistingInFirestore: false,
      },
    ]);
    setWelcomeDirty(true);
    setNewWelcomeText('');
    setNewWelcomeCategory('');
    setNewWelcomeLinkedEntryId('');
    setNewWelcomeActive(true);
  };

  const handleUpdateWelcomeDraft = (
    id: string,
    patch: Partial<WelcomeDraftItem>
  ) => {
    if (!canEditSupport) return;
    setWelcomeDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
    setWelcomeDirty(true);
  };

  const handleMoveWelcomeItem = (index: number, direction: -1 | 1) => {
    if (!canEditSupport) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= welcomeDrafts.length) return;
    setWelcomeDrafts((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy.map((item, i) => ({ ...item, displayOrder: i }));
    });
    setWelcomeDirty(true);
  };

  const handleDeleteWelcomeDraft = (id: string) => {
    if (!canDeleteSupport) {
      toast.error('You do not have permission to delete welcome questions.');
      return;
    }
    setWelcomeDrafts((prev) =>
      prev
        .filter((item) => item.id !== id)
        .map((item, idx) => ({ ...item, displayOrder: idx }))
    );
    setWelcomeDirty(true);
    if (editingWelcomeId === id) setEditingWelcomeId(null);
  };

  const handlePublishWelcomeQuestions = async () => {
    if (isPublishingWelcome) return;
    if (!canEditSupport && !canCreateSupport) {
      toast.error('You do not have permission to publish welcome questions.');
      return;
    }
    for (const item of welcomeDrafts) {
      if (!item.questionText.trim()) {
        toast.error('All welcome questions must have non-empty text.');
        return;
      }
    }

    setIsPublishingWelcome(true);
    try {
      const batch = writeBatch(db);
      const draftIds = new Set(welcomeDrafts.map((d) => d.id));

      for (const existingDoc of welcomeDocs) {
        if (!draftIds.has(existingDoc.id)) {
          batch.delete(doc(db, 'support_welcome_questions', existingDoc.id));
        }
      }

      const firestoreExistingIds = new Set(welcomeDocs.map((d) => d.id));
      welcomeDrafts.forEach((item, index) => {
        const ref = doc(db, 'support_welcome_questions', item.id);
        const cleanText = item.questionText.trim().slice(0, 300);
        const cleanCat = item.category.trim().slice(0, 120);
        const cleanLinked = item.linkedEntryId.trim().slice(0, 128);

        if (firestoreExistingIds.has(item.id)) {
          batch.update(ref, {
            questionText: cleanText,
            isActive: item.isActive,
            displayOrder: index,
            category: cleanCat || deleteField(),
            linkedEntryId: cleanLinked || deleteField(),
            updatedByName: 'CGA Administration',
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(
            ref,
            sanitizeFirestoreData({
              id: item.id,
              questionText: cleanText,
              isActive: item.isActive,
              displayOrder: index,
              category: cleanCat || undefined,
              linkedEntryId: cleanLinked || undefined,
              updatedByName: 'CGA Administration',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      });

      batch.set(
        doc(db, 'settings', 'support_welcome_meta'),
        {
          seeded: true,
          updatedAt: serverTimestamp(),
          activeCount: welcomeDrafts.filter((d) => d.isActive).length,
        },
        { merge: true }
      );

      await batch.commit();
      setWelcomeDirty(false);
      setEditingWelcomeId(null);
      toast.success('Chatbot welcome questions published to customers.');
    } catch (err: any) {
      toast.error('Failed to publish welcome questions: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsPublishingWelcome(false);
    }
  };

  const isSelectedAlreadyApprovedForCurrentChoice =
    Boolean(liveTicket) &&
    liveTicket.status === 'assigned' &&
    liveTicket.handlingMode === 'human' &&
    isValidSupportAgentName(resolvedSelectedAgentName) &&
    liveTicket.assignedAgentName === resolvedSelectedAgentName;

  const isInDedicatedConversation =
    (activeTab === 'live_support' || activeTab === 'tickets' || activeTab === 'archive') &&
    Boolean(liveTicket);
  const isDeletedLiveTicket = Boolean(
    liveTicket && (liveTicket.status === 'deleted' || liveTicket.isDeleted === true)
  );
  const isReadOnlyArchived = Boolean(
    liveTicket &&
      (liveTicket.status === 'archived' ||
        liveTicket.isArchived === true ||
        isDeletedLiveTicket)
  );
  const liveCustomerDisplayName = liveTicket
    ? liveTicket.name ||
      liveTicket.guestName ||
      matchedUserProfile?.name ||
      liveTicket.username ||
      'CGA Customer'
    : 'CGA Customer';
  const liveCustomerAvatarUrl = liveTicket
    ? getCustomerAvatarUrl(liveTicket, matchedUserProfile)
    : '';
  const liveRowStatus = liveTicket ? getTicketRowStatus(liveTicket, isLight) : null;
  const isAiAssistantEnabled = isConversationAiEnabled(liveTicket);
  const isCustomerTypingLive =
    Boolean(liveTicket) &&
    Number(liveTicket.customerTypingUntilMs || 0) > adminTypingClockNow;
  const isVaTypingLive =
    Boolean(liveTicket) &&
    isAiAssistantEnabled &&
    Number(liveTicket.vaTypingUntilMs || 0) > adminTypingClockNow;

  return (
    <div className="space-y-6">
      {!isInDedicatedConversation && (
        <>
          {/* Header Summary Banner */}
          <div
            className={cn(
              'p-6 lg:p-8 rounded-[32px] flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 relative overflow-hidden backdrop-blur-xl border transition-colors',
              isLight
                ? 'bg-white border-slate-200 shadow-sm'
                : 'bg-white/5 border-white/10'
            )}
          >
            <div className="space-y-1.5 relative z-10">
              <h3 className="text-sm font-black uppercase tracking-[0.2em] text-[#009e42] flex items-center gap-2">
                <Headset size={18} /> Customer Support & Knowledge Control
              </h3>
              <p className={cn('text-[11px] font-medium', isLight ? 'text-slate-600' : 'text-aura-muted')}>
                Manage live support queues, payment requests, archived transcripts, unanswered questions, KB entries, and support agent profiles.
              </p>
            </div>

            <div className="flex flex-wrap gap-3 relative z-10">
              <div
                className={cn(
                  'px-4 py-2 rounded-2xl border',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                )}
              >
                <span className={cn('text-[9px] font-black uppercase tracking-widest block', isLight ? 'text-slate-500' : 'text-white/50')}>
                  Queued Live
                </span>
                <span className={cn('text-lg font-black font-mono', isLight ? 'text-amber-600' : 'text-amber-400')}>
                  {counts.queued}
                </span>
              </div>
              <div
                className={cn(
                  'px-4 py-2 rounded-2xl border',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                )}
              >
                <span className={cn('text-[9px] font-black uppercase tracking-widest block', isLight ? 'text-slate-500' : 'text-white/50')}>
                  Awaiting Admin
                </span>
                <span className={cn('text-lg font-black font-mono', isLight ? 'text-rose-600' : 'text-rose-400')}>
                  {counts.awaitingAdmin}
                </span>
              </div>
              <div
                className={cn(
                  'px-4 py-2 rounded-2xl border',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                )}
              >
                <span className={cn('text-[9px] font-black uppercase tracking-widest block', isLight ? 'text-slate-500' : 'text-white/50')}>
                  Archived
                </span>
                <span className={cn('text-lg font-black font-mono', isLight ? 'text-slate-700' : 'text-slate-300')}>
                  {counts.archived}
                </span>
              </div>
              <div
                className={cn(
                  'px-4 py-2 rounded-2xl border',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                )}
              >
                <span className={cn('text-[9px] font-black uppercase tracking-widest block', isLight ? 'text-slate-500' : 'text-white/50')}>
                  Unanswered
                </span>
                <span className={cn('text-lg font-black font-mono', isLight ? 'text-blue-600' : 'text-blue-400')}>
                  {counts.unansweredOpen}
                </span>
              </div>
              <div
                className={cn(
                  'px-4 py-2 rounded-2xl border',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/5 border-white/10'
                )}
              >
                <span className={cn('text-[9px] font-black uppercase tracking-widest block', isLight ? 'text-slate-500' : 'text-white/50')}>
                  KB Published
                </span>
                <span className={cn('text-lg font-black font-mono', isLight ? 'text-[#009e42]' : 'text-emerald-400')}>
                  {counts.kbPublished}/{counts.kbTotal}
                </span>
              </div>
            </div>
          </div>

          {/* Horizontal 7-Tab Sub-Navigation Scoped to Customer Support */}
          <nav
            aria-label="Customer Support Sections"
            data-testid="support-subnav-tabs"
            className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none -mx-1 px-1"
          >
            <button
              type="button"
              data-testid="tab-live-support"
              onClick={() => {
                setSelectedSupportTicket(null);
                setActiveTab('live_support');
              }}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'live_support'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <Headset size={15} />
              <span>Live Support</span>
              {counts.liveSupport > 0 && (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-mono',
                    activeTab === 'live_support'
                      ? 'bg-black/25 text-[#ffffff]'
                      : isLight
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-black/25'
                  )}
                >
                  {counts.liveSupport}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="tab-ticket"
              onClick={() => {
                setSelectedSupportTicket(null);
                setActiveTab('tickets');
              }}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'tickets'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <MessageSquare size={15} />
              <span>Ticket</span>
              {counts.all > 0 && (
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-mono',
                    activeTab === 'tickets'
                      ? 'bg-black/25 text-[#ffffff]'
                      : isLight
                      ? 'bg-slate-100 text-slate-700'
                      : 'bg-black/25'
                  )}
                >
                  {counts.all}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="tab-archived-conversations"
              onClick={() => {
                setSelectedSupportTicket(null);
                setActiveTab('archive');
              }}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'archive'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <Archive size={15} />
              <span>Archived Conversations</span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-mono',
                  activeTab === 'archive'
                    ? 'bg-black/25 text-[#ffffff]'
                    : isLight
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-black/25'
                )}
              >
                {counts.archived}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('unanswered')}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'unanswered'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <HelpCircle size={15} />
              <span>Unanswered Questions</span>
              {counts.unansweredOpen > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-black font-mono">
                  {counts.unansweredOpen}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('knowledge_base')}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'knowledge_base'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <BookOpen size={15} />
              <span>Chatbot Knowledge Base</span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-mono',
                  activeTab === 'knowledge_base'
                    ? 'bg-black/25 text-[#ffffff]'
                    : isLight
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-black/25'
                )}
              >
                {counts.kbTotal}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('welcome_questions')}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'welcome_questions'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <Sparkles size={15} />
              <span>Chatbot Welcome Questions</span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-mono',
                  activeTab === 'welcome_questions'
                    ? 'bg-black/25 text-[#ffffff]'
                    : isLight
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-black/25'
                )}
              >
                {counts.welcomeActive}
              </span>
            </button>

            <button
              type="button"
              data-testid="tab-support-agents"
              onClick={() => setActiveTab('agents')}
              className={cn(
                'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border whitespace-nowrap shrink-0',
                activeTab === 'agents'
                  ? 'bg-[#009e42] text-[#ffffff] border-[#009e42] shadow-sm'
                  : isLight
                  ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
              )}
            >
              <Users size={15} />
              <span>Support Agents</span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-mono',
                  activeTab === 'agents'
                    ? 'bg-black/25 text-[#ffffff]'
                    : isLight
                    ? 'bg-slate-100 text-slate-700'
                    : 'bg-black/25'
                )}
              >
                {counts.agentsActive}
              </span>
            </button>
          </nav>
        </>
      )}

      {/* ================= TAB 1: LIVE SUPPORT & TICKET ================= */}
      {(activeTab === 'live_support' || activeTab === 'tickets') && !liveTicket && (
        <div className="space-y-4">
          {/* Filters & Search Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'bank_transfer', label: `Investment Req (${counts.bank})` },
                  { id: 'queued', label: `Queue (${counts.queued})` },
                  { id: 'awaiting_admin', label: `Awaiting Admin (${counts.awaitingAdmin})` },
                  { id: 'awaiting_customer', label: `Awaiting Customer (${counts.awaitingCustomer})` },
                  { id: 'has_images', label: `With Images (${counts.hasImages})` },
                  { id: 'open', label: 'Open' },
                  { id: 'assigned', label: 'Assigned' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'resolved', label: 'Resolved' },
                ] as { id: SupportFilterType; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border',
                    filter === item.id
                      ? 'bg-[#009e42] text-[#ffffff] border-[#009e42]'
                      : isLight
                      ? 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                      : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              {activeTickets.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const allIds = activeTickets.map((t) => t.id);
                    setSeenSupportTicketIds(allIds);
                    try {
                      localStorage.setItem('seen_support_ticket_ids', JSON.stringify(allIds));
                    } catch {}
                    toast.success('All active support conversations marked as read');
                  }}
                  className="text-[10px] font-black uppercase tracking-wider text-[#009e42] hover:underline cursor-pointer shrink-0"
                >
                  Mark all read
                </button>
              )}

              <div className="relative min-w-[210px] flex-1 md:w-64">
                <Search
                  size={14}
                  className={cn('absolute left-3.5 top-1/2 -translate-y-1/2', isLight ? 'text-slate-400' : 'text-white/40')}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search customer, Chat ID (CGA-...), status..."
                  className={cn(
                    'w-full pl-9 pr-4 py-2 rounded-xl border text-xs outline-none focus:border-[#009e42]',
                    isLight
                      ? 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
                      : 'bg-white/5 border-white/10 text-white placeholder:text-white/35'
                  )}
                />
              </div>
            </div>
          </div>

          {/* Minimalist Horizontal Conversation List */}
          {displayedTickets.length === 0 ? (
            <div
              className={cn(
                'p-14 text-center border border-dashed rounded-[24px]',
                isLight ? 'border-slate-300 bg-slate-50/70' : 'border-white/15 bg-white/[0.01]'
              )}
            >
              <MessageSquare className={cn('mx-auto mb-3', isLight ? 'text-slate-300' : 'text-white/15')} size={36} />
              <p className={cn('text-sm font-semibold', isLight ? 'text-slate-500' : 'text-white/50')}>
                {searchQuery.trim() ? 'Conversation not found' : 'No matching active support conversations'}
              </p>
            </div>
          ) : (
            <div
              data-testid="admin-conversation-list"
              className={cn(
                'w-full rounded-2xl border divide-y overflow-hidden',
                isLight
                  ? 'border-slate-200 bg-white divide-slate-200 shadow-sm'
                  : 'border-white/10 bg-white/[0.02] divide-white/10'
              )}
            >
              {displayedTickets.map((ticket) => {
                const displayName =
                  ticket.name ||
                  ticket.guestName ||
                  ticket.username ||
                  'CGA Customer';
                const rowChatId = formatSupportChatId(ticket);
                const rowStatus = getTicketRowStatus(ticket, isLight);
                const isBankReq = Boolean(
                  ticket.bankTransferRequest || ticket.category === 'bank_transfer_request'
                );
                const hasImg = Boolean(ticket.hasAttachments || ticket.screenshot);
                const awaitingPayment = ticket.awaitingPaymentVerification === true;
                const awaitingAdmin = ticket.lastSenderType === 'user';
                const isUnread =
                  Boolean(ticket.unreadForAdmin) ||
                  (!seenSupportTicketIds.includes(ticket.id) &&
                    (ticket.status === 'open' || ticket.status === 'queued'));

                return (
                  <div
                    key={ticket.id}
                    role="button"
                    tabIndex={0}
                    data-testid={`conversation-row-${ticket.id}`}
                    onClick={() => handleSelectTicket(ticket)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectTicket(ticket);
                      }
                    }}
                    className={cn(
                      'w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer text-left',
                      isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.05]'
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      {isUnread && (
                        <span
                          aria-label="Unread conversation"
                          className="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                        />
                      )}
                      <span className={cn('text-sm font-semibold truncate', isLight ? 'text-slate-900' : 'text-white')}>
                        {displayName}
                      </span>
                      <span
                        data-testid={`conversation-row-chatid-${ticket.id}`}
                        className={cn(
                          'inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0',
                          isLight
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-white/[0.06] text-emerald-300 border-white/10'
                        )}
                      >
                        {rowChatId}
                        <button
                          type="button"
                          onClick={(e) => handleCopyChatId(rowChatId, e)}
                          title={`Copy Chat ID ${rowChatId}`}
                          aria-label={`Copy Chat ID ${rowChatId}`}
                          className="hover:text-[#009e42] cursor-pointer"
                        >
                          {copiedChatId === rowChatId ? <Check size={10} /> : <Copy size={10} />}
                        </button>
                      </span>
                      <span
                        data-testid={`conversation-row-status-${ticket.id}`}
                        className={cn(
                          'text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border shrink-0',
                          rowStatus.toneClass
                        )}
                      >
                        {rowStatus.label}
                      </span>
                      {isBankReq && (
                        <span
                          className={cn(
                            'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                            isLight
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          )}
                        >
                          INVESTMENT ACCOUNT REQUEST
                        </span>
                      )}
                      {awaitingPayment && (
                        <span
                          className={cn(
                            'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                            isLight
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          )}
                        >
                          Awaiting Payment Check
                        </span>
                      )}
                      {hasImg && (
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                            isLight
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                          )}
                        >
                          <ImageIcon size={10} /> IMAGE
                        </span>
                      )}
                      {awaitingAdmin && !awaitingPayment && (
                        <span
                          className={cn(
                            'text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                            isLight
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          )}
                        >
                          Awaiting Admin
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="text-xs font-bold text-[#009e42]">
                        Open
                      </span>
                      {canDeleteSupport && (
                        <button
                          type="button"
                          data-testid={`admin-delete-ticket-btn-${ticket.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDeleteTicket(ticket);
                          }}
                          title="Delete chat"
                          aria-label="Delete chat"
                          className={cn(
                            'p-1.5 rounded-lg border transition-colors cursor-pointer',
                            isLight
                              ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-600'
                              : 'bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/25 text-rose-300'
                          )}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 1B: ADMIN-ONLY ARCHIVED CONVERSATIONS ================= */}
      {activeTab === 'archive' && !liveTicket && (
        <div className="space-y-4" data-testid="admin-archived-conversations-panel">
          {/* Configurable Inactivity Auto-Archive Settings Bar */}
          {canEditSupport && (
            <form
              onSubmit={handleSaveInactivityConfig}
              className={cn(
                'p-4 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4',
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/[0.04] border-white/10'
              )}
            >
              <div className="space-y-0.5">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#009e42] flex items-center gap-1.5">
                  <Clock size={14} /> Customer Inactivity Auto-Closure Policy
                </h4>
                <p className={cn('text-[11px]', isLight ? 'text-slate-600' : 'text-white/65')}>
                  Sends one check-in reminder after an agent or virtual assistant replies without customer response (default 5 min), then closes the conversation 5 minutes after the reminder if still unanswered.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <label
                  className={cn(
                    'flex items-center gap-1.5 text-[11px] border px-3 py-1.5 rounded-xl cursor-pointer',
                    isLight ? 'text-slate-700 bg-slate-50 border-slate-200' : 'text-white/85 bg-black/40 border-white/15'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={inactivityAutoEnabled}
                    onChange={(e) => setInactivityAutoEnabled(e.target.checked)}
                    className="accent-[#009e42]"
                  />
                  <span>Enabled</span>
                </label>

                <label
                  className={cn(
                    'flex items-center gap-1.5 text-[11px] border px-3 py-1.5 rounded-xl',
                    isLight ? 'text-slate-700 bg-slate-50 border-slate-200' : 'text-white/75 bg-black/40 border-white/15'
                  )}
                >
                  <span>Reminder (min):</span>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={inactivityTimeoutMinutes}
                    onChange={(e) => setInactivityTimeoutMinutes(Number(e.target.value) || 5)}
                    className={cn(
                      'w-14 bg-transparent font-mono font-bold outline-none text-right',
                      isLight ? 'text-slate-900' : 'text-white'
                    )}
                  />
                </label>

                <label
                  className={cn(
                    'flex items-center gap-1.5 text-[11px] border px-3 py-1.5 rounded-xl',
                    isLight ? 'text-slate-700 bg-slate-50 border-slate-200' : 'text-white/75 bg-black/40 border-white/15'
                  )}
                >
                  <span>Close After Reminder (min):</span>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={inactivityWarningLeadMinutes}
                    onChange={(e) => setInactivityWarningLeadMinutes(Number(e.target.value) || 5)}
                    className={cn(
                      'w-12 bg-transparent font-mono font-bold outline-none text-right',
                      isLight ? 'text-slate-900' : 'text-white'
                    )}
                  />
                </label>

                <button
                  type="submit"
                  disabled={isSavingInactivityConfig}
                  className="px-3.5 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-50 text-[#ffffff] text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Save size={12} />
                  <span>{isSavingInactivityConfig ? 'Saving...' : 'Save Policy'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Archive Search & Filters */}
          <div
            className={cn(
              'p-4 rounded-2xl border flex flex-wrap items-center gap-2.5',
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/[0.03] border-white/10'
            )}
          >
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={14}
                className={cn('absolute left-3.5 top-1/2 -translate-y-1/2', isLight ? 'text-slate-400' : 'text-white/40')}
              />
              <input
                type="text"
                value={archiveSearch}
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="Search customer, Chat ID (CGA-...), email, message..."
                className={cn(
                  'w-full pl-9 pr-4 py-2 rounded-xl border text-xs outline-none focus:border-[#009e42]',
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                    : 'bg-black/40 border-white/15 text-white placeholder:text-white/35'
                )}
              />
            </div>

            <select
              aria-label="Archive Date Filter"
              value={archiveDateFilter}
              onChange={(e) => setArchiveDateFilter(e.target.value as any)}
              className={cn(
                'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
              )}
            >
              <option value="all">All Dates</option>
              <option value="today">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>

            <select
              aria-label="Archive Conversation Type Filter"
              value={archiveTypeFilter}
              onChange={(e) => setArchiveTypeFilter(e.target.value as any)}
              className={cn(
                'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
              )}
            >
              <option value="all">All Types</option>
              <option value="bank_transfer">Investment Requests</option>
              <option value="live_support">Live Support Chats</option>
              <option value="general">General / Auto Support</option>
            </select>

            <select
              aria-label="Archive Agent Filter"
              value={archiveAgentFilter}
              onChange={(e) => setArchiveAgentFilter(e.target.value)}
              className={cn(
                'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
              )}
            >
              <option value="all">All Agents</option>
              {archiveAgentOptions.map((ag) => (
                <option key={ag} value={ag}>
                  {ag}
                </option>
              ))}
            </select>

            <select
              aria-label="Archive Resolution Reason Filter"
              value={archiveReasonFilter}
              onChange={(e) => setArchiveReasonFilter(e.target.value)}
              className={cn(
                'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
              )}
            >
              <option value="all">All Reasons</option>
              <option value="customer_confirmed_resolved">Customer Confirmed</option>
              <option value="inactivity_timeout">Inactivity Timeout</option>
              <option value="post_resolution_timeout">Post-Resolution Timeout</option>
              <option value="manual_admin_archive">Manual Admin Archive</option>
            </select>

            <label
              className={cn(
                'flex items-center gap-1.5 text-xs border px-3 py-2 rounded-xl cursor-pointer',
                isLight ? 'text-slate-700 bg-slate-50 border-slate-200' : 'text-white/80 bg-black/40 border-white/15'
              )}
            >
              <input
                type="checkbox"
                checked={archiveHasImagesOnly}
                onChange={(e) => setArchiveHasImagesOnly(e.target.checked)}
                className="accent-[#009e42]"
              />
              <span>With Images</span>
            </label>
          </div>

          {filteredArchivedTickets.length === 0 ? (
            <div
              className={cn(
                'p-14 text-center border border-dashed rounded-[24px]',
                isLight ? 'border-slate-300 bg-slate-50/70' : 'border-white/15 bg-white/[0.01]'
              )}
            >
              <Archive className={cn('mx-auto mb-3', isLight ? 'text-slate-300' : 'text-white/15')} size={36} />
              <p className={cn('text-sm font-semibold', isLight ? 'text-slate-500' : 'text-white/50')}>
                {archiveSearch.trim() ? 'Conversation not found' : 'No archived conversations match your filter'}
              </p>
            </div>
          ) : (
            <div
              className={cn(
                'w-full rounded-2xl border divide-y overflow-hidden',
                isLight
                  ? 'border-slate-200 bg-white divide-slate-200 shadow-sm'
                  : 'border-white/10 bg-white/[0.02] divide-white/10'
              )}
            >
              {filteredArchivedTickets.map((ticket) => {
                const displayName =
                  ticket.name || ticket.guestName || ticket.username || 'CGA Customer';
                const rowChatId = formatSupportChatId(ticket);
                const isBankReq = Boolean(
                  ticket.bankTransferRequest || ticket.category === 'bank_transfer_request'
                );
                const hasImg = Boolean(ticket.hasAttachments || ticket.screenshot);
                const agent = sanitizeDisplayAgentName(ticket.assignedAgentName);

                return (
                  <div
                    key={ticket.id}
                    data-testid={`archive-row-${ticket.id}`}
                    className={cn(
                      'px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors',
                      isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.04]'
                    )}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn('text-sm font-semibold truncate', isLight ? 'text-slate-900' : 'text-white')}>
                          {displayName}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border',
                            isLight
                              ? 'bg-slate-100 text-slate-700 border-slate-200'
                              : 'bg-white/[0.06] text-emerald-300 border-white/10'
                          )}
                        >
                          {rowChatId}
                          <button
                            type="button"
                            onClick={(e) => handleCopyChatId(rowChatId, e)}
                            title={`Copy Chat ID ${rowChatId}`}
                            aria-label={`Copy Chat ID ${rowChatId}`}
                            className="hover:text-[#009e42] cursor-pointer"
                          >
                            {copiedChatId === rowChatId ? <Check size={10} /> : <Copy size={10} />}
                          </button>
                        </span>
                        <span
                          className={cn(
                            'text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border',
                            isLight
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-slate-500/20 text-slate-300 border-slate-500/35'
                          )}
                        >
                          Archived
                        </span>
                        {isBankReq && (
                          <span
                            className={cn(
                              'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border',
                              isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            )}
                          >
                            INVESTMENT ACCOUNT REQUEST
                          </span>
                        )}
                        {hasImg && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border',
                              isLight
                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            )}
                          >
                            <ImageIcon size={10} /> IMAGE
                          </span>
                        )}
                      </div>
                      <p className={cn('text-[11px] truncate', isLight ? 'text-slate-500' : 'text-white/55')}>
                        {formatTicketArchiveReason(ticket.resolutionReason)} • Archived{' '}
                        {formatDateLabel(ticket.archivedAt || ticket.archivedAtMs || ticket.updated_at)}
                        {ticket.archivedByName ? ` by ${ticket.archivedByName}` : ''}
                        {agent ? ` • Agent: ${agent}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSelectTicket(ticket)}
                        className={cn(
                          'px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border',
                          isLight
                            ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                            : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                        )}
                      >
                        <Eye size={13} />
                        <span>View Read-Only</span>
                      </button>
                      {canEditSupport && (
                        <button
                          type="button"
                          onClick={() => handleReopenArchivedConversation(ticket)}
                          className="px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw size={13} />
                          <span>Reopen</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= DEDICATED FULL-SCREEN CONVERSATION VIEW ================= */}
      {isInDedicatedConversation && liveTicket && (
        <section
          ref={detailPanelRef}
          aria-label="Live Support Conversation"
          data-testid="admin-dedicated-conversation-view"
          style={
            !isDesktopViewport
              ? {
                  top: `${adminViewportBox.offsetTop}px`,
                  height: adminViewportBox.height ? `${adminViewportBox.height}px` : '100dvh',
                }
              : undefined
          }
          className={cn(
            'fixed inset-x-0 z-[120] w-full flex flex-col overflow-hidden transition-colors lg:static lg:inset-auto lg:z-auto lg:h-[calc(100dvh-10.5rem)] lg:min-h-[520px] lg:rounded-[28px] lg:border',
            isLight
              ? 'bg-white lg:border-slate-200 lg:shadow-xl'
              : 'bg-[#0b0e14] lg:border-white/10 lg:shadow-2xl'
          )}
        >
          {/* SECTION 1: HEADER */}
          <header
            className={cn(
              'relative px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top,0px))] lg:pt-3.5 pb-3.5 border-b flex items-center justify-between gap-2.5 sm:gap-3 shrink-0 transition-colors',
              isLight
                ? 'bg-gradient-to-r from-white via-[#f3fbf6] to-slate-50 text-slate-900 border-slate-200'
                : 'bg-gradient-to-r from-[#07160d] via-[#0c2617] to-[#07160d] text-white border-emerald-500/20'
            )}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={handleCloseConversation}
                data-testid="admin-conversation-back-btn"
                className={cn(
                  'w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 border',
                  isLight
                    ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                    : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                )}
                title="Back to Conversations"
                aria-label="Back to Conversations"
              >
                <ArrowLeft size={18} />
              </button>

              {/* Customer Profile Avatar */}
              <div
                className={cn(
                  'w-10 h-10 rounded-full overflow-hidden flex items-center justify-center shrink-0 border',
                  isLight
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-[#009e42]/20 border-emerald-400/35'
                )}
              >
                {!avatarLoadFailed && liveCustomerAvatarUrl ? (
                  <img
                    src={liveCustomerAvatarUrl}
                    alt={liveCustomerDisplayName}
                    data-testid="admin-conversation-customer-avatar"
                    onError={() => setAvatarLoadFailed(true)}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span
                    data-testid="admin-conversation-customer-initials"
                    className={cn('text-xs font-black', isLight ? 'text-[#008a39]' : 'text-emerald-300')}
                  >
                    {getCustomerInitials(liveCustomerDisplayName)}
                  </span>
                )}
              </div>

              {/* Customer Identity & Live Status */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2
                    data-testid="admin-conversation-customer-name"
                    className={cn('text-sm font-bold truncate', isLight ? 'text-slate-900' : 'text-white')}
                  >
                    {liveCustomerDisplayName}
                  </h2>
                  {(() => {
                    const liveChatId = formatSupportChatId(liveTicket);
                    return (
                      <span
                        data-testid="admin-conversation-chatid"
                        className={cn(
                          'inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0',
                          isLight
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-white/10 text-emerald-300 border-white/15'
                        )}
                      >
                        {liveChatId}
                        <button
                          type="button"
                          onClick={(e) => handleCopyChatId(liveChatId, e)}
                          title={`Copy Chat ID ${liveChatId}`}
                          aria-label={`Copy Chat ID ${liveChatId}`}
                          className="hover:text-[#009e42] cursor-pointer"
                        >
                          {copiedChatId === liveChatId ? <Check size={10} /> : <Copy size={10} />}
                        </button>
                      </span>
                    );
                  })()}
                  {liveRowStatus && (
                    <span
                      className={cn(
                        'hidden sm:inline-flex text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                        liveRowStatus.toneClass
                      )}
                    >
                      {liveRowStatus.label}
                    </span>
                  )}
                  {(liveTicket.bankTransferRequest || liveTicket.category === 'bank_transfer_request') && (
                    <span
                      className={cn(
                        'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                        isLight
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                      )}
                    >
                      INVESTMENT ACCOUNT REQUEST
                    </span>
                  )}
                  {liveTicket.awaitingPaymentVerification === true && (
                    <span
                      className={cn(
                        'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                        isLight
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      )}
                    >
                      Awaiting Payment Check
                    </span>
                  )}
                </div>
                <p className={cn('text-[11px] font-semibold truncate', isLight ? 'text-[#008a39]' : 'text-emerald-300')}>
                  {!isOnline
                    ? 'Offline • Messages queued locally'
                    : isReadOnlyArchived
                    ? `Archived (${formatTicketArchiveReason(liveTicket.resolutionReason)}) • Read-Only`
                    : liveAssignedValidAgent
                    ? `Assigned to ${liveAssignedValidAgent}`
                    : liveTicket.paymentContext
                    ? `Investment Funding • $${Number(liveTicket.paymentContext.amountUsd || 0).toLocaleString()}`
                    : liveTicket.isGuest
                    ? 'Guest Support Conversation'
                    : 'Customer Support Conversation'}
                </p>
              </div>
            </div>

            {/* Header Controls: Resolve + Virtual Assistant Toggle + Agent/Session Popover */}
            <div className="flex items-center gap-2 shrink-0">
              {isReadOnlyArchived ? (
                canEditSupport ? (
                  <button
                    type="button"
                    onClick={() => handleReopenArchivedConversation(liveTicket)}
                    data-testid="admin-reopen-archived-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] transition-colors cursor-pointer"
                  >
                    <RotateCcw size={14} />
                    <span>Reopen Conversation</span>
                  </button>
                ) : null
              ) : (
                <>
                  {canEditSupport && (
                    <button
                      type="button"
                      onClick={() => handleInitiateResolution(liveTicket)}
                      disabled={liveTicket.status === 'closed'}
                      data-testid="admin-header-resolve-btn"
                      title="Send resolution confirmation prompt to customer"
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-[#009e42] bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] transition-colors cursor-pointer disabled:opacity-45"
                    >
                      <CheckCircle size={14} />
                      <span>Resolve</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAiAssistantEnabled}
                    onClick={() => handleToggleAiAssistant(liveTicket)}
                    disabled={!canEditSupport || isTogglingVa || liveTicket.status === 'closed'}
                    data-testid="admin-va-toggle-btn"
                    title={
                      !canEditSupport
                        ? 'View-only mode'
                        : isAiAssistantEnabled
                        ? 'AI Assistant is ON — click to silently turn OFF automated AI replies for this conversation'
                        : 'AI Assistant is OFF — click to silently turn ON automated AI replies for this conversation'
                    }
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-[10px] sm:text-xs font-bold border transition-colors cursor-pointer disabled:opacity-45 shrink-0',
                      isAiAssistantEnabled
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-[#009e42]/25 border-emerald-400/40 text-emerald-200 hover:bg-[#009e42]/40'
                        : isLight
                        ? 'bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100'
                        : 'bg-rose-500/15 border-rose-400/40 text-rose-200 hover:bg-rose-500/25'
                    )}
                  >
                    <Bot size={14} className="shrink-0" />
                    <span className="tracking-wider uppercase font-black">AI ASSISTANT</span>
                    <span
                      data-testid="admin-ai-assistant-state"
                      className={cn(
                        'px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-black uppercase tracking-wider leading-none',
                        isAiAssistantEnabled
                          ? 'bg-[#009e42] text-[#ffffff]'
                          : isLight
                          ? 'bg-rose-600 text-[#ffffff]'
                          : 'bg-rose-500 text-[#ffffff]'
                      )}
                    >
                      {isAiAssistantEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </>
              )}

              <div ref={sessionPopoverRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowSessionControls((prev) => !prev)}
                  data-testid="admin-session-controls-btn"
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
                    showSessionControls
                      ? isLight
                        ? 'bg-[#009e42] text-[#ffffff] border-[#009e42]'
                        : 'bg-white text-slate-900 border-white'
                      : isLight
                      ? 'bg-white hover:bg-slate-100 text-slate-800 border-slate-200'
                      : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
                  )}
                >
                  <SlidersHorizontal size={14} />
                  <span className="hidden md:inline">
                    {liveAssignedValidAgent ? liveAssignedValidAgent : 'Assign Agent'}
                  </span>
                  <ChevronDown size={13} />
                </button>

                {showSessionControls && (
                  <div
                    data-testid="admin-session-controls-popover"
                    className={cn(
                      'absolute right-0 mt-2 w-[320px] sm:w-[360px] rounded-2xl border p-4 shadow-2xl z-50 space-y-4 text-left',
                      isLight
                        ? 'border-slate-200 bg-white text-slate-900'
                        : 'border-white/15 bg-[#0f141d] text-white'
                    )}
                  >
                    {/* Customer & Bank Transfer Summary */}
                    <div className={cn('space-y-1 text-xs border-b pb-3', isLight ? 'border-slate-200' : 'border-white/10')}>
                      <p className={cn('text-[10px] font-black uppercase tracking-widest flex items-center justify-between gap-2', isLight ? 'text-slate-500' : 'text-white/45')}>
                        <span>Customer Info • {formatSupportChatId(liveTicket)}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyChatId(formatSupportChatId(liveTicket))}
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[#009e42] hover:underline cursor-pointer normal-case tracking-normal"
                        >
                          {copiedChatId === formatSupportChatId(liveTicket) ? (
                            <>
                              <Check size={10} /> Copied
                            </>
                          ) : (
                            <>
                              <Copy size={10} /> Copy ID
                            </>
                          )}
                        </button>
                      </p>
                      <p className={cn('break-all font-medium', isLight ? 'text-slate-800' : 'text-white/85')}>
                        {liveTicket.email || liveTicket.guestEmail || matchedUserProfile?.email || 'No email'}
                      </p>
                      <p className={cn(isLight ? 'text-slate-600' : 'text-white/60')}>
                        @{liveTicket.username || matchedUserProfile?.username || 'user'} •{' '}
                        {liveTicket.country || matchedUserProfile?.country || 'Global'}
                      </p>
                      {liveTicket.paymentContext && (
                        <div
                          className={cn(
                            'mt-2 p-2.5 rounded-xl border space-y-0.5',
                            isLight
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-[#009e42]/15 border-[#009e42]/30 text-emerald-200'
                          )}
                        >
                          <p className="font-bold flex items-center gap-1.5">
                            <Building2 size={12} />{' '}
                            {liveTicket.paymentContext.flowType === 'fund'
                              ? 'Account Funding Request'
                              : 'Investment Account Request'}{' '}
                            • ${Number(liveTicket.paymentContext.amountUsd || 0).toLocaleString()}
                          </p>
                          <p className={cn('text-[11px]', isLight ? 'text-slate-700' : 'text-white/80')}>
                            {liveTicket.paymentContext.flowType === 'invest'
                              ? `${resolveInvestmentPlanByAmount(
                                  liveTicket.paymentContext.amountUsd,
                                  liveTicket.paymentContext.planName
                                )} Plan`
                              : liveTicket.paymentContext.planName || 'Account Funding'}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Agent Assignment */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5', isLight ? 'text-slate-700' : 'text-white/75')}>
                          <UserCheck size={13} className="text-[#009e42]" /> Support Agent
                        </span>
                        {liveAssignedValidAgent && (
                          <span className={cn('text-[10px] font-bold flex items-center gap-1.5', isLight ? 'text-blue-600' : 'text-blue-300')}>
                            {resolveAgentPhotoSrc(matchedAssignedAgentProfile, liveTicket.assignedAgentPhotoUrl) && (
                              <img
                                src={resolveAgentPhotoSrc(matchedAssignedAgentProfile, liveTicket.assignedAgentPhotoUrl)}
                                alt={liveAssignedValidAgent}
                                className={cn('w-4 h-4 rounded-full object-cover border', isLight ? 'border-slate-300' : 'border-white/25')}
                                referrerPolicy="no-referrer"
                              />
                            )}
                            <span>Active: {liveAssignedValidAgent}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        {selectedAgentProfilePreview && (
                          <div
                            className={cn(
                              'w-9 h-9 rounded-full overflow-hidden border flex items-center justify-center shrink-0',
                              isLight ? 'border-slate-200 bg-slate-100' : 'border-white/20 bg-white/10'
                            )}
                          >
                            {resolveAgentPhotoSrc(selectedAgentProfilePreview) ? (
                              <img
                                src={resolveAgentPhotoSrc(selectedAgentProfilePreview)}
                                alt={selectedAgentProfilePreview.displayName}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span className={cn('text-[11px] font-black', isLight ? 'text-slate-700' : 'text-white/80')}>
                                {getCustomerInitials(selectedAgentProfilePreview.displayName)}
                              </span>
                            )}
                          </div>
                        )}

                        <select
                          aria-label="Select Support Agent Name"
                          value={selectedAgentOption}
                          onChange={(e) => setSelectedAgentOption(e.target.value)}
                          disabled={liveTicket.status === 'closed' || isReadOnlyArchived || isAssigningAgent}
                          className={cn(
                            'flex-1 border rounded-xl px-3 py-2 text-[16px] lg:text-xs font-semibold outline-none focus:border-[#009e42]',
                            isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-white/5 border-white/15 text-white'
                          )}
                        >
                          <option value="">Select support agent...</option>
                          {activeManagedAgents.some((a) => a.gender === 'female') && (
                            <optgroup label="Female Agents">
                              {activeManagedAgents
                                .filter((a) => a.gender === 'female')
                                .map((agent) => (
                                  <option key={agent.id} value={agent.displayName}>
                                    {agent.displayName}
                                    {resolveAgentPhotoSrc(agent) ? ' • Photo Set' : ''}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                          {activeManagedAgents.some((a) => a.gender === 'male') && (
                            <optgroup label="Male Agents">
                              {activeManagedAgents
                                .filter((a) => a.gender === 'male')
                                .map((agent) => (
                                  <option key={agent.id} value={agent.displayName}>
                                    {agent.displayName}
                                    {resolveAgentPhotoSrc(agent) ? ' • Photo Set' : ''}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                          {activeManagedAgents.some((a) => a.gender !== 'female' && a.gender !== 'male') && (
                            <optgroup label="Support Specialists">
                              {activeManagedAgents
                                .filter((a) => a.gender !== 'female' && a.gender !== 'male')
                                .map((agent) => (
                                  <option key={agent.id} value={agent.displayName}>
                                    {agent.displayName}
                                    {resolveAgentPhotoSrc(agent) ? ' • Photo Set' : ''}
                                  </option>
                                ))}
                            </optgroup>
                          )}
                          <option value={CUSTOM_AGENT_SENTINEL}>Custom Agent Name...</option>
                        </select>
                      </div>

                      {selectedAgentOption === CUSTOM_AGENT_SENTINEL && (
                        <input
                          type="text"
                          value={customAgentName}
                          onChange={(e) => setCustomAgentName(e.target.value)}
                          disabled={liveTicket.status === 'closed' || isReadOnlyArchived || isAssigningAgent}
                          placeholder="Enter support agent display name..."
                          className={cn(
                            'w-full border rounded-xl px-3 py-2 text-[16px] lg:text-xs outline-none focus:border-[#009e42]',
                            isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                              : 'bg-white/5 border-white/15 text-white placeholder:text-white/35'
                          )}
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => handleApproveAndAssign(liveTicket)}
                        disabled={
                          !canEditSupport ||
                          liveTicket.status === 'closed' ||
                          isReadOnlyArchived ||
                          !isValidSupportAgentName(resolvedSelectedAgentName) ||
                          isAssigningAgent ||
                          isSelectedAlreadyApprovedForCurrentChoice
                        }
                        className="w-full px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-[#ffffff] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <ShieldCheck size={14} />
                        <span>
                          {isAssigningAgent
                            ? 'Approving...'
                            : isSelectedAlreadyApprovedForCurrentChoice
                            ? `Assigned (${resolvedSelectedAgentName})`
                            : 'Approve & Assign Agent'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleCloseConversation();
                          setActiveTab('agents');
                        }}
                        className={cn(
                          'w-full px-3 py-1.5 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors',
                          isLight
                            ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                            : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
                        )}
                      >
                        <Users size={12} />
                        <span>Manage Agent Profiles & Photos</span>
                      </button>
                    </div>

                    {/* Ticket State Controls */}
                    <div className={cn('pt-2 border-t grid grid-cols-2 gap-2', isLight ? 'border-slate-200' : 'border-white/10')}>
                      {canEditSupport && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateTicketState(
                                liveTicket,
                                'pending',
                                undefined,
                                'Ticket marked as Pending review.'
                              )
                            }
                            disabled={liveTicket.status === 'closed' || isReadOnlyArchived}
                            className={cn(
                              'px-3 py-2 rounded-xl disabled:opacity-40 border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer',
                              isLight
                                ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                                : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/30 text-amber-300'
                            )}
                          >
                            <Clock size={13} /> Pending
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInitiateResolution(liveTicket)}
                            disabled={liveTicket.status === 'closed' || isReadOnlyArchived}
                            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-[#ffffff] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle size={13} /> Resolve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              isReadOnlyArchived
                                ? handleReopenArchivedConversation(liveTicket)
                                : handleUpdateTicketState(
                                    liveTicket,
                                    'reopened',
                                    undefined,
                                    'Ticket reopened by CGA Support.'
                                  )
                            }
                            className={cn(
                              'px-3 py-2 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer border',
                              isLight
                                ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                                : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                            )}
                          >
                            <RotateCcw size={13} /> Reopen
                          </button>
                          {!isReadOnlyArchived ? (
                            <button
                              type="button"
                              onClick={() => handleManualArchiveTicket(liveTicket)}
                              className={cn(
                                'px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer',
                                isLight
                                  ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-700'
                                  : 'bg-slate-600/40 hover:bg-slate-600/60 border-slate-500/35 text-slate-200'
                              )}
                            >
                              <Archive size={13} /> Archive Now
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateTicketState(
                                  liveTicket,
                                  'open',
                                  'ai',
                                  'Conversation returned to automated CGA Support assistant.'
                                )
                              }
                              disabled={true}
                              className={cn(
                                'px-3 py-2 rounded-xl disabled:opacity-40 text-[11px] font-bold flex items-center justify-center gap-1.5',
                                isLight ? 'bg-slate-100 text-[#009e42]' : 'bg-white/10 text-aura-lime'
                              )}
                            >
                              <Bot size={13} /> Auto Support
                            </button>
                          )}
                        </>
                      )}
                      {!isDeletedLiveTicket && canDeleteSupport && (
                        <button
                          type="button"
                          data-testid="admin-popover-delete-chat-btn"
                          onClick={() => {
                            setShowSessionControls(false);
                            setPendingDeleteTicket(liveTicket);
                          }}
                          className={cn(
                            'col-span-2 px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer',
                            isLight
                              ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                              : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/30 text-rose-300'
                          )}
                        >
                          <Trash2 size={13} /> Delete Chat
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* SECTION 2: CONVERSATION MESSAGES */}
          <div
            ref={transcriptBoxRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              adminShouldAutoScrollRef.current =
                el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            }}
            data-testid="admin-conversation-messages"
            className={cn(
              'flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 space-y-3.5 transition-colors',
              isLight ? 'bg-slate-50/85' : 'bg-[#070a0f]'
            )}
          >
            {isReadOnlyArchived && (
              <div
                className={cn(
                  'p-3.5 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2',
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : 'bg-slate-800/60 border-slate-600/40 text-slate-200'
                )}
              >
                <div className="flex items-start gap-2.5">
                  <Lock size={15} className={cn('shrink-0 mt-0.5', isLight ? 'text-slate-600' : 'text-slate-300')} />
                  <div>
                    <p className={cn('font-bold', isLight ? 'text-slate-900' : 'text-white')}>
                      Read-Only Archived Conversation
                    </p>
                    <p className={cn('text-[11px]', isLight ? 'text-slate-600' : 'text-slate-300/80')}>
                      {formatTicketArchiveReason(liveTicket.resolutionReason)} • Archived{' '}
                      {formatDateLabel(liveTicket.archivedAt || liveTicket.archivedAtMs || liveTicket.updated_at)}
                      {liveTicket.archivedByName ? ` by ${liveTicket.archivedByName}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleReopenArchivedConversation(liveTicket)}
                  className="px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <RotateCcw size={12} /> Reopen
                </button>
              </div>
            )}

            {!isOnline && (
              <div
                className={cn(
                  'px-3.5 py-2 rounded-xl border text-xs flex items-center gap-2',
                  isLight
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-amber-500/15 border-amber-500/30 text-amber-200'
                )}
              >
                <WifiOff size={14} className="shrink-0" />
                <span>Offline mode: outbound agent messages are queued and will sync automatically when online.</span>
              </div>
            )}

            {transcript.length === 0 ? (
              <div className="space-y-3">
                <div
                  className={cn(
                    'p-4 rounded-2xl border text-xs sm:text-sm whitespace-pre-wrap max-w-[85%] shadow-sm',
                    isLight
                      ? 'bg-white border-slate-200 text-slate-900'
                      : 'bg-white/5 border-white/10 text-slate-200'
                  )}
                >
                  <p className={cn('text-[10px] font-bold uppercase tracking-wider mb-1', isLight ? 'text-slate-500' : 'text-white/60')}>
                    {liveCustomerDisplayName} • Initial Message
                  </p>
                  {liveTicket.message}
                </div>
                {liveTicket.screenshot && (
                  <button
                    type="button"
                    onClick={() =>
                      setAdminLightboxImage({
                        url: liveTicket.screenshot,
                        fileName: 'Initial Screenshot',
                      })
                    }
                    className={cn(
                      'p-2 rounded-2xl border inline-block cursor-pointer',
                      isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-black/50 border-white/10'
                    )}
                  >
                    <img
                      src={liveTicket.screenshot}
                      alt="Attachment"
                      className="max-h-[200px] rounded-lg object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                )}
              </div>
            ) : (
              transcript.map((msg) => {
                const isAdmin = msg.senderType === 'admin';
                const isSystem = msg.senderType === 'system';
                const isAi = msg.senderType === 'ai';
                const attachmentUrl = msg.attachment?.url || msg.attachment?.downloadUrl;
                const attachmentMime = msg.attachment?.mimeType || '';
                const isImageAttachment = Boolean(
                  attachmentUrl &&
                    msg.messageType !== 'file' &&
                    (!attachmentMime || isImageMimeType(attachmentMime))
                );
                const isFileAttachment = Boolean(attachmentUrl && !isImageAttachment);
                const hasMeaningfulCaption =
                  Boolean(msg.text) &&
                  !String(msg.text).startsWith('[Image Attachment:') &&
                  !String(msg.text).startsWith('[File Attachment:');
                const displayAdminSender =
                  sanitizeDisplayAgentName(msg.senderName) ||
                  liveAssignedValidAgent ||
                  'Support Agent';
                const displayAiSender =
                  sanitizeDisplayAgentName(msg.senderName) || 'CGA AI Support';

                if (isSystem) {
                  return (
                    <div key={msg.id} className="flex justify-center py-0.5">
                      <div
                        className={cn(
                          'px-3 py-1 rounded-xl border text-[11px] text-center max-w-[90%]',
                          isLight
                            ? 'bg-white border-slate-200 text-slate-600 shadow-2xs'
                            : 'bg-white/5 border-white/10 text-white/55'
                        )}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex flex-col min-w-0 max-w-[85%] sm:max-w-[75%] space-y-1',
                      isAdmin ? 'ml-auto items-end' : 'mr-auto items-start'
                    )}
                  >
                    <span
                      className={cn(
                        'text-[11px] font-bold flex items-center gap-1.5 px-1',
                        isLight ? 'text-slate-600' : 'text-white/55'
                      )}
                    >
                      {isAdmin ? (
                        <>
                          {resolveAgentPhotoSrc(matchedAssignedAgentProfile, liveTicket.assignedAgentPhotoUrl) ? (
                            <img
                              src={resolveAgentPhotoSrc(matchedAssignedAgentProfile, liveTicket.assignedAgentPhotoUrl)}
                              alt={displayAdminSender}
                              className="w-4 h-4 rounded-full object-cover border border-blue-400/50"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <Headset size={12} className={isLight ? 'text-blue-600' : 'text-blue-400'} />
                          )}
                          <span className={isLight ? 'text-blue-600' : 'text-blue-400'}>
                            {displayAdminSender}
                          </span>
                          <span className={cn('text-[10px] font-normal', isLight ? 'text-slate-400' : 'text-white/40')}>
                            (Human)
                          </span>
                        </>
                      ) : isAi ? (
                        <>
                          <Bot size={12} className="text-[#009e42]" />
                          <span className={isLight ? 'text-[#009e42]' : 'text-emerald-400'}>
                            {displayAiSender}
                          </span>
                          <span className={cn('text-[10px] font-normal', isLight ? 'text-slate-400' : 'text-white/40')}>
                            (Virtual Assistant)
                          </span>
                        </>
                      ) : (
                        <>
                          <User size={12} />
                          <span>{msg.senderName || liveCustomerDisplayName}</span>
                        </>
                      )}

                      {msg.hasPendingWrites ? (
                        <span className={cn('inline-flex items-center gap-1 font-semibold', isLight ? 'text-amber-600' : 'text-amber-300')}>
                          • <Clock size={10} /> Pending
                        </span>
                      ) : (
                        <span className="font-normal opacity-75">
                          • {formatDateLabel(msg.created_at || msg.clientTimestamp)}
                        </span>
                      )}
                    </span>

                    <div
                      className={cn(
                        'px-4 py-3 rounded-2xl text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full shadow-sm space-y-2',
                        isAdmin
                          ? 'bg-blue-600 text-[#ffffff] rounded-tr-sm'
                          : isAi
                          ? isLight
                            ? 'bg-emerald-50 border border-emerald-200 text-slate-900 rounded-tl-sm'
                            : 'bg-emerald-500/12 border border-emerald-500/25 text-emerald-50 rounded-tl-sm'
                          : isLight
                          ? 'bg-white border border-slate-200 text-slate-900 rounded-tl-sm'
                          : 'bg-white/10 border border-white/10 text-white rounded-tl-sm'
                      )}
                    >
                      {isImageAttachment && attachmentUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setAdminLightboxImage({
                              url: attachmentUrl,
                              fileName: msg.attachment?.fileName,
                              mimeType: msg.attachment?.mimeType,
                            })
                          }
                          className={cn(
                            'group relative block rounded-xl overflow-hidden border cursor-pointer text-left max-w-full',
                            isLight
                              ? 'border-slate-200 bg-slate-100'
                              : 'border-white/20 bg-black/40'
                          )}
                        >
                          <img
                            src={attachmentUrl}
                            alt={msg.attachment?.fileName || 'Support image attachment'}
                            className="max-h-64 w-auto object-contain rounded-xl"
                            referrerPolicy="no-referrer"
                          />
                          <div
                            className={cn(
                              'px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px]',
                              isLight ? 'bg-slate-800/85 text-[#ffffff]' : 'bg-black/70 text-white/85'
                            )}
                          >
                            <span className="truncate text-[#ffffff]">{msg.attachment?.fileName || 'Image Attachment'}</span>
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-bold shrink-0">
                              <ZoomIn size={11} /> Inspect
                            </span>
                          </div>
                        </button>
                      )}
                      {isFileAttachment && attachmentUrl && (
                        <a
                          href={attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={msg.attachment?.fileName || 'attachment'}
                          className={cn(
                            'flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors',
                            isAdmin
                              ? 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                              : isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                              : 'bg-black/35 border-white/15 text-white hover:bg-black/55'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText size={16} className="shrink-0 text-[#009e42]" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold truncate">
                                {msg.attachment?.fileName || 'Document Attachment'}
                              </p>
                              <p className="text-[10px] opacity-75">
                                {formatAttachmentByteSize(Number(msg.attachment?.fileSize ?? msg.attachment?.byteSize ?? 0))}
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold shrink-0">
                            <Download size={12} /> Download
                          </span>
                        </a>
                      )}
                      {((!isImageAttachment && !isFileAttachment) || hasMeaningfulCaption) && (
                        <div className="min-w-0 max-w-full break-words [overflow-wrap:anywhere]">{msg.text}</div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Real-time Customer Typing Indicator */}
            {isCustomerTypingLive && (
              <div
                data-testid="admin-customer-typing-indicator"
                className="flex flex-col items-start space-y-1 mr-auto"
              >
                <span className={cn('text-[11px] font-bold flex items-center gap-1.5 px-1', isLight ? 'text-slate-600' : 'text-white/65')}>
                  <User size={12} />
                  <span>{liveCustomerDisplayName} is typing...</span>
                </span>
                <div
                  className={cn(
                    'px-4 py-2.5 rounded-2xl rounded-tl-sm border flex items-center gap-1.5',
                    isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/10 border-white/10'
                  )}
                >
                  <span className={cn('w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:-0.2s]', isLight ? 'bg-slate-500' : 'bg-white/75')} />
                  <span className={cn('w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:-0.1s]', isLight ? 'bg-slate-500' : 'bg-white/75')} />
                  <span className={cn('w-1.5 h-1.5 rounded-full animate-bounce', isLight ? 'bg-slate-500' : 'bg-white/75')} />
                </div>
              </div>
            )}

            {/* Real-time Virtual Assistant Typing Indicator */}
            {isVaTypingLive && (
              <div
                data-testid="admin-va-typing-indicator"
                className="flex flex-col items-start space-y-1 mr-auto"
              >
                <span className={cn('text-[11px] font-bold flex items-center gap-1.5 px-1', isLight ? 'text-[#008a39]' : 'text-emerald-400')}>
                  <Bot size={12} />
                  <span>{liveAssignedValidAgent || 'CGA AI Support'} is typing... (Virtual Assistant)</span>
                </span>
                <div
                  className={cn(
                    'px-4 py-2.5 rounded-2xl rounded-tl-sm border flex items-center gap-1.5',
                    isLight ? 'bg-emerald-50 border-emerald-200' : 'bg-emerald-500/12 border-emerald-500/25'
                  )}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.2s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:-0.1s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                </div>
              </div>
            )}
          </div>

          {/* SECTION 3: QUICK ACTIONS + MESSAGE COMPOSER */}
          <footer
            className={cn(
              'p-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom,0px))] sm:p-4 border-t shrink-0 space-y-2.5 max-w-full overflow-hidden transition-colors',
              isLight ? 'bg-white border-slate-200' : 'bg-[#0b0e14] border-white/10'
            )}
          >
            {isReadOnlyArchived ? (
              <div
                className={cn(
                  'flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs',
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : 'bg-slate-800/50 border-slate-600/35 text-slate-300'
                )}
              >
                <span>
                  {isDeletedLiveTicket
                    ? 'This conversation has been deleted and is read-only.'
                    : 'This archived conversation is read-only. Reopen it to send replies or request updates.'}
                </span>
                {!isDeletedLiveTicket && canEditSupport && (
                  <button
                    type="button"
                    onClick={() => handleReopenArchivedConversation(liveTicket)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    <RotateCcw size={12} /> Reopen Conversation
                  </button>
                )}
              </div>
            ) : !canEditSupport ? (
              <div
                className={cn(
                  'px-3.5 py-2.5 rounded-2xl border text-xs',
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-700'
                    : 'bg-slate-800/50 border-slate-600/35 text-slate-300'
                )}
              >
                View-only support access: you can inspect this conversation, while replying and status actions are disabled.
              </div>
            ) : (
              <>
                {/* Holding Quick Reply & Payment Verification Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="admin-holding-quick-reply-btn"
                      onClick={() => handleSendHoldingReply(liveTicket)}
                      disabled={isSendingReply || liveTicket.status === 'closed'}
                      className={cn(
                        'px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors',
                        isLight
                          ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-[#008a39]'
                          : 'bg-white/10 hover:bg-white/20 border-white/15 text-emerald-300'
                      )}
                    >
                      <Clock size={12} />
                      <span>Send Holding Message</span>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-toggle-payment-check-btn"
                      onClick={() => handleTogglePaymentVerification(liveTicket)}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors',
                        liveTicket.awaitingPaymentVerification === true
                          ? isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                            : 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-white/5 border-white/15 text-white/75 hover:bg-white/10'
                      )}
                    >
                      <ShieldCheck size={12} />
                      <span>
                        {liveTicket.awaitingPaymentVerification === true
                          ? 'Awaiting Payment Check (On)'
                          : 'Mark Payment Check'}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="admin-kb-templates-toggle-btn"
                      onClick={() => setShowAgentTemplatePicker((prev) => !prev)}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer transition-colors',
                        showAgentTemplatePicker
                          ? isLight
                            ? 'bg-blue-50 border-blue-300 text-blue-700'
                            : 'bg-blue-500/20 border-blue-400/50 text-blue-200'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          : 'bg-white/5 border-white/15 text-white/75 hover:bg-white/10'
                      )}
                    >
                      <BookOpen size={12} />
                      <span>KB Templates</span>
                    </button>
                  </div>

                  <span className={cn('text-[10px] hidden md:inline', isLight ? 'text-slate-500' : 'text-white/45')}>
                    Use official KB templates so replies stay aligned with CGA Trades policy.
                  </span>
                </div>

                {showAgentTemplatePicker && (
                  <div
                    data-testid="admin-kb-templates-drawer"
                    className={cn(
                      'p-3 rounded-2xl border space-y-2.5 max-h-72 overflow-y-auto',
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900'
                        : 'bg-[#0b1016] border-white/15 text-white'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <BookOpen size={14} className="text-[#009e42] shrink-0" />
                        <span className="text-xs font-bold truncate">
                          Trained Support Agent Templates & KB Answers
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAgentTemplatePicker(false)}
                        className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>

                    <div className="relative">
                      <Search
                        size={13}
                        className={cn(
                          'absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                          isLight ? 'text-slate-400' : 'text-white/40'
                        )}
                      />
                      <input
                        type="text"
                        value={agentTemplateSearch}
                        onChange={(e) => setAgentTemplateSearch(e.target.value)}
                        placeholder="Search agent templates or KB topics (e.g. OPay, CAC, Referral, Security)..."
                        className={cn(
                          'w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs outline-none',
                          isLight
                            ? 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'
                            : 'bg-white/5 border-white/10 text-white placeholder:text-white/40'
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(() => {
                        const needle = agentTemplateSearch.trim().toLowerCase();
                        const mergedKb = reconcileKnowledgeBaseEntries(
                          kbEntries,
                          kbMetaSeeded === true
                        )
                          .filter((e) => !e.triggersLiveSupport)
                          .map((e) => ({
                            id: e.id,
                            label: e.title,
                            category: e.category || 'KB Answer',
                            body: e.answer.trim(),
                          }));
                        const allItems = [...OFFICIAL_AGENT_TEMPLATES, ...mergedKb].filter(
                          (item) =>
                            !needle ||
                            item.label.toLowerCase().includes(needle) ||
                            item.category.toLowerCase().includes(needle) ||
                            item.body.toLowerCase().includes(needle)
                        );
                        return allItems.slice(0, 24).map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              setReplyText((prev) =>
                                prev.trim() ? `${prev.trim()}\n\n${tpl.body}` : tpl.body
                              );
                              setShowAgentTemplatePicker(false);
                              toast.success(`Inserted template: ${tpl.label}`);
                            }}
                            className={cn(
                              'p-2 rounded-xl border text-left transition-colors cursor-pointer space-y-0.5',
                              isLight
                                ? 'bg-white border-slate-200 hover:border-[#009e42]/60 hover:bg-emerald-50/40'
                                : 'bg-white/[0.04] border-white/10 hover:border-[#009e42]/60 hover:bg-white/[0.08]'
                            )}
                          >
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#009e42]">
                              {tpl.category}
                            </p>
                            <p className="text-xs font-semibold line-clamp-1">{tpl.label}</p>
                          </button>
                        ));
                      })()}
                    </div>
                  </div>
                )}

                {/* Admin Pending Image Preview / Error */}
                {adminImageError && (
                  <div
                    className={cn(
                      'px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2',
                      isLight
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                    )}
                  >
                    <span>{adminImageError}</span>
                    <button
                      type="button"
                      onClick={() => setAdminImageError(null)}
                      className="opacity-80 hover:opacity-100 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                {adminPendingImage && (
                  <div
                    className={cn(
                      'p-2.5 rounded-2xl border flex items-center justify-between gap-3',
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.04] border-white/15'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {adminPendingImage.previewUrl ? (
                        <img
                          src={adminPendingImage.previewUrl}
                          alt={adminPendingImage.file.name}
                          className={cn('w-12 h-12 rounded-xl object-cover border shrink-0', isLight ? 'border-slate-200' : 'border-white/20')}
                        />
                      ) : (
                        <div
                          className={cn(
                            'w-12 h-12 rounded-xl border flex items-center justify-center shrink-0',
                            isLight ? 'bg-white border-slate-200 text-[#009e42]' : 'bg-black/30 border-white/15 text-emerald-300'
                          )}
                        >
                          <FileText size={20} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className={cn('text-xs font-bold truncate', isLight ? 'text-slate-900' : 'text-white')}>
                          {adminPendingImage.file.name}
                        </p>
                        {adminImageProgress !== null ? (
                          <div className={cn('w-36 h-1.5 rounded-full overflow-hidden mt-1', isLight ? 'bg-slate-200' : 'bg-white/10')}>
                            <div
                              className="h-full bg-[#009e42] transition-all"
                              style={{ width: `${adminImageProgress}%` }}
                            />
                          </div>
                        ) : (
                          <p className={cn('text-[10px] font-semibold', isLight ? 'text-[#008a39]' : 'text-emerald-300')}>
                            {formatAttachmentByteSize(adminPendingImage.file.size)} • Ready to send with reply
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearAdminPendingImage}
                      disabled={isSendingReply}
                      className={cn(
                        'p-1.5 rounded-xl hover:bg-rose-500/20 hover:text-rose-500 cursor-pointer',
                        isLight ? 'bg-slate-200 text-slate-600' : 'bg-white/10 text-white/75'
                      )}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <form onSubmit={handleSendAdminReply} className="flex items-center gap-1.5 sm:gap-2 w-full max-w-full">
                  <input
                    ref={adminFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,text/plain,.pdf,.txt,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleAdminSelectSupportImage}
                    className="hidden"
                  />
                  <button
                    type="button"
                    data-testid="admin-attach-image-btn"
                    onClick={() => adminFileInputRef.current?.click()}
                    disabled={liveTicket.status === 'closed' || isSendingReply}
                    className={cn(
                      'w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl border flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0 transition-colors',
                      isLight
                        ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700 hover:text-[#009e42]'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-white/80 hover:text-emerald-300'
                    )}
                    title="Attach image or document (JPG, PNG, WebP, GIF, PDF, TXT, DOC, DOCX)"
                    aria-label="Attach image or document"
                  >
                    <Paperclip size={16} />
                  </button>

                  <input
                    type="text"
                    data-testid="admin-reply-input"
                    value={replyText}
                    onChange={(e) => {
                      const next = e.target.value;
                      setReplyText(next);
                      notifyAdminTyping(next);
                    }}
                    onBlur={() => clearAdminTypingSignal(liveTicket.id)}
                    disabled={liveTicket.status === 'closed'}
                    placeholder={
                      liveTicket.status === 'closed'
                        ? 'Conversation is closed'
                        : 'Message'
                    }
                    className={cn(
                      'flex-1 min-w-0 w-0 border rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2 sm:py-3 text-[16px] lg:text-sm outline-none focus:border-[#009e42] disabled:opacity-50',
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                        : 'bg-white/[0.06] border-white/15 text-white placeholder:text-white/35'
                    )}
                  />
                  <button
                    type="submit"
                    data-testid="admin-reply-send-btn"
                    disabled={
                      liveTicket.status === 'closed' ||
                      (!replyText.trim() && !adminPendingImage) ||
                      isSendingReply
                    }
                    className="w-9 h-9 sm:w-auto sm:h-11 sm:px-5 rounded-xl sm:rounded-2xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-40 text-[#ffffff] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors"
                    aria-label="Send Reply"
                  >
                    <Send size={16} />
                    <span className="hidden sm:inline">{isSendingReply ? 'Sending...' : 'Send'}</span>
                  </button>
                </form>
              </>
            )}
          </footer>
        </section>
      )}

      {/* ================= TAB 2: DEDICATED UNANSWERED QUESTIONS PAGE ================= */}
      {activeTab === 'unanswered' && (
        <div className="space-y-4">
          <div
            className={cn(
              'flex flex-col lg:flex-row lg:items-center justify-between gap-3 border p-4 rounded-2xl',
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/5 border-white/10'
            )}
          >
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#009e42]">
                Unanswered Customer Questions
              </h4>
              <p className={cn('text-xs', isLight ? 'text-slate-600' : 'text-white/70')}>
                Genuine unmatched questions are automatically grouped when phrased similarly. Review, save drafts, or publish approved answers directly to the chatbot.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px]">
                <Search
                  size={14}
                  className={cn('absolute left-3 top-1/2 -translate-y-1/2', isLight ? 'text-slate-400' : 'text-white/40')}
                />
                <input
                  type="text"
                  value={uqSearch}
                  onChange={(e) => setUqSearch(e.target.value)}
                  placeholder="Search unanswered questions..."
                  className={cn(
                    'w-full pl-8 pr-3 py-1.5 rounded-xl border text-xs outline-none focus:border-[#009e42]',
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      : 'bg-black/40 border-white/15 text-white placeholder:text-white/35'
                  )}
                />
              </div>
            </div>
          </div>

          <div
            className={cn(
              'flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl border w-fit',
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-black/30 border-white/10'
            )}
          >
            {(
              [
                { id: 'all', label: `All (${unansweredList.length})` },
                { id: 'new', label: `New (${counts.uqNew})` },
                { id: 'under_review', label: `Under review (${counts.uqUnderReview})` },
                { id: 'answer_drafted', label: `Answer drafted (${counts.uqDrafted})` },
                { id: 'published', label: `Published (${counts.uqPublished})` },
                { id: 'archived', label: `Archived (${counts.uqArchived})` },
              ] as { id: CanonicalUnansweredFilter; label: string }[]
            ).map((statusOpt) => (
              <button
                key={statusOpt.id}
                type="button"
                onClick={() => setUqStatusFilter(statusOpt.id)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors',
                  uqStatusFilter === statusOpt.id
                    ? 'bg-[#009e42] text-[#ffffff]'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-white'
                    : 'text-white/65 hover:text-white'
                )}
              >
                {statusOpt.label}
              </button>
            ))}
          </div>

          {filteredUnanswered.length === 0 ? (
            <div
              className={cn(
                'p-14 text-center border border-dashed rounded-[32px]',
                isLight ? 'border-slate-300 bg-slate-50/70' : 'border-white/15 bg-white/[0.01]'
              )}
            >
              <HelpCircle className={cn('mx-auto mb-3', isLight ? 'text-slate-300' : 'text-white/15')} size={40} />
              <p className={cn('text-sm font-semibold', isLight ? 'text-slate-500' : 'text-white/50')}>
                No {uqStatusFilter === 'all' ? '' : `${formatUnansweredStatusLabel(uqStatusFilter).toLowerCase()} `}questions recorded.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredUnanswered.map((item) => {
                const statusNorm = normalizeUnansweredStatus(item.status);
                const askCount = Math.max(1, Number(item.occurrenceCount || 1));
                const phrasings = item.alternativePhrasings || [];
                return (
                  <div
                    key={item.id}
                    data-testid={`unanswered-item-${item.id}`}
                    className={cn(
                      'p-4 lg:p-5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4',
                      isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/[0.04] border-white/10'
                    )}
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border',
                            statusNorm === 'new'
                              ? isLight
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : statusNorm === 'under_review'
                              ? isLight
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                              : statusNorm === 'answer_drafted'
                              ? isLight
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                              : statusNorm === 'published'
                              ? isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : isLight
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                          )}
                        >
                          {formatUnansweredStatusLabel(statusNorm)}
                        </span>

                        <span
                          className={cn(
                            'text-[10px] font-black px-2 py-0.5 rounded-full font-mono',
                            isLight ? 'bg-emerald-50 text-[#008a39]' : 'bg-white/10 text-aura-lime'
                          )}
                        >
                          Asked {askCount}x
                        </span>

                        <span
                          className={cn(
                            'text-[10px] font-bold px-2 py-0.5 rounded-full border',
                            isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-700'
                              : 'bg-white/5 border-white/10 text-white/75'
                          )}
                        >
                          {item.draftCategory || item.suggestedCategory || inferSupportCategory(item.questionText)}
                        </span>

                        {item.draftAnswer && statusNorm !== 'published' && (
                          <span
                            className={cn(
                              'text-[10px] font-black px-2 py-0.5 rounded-full border inline-flex items-center gap-1',
                              isLight
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-purple-500/20 text-purple-200 border-purple-500/30'
                            )}
                          >
                            <FileText size={10} /> Draft Saved
                          </span>
                        )}

                        {item.linkedEntryId && (
                          <span
                            className={cn(
                              'text-[10px] font-mono px-2 py-0.5 rounded-full border inline-flex items-center gap-1',
                              isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            )}
                          >
                            <Link2 size={10} /> Linked KB: {item.linkedEntryId.slice(0, 18)}
                          </span>
                        )}

                        <span className={cn('text-xs font-bold', isLight ? 'text-slate-700' : 'text-white/80')}>
                          {item.userName || (item.isGuest ? 'Guest Visitor' : 'Customer')}
                        </span>
                        {item.isGuest && (
                          <span
                            className={cn(
                              'text-[9px] font-black uppercase px-1.5 py-0.5 rounded border',
                              isLight
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                            )}
                          >
                            Guest
                          </span>
                        )}
                      </div>

                      <p className={cn('text-sm font-bold break-words', isLight ? 'text-slate-900' : 'text-white')}>
                        “{item.questionText}”
                      </p>

                      {phrasings.length > 0 && (
                        <div className={cn('flex flex-wrap items-center gap-1.5 text-[11px]', isLight ? 'text-slate-600' : 'text-white/65')}>
                          <span className={cn('font-bold', isLight ? 'text-slate-700' : 'text-white/75')}>Similar phrasings:</span>
                          {phrasings.slice(0, 4).map((p, idx) => (
                            <span
                              key={idx}
                              className={cn(
                                'px-2 py-0.5 rounded-lg border',
                                isLight
                                  ? 'bg-slate-50 border-slate-200 text-slate-700'
                                  : 'bg-black/40 border-white/10 text-white/75'
                              )}
                            >
                              “{p}”
                            </span>
                          ))}
                          {phrasings.length > 4 && (
                            <span className={isLight ? 'text-slate-500' : 'text-white/50'}>+{phrasings.length - 4} more</span>
                          )}
                        </div>
                      )}

                      <div className={cn('flex flex-wrap items-center gap-3 text-[10px] font-mono', isLight ? 'text-slate-500' : 'text-white/45')}>
                        <span>Received: {formatDateLabel(item.createdAt)}</span>
                        <span>Last asked: {formatDateLabel(item.lastAskedAt || item.updatedAt || item.createdAt)}</span>
                        {item.ticketId && (
                          <button
                            type="button"
                            onClick={() => {
                              const found = supportTickets.find((t) => t.id === item.ticketId);
                              if (found) {
                                handleSelectTicket(found);
                                setActiveTab('tickets');
                              } else {
                                toast.info('Ticket not found in current ticket list.');
                              }
                            }}
                            className="text-[#009e42] hover:underline cursor-pointer"
                          >
                            View Ticket: {item.ticketId}
                          </button>
                        )}
                      </div>
                    </div>

                    {canModifySupport && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canEditSupport && (
                          <button
                            type="button"
                            onClick={() => openUnansweredReview(item)}
                            className="px-3.5 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 size={12} />
                            <span>{item.draftAnswer ? 'Edit Draft & Publish' : 'Review & Answer'}</span>
                          </button>
                        )}

                        {canEditSupport && statusNorm === 'new' && (
                          <button
                            type="button"
                            onClick={() => handleQuickUqStatus(item.id, 'under_review')}
                            className={cn(
                              'px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider cursor-pointer',
                              isLight
                                ? 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
                                : 'bg-blue-500/15 hover:bg-blue-500/25 border-blue-500/30 text-blue-300'
                            )}
                          >
                            Under Review
                          </button>
                        )}

                        {canEditSupport && statusNorm !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => handleQuickUqStatus(item.id, 'archived')}
                            className={cn(
                              'px-3 py-2 rounded-xl border text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer',
                              isLight
                                ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                                : 'bg-white/10 hover:bg-white/20 border-transparent text-white/80'
                            )}
                          >
                            <Archive size={11} />
                            <span>Archive</span>
                          </button>
                        )}

                        {canDeleteSupport && (pendingDeleteUqId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteUnanswered(item.id)}
                              className="px-2.5 py-2 rounded-xl bg-rose-600 text-[#ffffff] text-[10px] font-black uppercase cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteUqId(null)}
                              className={cn(
                                'px-2 py-2 rounded-xl text-[10px] cursor-pointer',
                                isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-white/75'
                              )}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteUqId(item.id)}
                            className={cn(
                              'p-2 rounded-xl border cursor-pointer',
                              isLight
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                                : 'bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border-rose-500/20'
                            )}
                            title="Delete question"
                          >
                            <Trash2 size={13} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 3: CHATBOT KNOWLEDGE BASE MANAGEMENT ================= */}
      {activeTab === 'knowledge_base' && (
        <div className="space-y-5">
          {/* Toolbar */}
          <div
            className={cn(
              'flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 border p-4 rounded-2xl',
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/5 border-white/10'
            )}
          >
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search
                  size={14}
                  className={cn('absolute left-3.5 top-1/2 -translate-y-1/2', isLight ? 'text-slate-400' : 'text-white/40')}
                />
                <input
                  type="text"
                  value={kbSearch}
                  onChange={(e) => setKbSearch(e.target.value)}
                  placeholder="Search questions, keywords, answers..."
                  className={cn(
                    'w-full pl-9 pr-4 py-2 rounded-xl border text-xs outline-none focus:border-[#009e42]',
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      : 'bg-black/40 border-white/15 text-white placeholder:text-white/35'
                  )}
                />
              </div>

              <select
                aria-label="Filter KB Category"
                value={kbCategoryFilter}
                onChange={(e) => setKbCategoryFilter(e.target.value)}
                className={cn(
                  'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              >
                <option value="all">All Categories ({availableCategories.length})</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div
                className={cn(
                  'flex flex-wrap items-center gap-1 p-1 rounded-xl border',
                  isLight ? 'bg-slate-100 border-slate-200' : 'bg-black/30 border-white/10'
                )}
              >
                {(['all', 'published', 'draft', 'unpublished', 'archived'] as const).map((statusOpt) => (
                  <button
                    key={statusOpt}
                    type="button"
                    onClick={() => setKbStatusFilter(statusOpt)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors',
                      kbStatusFilter === statusOpt
                        ? 'bg-[#009e42] text-[#ffffff]'
                        : isLight
                        ? 'text-slate-600 hover:text-slate-900 hover:bg-white'
                        : 'text-white/60 hover:text-white'
                    )}
                  >
                    {statusOpt}
                  </button>
                ))}
              </div>
            </div>

            {(canCreateSupport || canEditSupport) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="toggle-categories-manager-btn"
                  onClick={() => setShowCategoryManager((prev) => !prev)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors',
                    showCategoryManager
                      ? 'bg-[#009e42] text-[#ffffff] border-[#009e42]'
                      : isLight
                      ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                      : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                  )}
                >
                  <FolderPlus size={13} />
                  <span>Manage Categories ({kbCategoryDocs.length || availableCategories.length})</span>
                </button>

                <button
                  type="button"
                  onClick={handleSyncMissingDefaults}
                  disabled={isSyncingDefaults}
                  className={cn(
                    'px-3.5 py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50',
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                      : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                  )}
                >
                  <Database size={13} />
                  <span>{isSyncingDefaults ? 'Syncing...' : 'Sync Default CGA KB'}</span>
                </button>

                {canCreateSupport && (
                  <button
                    type="button"
                    onClick={() => openCreateKbModal()}
                    className="px-4 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Create Q&A Entry</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Dynamic Knowledge Categories Manager Drawer */}
          {showCategoryManager && (
            <div
              data-testid="kb-categories-manager"
              className={cn(
                'p-5 rounded-3xl border space-y-4',
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/[0.04] border-white/15'
              )}
            >
              <div className={cn('flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3', isLight ? 'border-slate-200' : 'border-white/10')}>
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#009e42] flex items-center gap-1.5">
                    <FolderPlus size={14} /> Dynamic Knowledge Categories
                  </h4>
                  <p className={cn('text-[11px] mt-0.5', isLight ? 'text-slate-600' : 'text-white/65')}>
                    Create, rename, activate/deactivate, or delete topic categories stored in Firestore. Renaming updates linked KB entries automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCategoryManager(false)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer self-start border',
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                      : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                  )}
                >
                  Close Categories
                </button>
              </div>

              <form onSubmit={handleCreateCategory} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name (e.g. Retirement & 401k)..."
                  className={cn(
                    'md:col-span-4 border rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#009e42]',
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      : 'bg-black/40 border-white/15 text-white placeholder:text-white/35'
                  )}
                />
                <input
                  type="text"
                  value={newCategoryDesc}
                  onChange={(e) => setNewCategoryDesc(e.target.value)}
                  placeholder="Optional admin description..."
                  className={cn(
                    'md:col-span-5 border rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#009e42]',
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                      : 'bg-black/40 border-white/15 text-white placeholder:text-white/35'
                  )}
                />
                <button
                  type="submit"
                  disabled={!newCategoryName.trim() || isSavingCategory}
                  className="md:col-span-3 px-4 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-40 text-[#ffffff] text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={13} />
                  <span>{isSavingCategory ? 'Saving...' : 'Add Category'}</span>
                </button>
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
                {kbCategoryDocs.map((cat) => {
                  const isEditingThis = editingCategoryId === cat.id;
                  const usedCount = kbEntries.filter((e) => e.category === cat.name).length;
                  return (
                    <div
                      key={cat.id}
                      className={cn(
                        'p-3 rounded-2xl border flex flex-col justify-between gap-2',
                        cat.isActive
                          ? isLight
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-black/40 border-white/15'
                          : isLight
                          ? 'bg-slate-100/70 border-slate-200 opacity-65'
                          : 'bg-black/20 border-white/10 opacity-65'
                      )}
                    >
                      {isEditingThis ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={editCategoryName}
                            onChange={(e) => setEditCategoryName(e.target.value)}
                            className={cn(
                              'w-full border border-[#009e42]/50 rounded-xl px-2.5 py-1.5 text-xs outline-none',
                              isLight ? 'bg-white text-slate-900' : 'bg-white/5 text-white'
                            )}
                          />
                          <input
                            type="text"
                            value={editCategoryDesc}
                            onChange={(e) => setEditCategoryDesc(e.target.value)}
                            placeholder="Optional description..."
                            className={cn(
                              'w-full border rounded-xl px-2.5 py-1.5 text-[11px] outline-none',
                              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-white/5 border-white/15 text-white'
                            )}
                          />
                          <div className="flex items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingCategoryId(null)}
                              className={cn(
                                'px-2.5 py-1 rounded-lg text-[10px] cursor-pointer',
                                isLight ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-white'
                              )}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isSavingCategory || !editCategoryName.trim()}
                              onClick={() => handleSaveCategoryEdit(cat)}
                              className="px-2.5 py-1 rounded-lg bg-[#009e42] text-[10px] font-bold text-[#ffffff] cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className={cn('text-xs font-bold truncate', isLight ? 'text-slate-900' : 'text-white')}>
                                {cat.name}
                              </span>
                              <span className={cn('text-[10px] font-mono shrink-0', isLight ? 'text-slate-500' : 'text-white/50')}>
                                {usedCount} Q&A
                              </span>
                            </div>
                            {cat.description && (
                              <p className={cn('text-[10px] line-clamp-2', isLight ? 'text-slate-600' : 'text-white/55')}>
                                {cat.description}
                              </p>
                            )}
                          </div>

                          <div className={cn('flex items-center justify-between gap-1.5 pt-1 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
                            <button
                              type="button"
                              onClick={() => handleToggleCategoryActive(cat)}
                              className={cn(
                                'px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer',
                                cat.isActive
                                  ? isLight
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : isLight
                                  ? 'bg-slate-200 text-slate-700 border-slate-300'
                                  : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                              )}
                            >
                              {cat.isActive ? 'Active' : 'Hidden'}
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCategoryId(cat.id);
                                  setEditCategoryName(cat.name);
                                  setEditCategoryDesc(cat.description || '');
                                }}
                                className={cn(
                                  'p-1.5 rounded-lg cursor-pointer',
                                  isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                                )}
                                title="Edit category"
                              >
                                <Edit3 size={11} />
                              </button>

                              {pendingDeleteCatId === cat.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCategory(cat.id)}
                                    className="px-2 py-1 rounded-lg bg-rose-600 text-[#ffffff] text-[10px] font-bold cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteCatId(null)}
                                    className={cn(
                                      'px-1.5 py-1 rounded-lg text-[10px] cursor-pointer',
                                      isLight ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-white/75'
                                    )}
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteCatId(cat.id)}
                                  className={cn(
                                    'p-1.5 rounded-lg cursor-pointer',
                                    isLight ? 'bg-rose-50 hover:bg-rose-100 text-rose-600' : 'bg-rose-500/10 hover:bg-rose-500/25 text-rose-300'
                                  )}
                                  title="Delete category"
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* KB Entries List */}
          {filteredKbEntries.length === 0 ? (
            <div
              className={cn(
                'p-14 text-center border border-dashed rounded-[32px]',
                isLight ? 'border-slate-300 bg-slate-50/70' : 'border-white/15 bg-white/[0.01]'
              )}
            >
              <BookOpen className={cn('mx-auto mb-3', isLight ? 'text-slate-300' : 'text-white/15')} size={40} />
              <p className={cn('text-sm font-semibold', isLight ? 'text-slate-500' : 'text-white/55')}>
                {kbEntries.length === 0
                  ? 'No knowledge base entries found in Firestore yet.'
                  : 'No knowledge base entries match your filter.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredKbEntries.map((entry) => {
                const pubStatus = getEffectiveKbStatus(entry);
                const isPublished = pubStatus === 'published' && entry.isActive;
                const followUpCount =
                  (entry.followUpEntryIds?.length || 0) + (entry.followUpQuestions?.length || 0);
                return (
                  <div
                    key={entry.id}
                    data-testid={`kb-entry-${entry.id}`}
                    className={cn(
                      'p-5 rounded-3xl border flex flex-col justify-between gap-4 transition-colors',
                      isPublished
                        ? isLight
                          ? 'bg-white border-slate-200 shadow-sm'
                          : 'bg-white/[0.04] border-white/15'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 opacity-75'
                        : 'bg-white/[0.015] border-white/10 opacity-75'
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                'text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full',
                                isLight ? 'bg-emerald-50 text-[#008a39]' : 'bg-white/10 text-aura-lime'
                              )}
                            >
                              {entry.category}
                            </span>
                            <span
                              className={cn(
                                'text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border',
                                pubStatus === 'published'
                                  ? isLight
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : pubStatus === 'draft'
                                  ? isLight
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : pubStatus === 'archived'
                                  ? isLight
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : isLight
                                  ? 'bg-slate-100 text-slate-700 border-slate-300'
                                  : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                              )}
                            >
                              {pubStatus}
                            </span>
                            {followUpCount > 0 && (
                              <span
                                className={cn(
                                  'text-[10px] font-bold px-2 py-0.5 rounded-full border',
                                  isLight
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                )}
                              >
                                {followUpCount} follow-up{followUpCount === 1 ? '' : 's'}
                              </span>
                            )}
                            {entry.triggersLiveSupport && (
                              <span
                                className={cn(
                                  'text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border',
                                  isLight
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                                )}
                              >
                                Escalates Live
                              </span>
                            )}
                          </div>
                          <h4 className={cn('text-sm font-black leading-snug', isLight ? 'text-slate-900' : 'text-white')}>
                            {entry.title}
                          </h4>
                        </div>
                      </div>

                      <p className={cn('text-xs whitespace-pre-line line-clamp-4 leading-relaxed', isLight ? 'text-slate-600' : 'text-white/75')}>
                        {entry.answer}
                      </p>

                      {entry.alternativeQuestions && entry.alternativeQuestions.length > 0 && (
                        <div className={cn('text-[11px]', isLight ? 'text-slate-500' : 'text-white/55')}>
                          <span className={cn('font-bold', isLight ? 'text-slate-700' : 'text-white/70')}>Alt questions: </span>
                          {entry.alternativeQuestions.slice(0, 3).join(' • ')}
                          {entry.alternativeQuestions.length > 3
                            ? ` (+${entry.alternativeQuestions.length - 3} more)`
                            : ''}
                        </div>
                      )}

                      {entry.keywords && entry.keywords.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {entry.keywords.slice(0, 8).map((kw) => (
                            <span
                              key={kw}
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px]',
                                isLight
                                  ? 'bg-slate-50 border-slate-200 text-slate-600'
                                  : 'bg-black/40 border-white/10 text-white/65'
                              )}
                            >
                              <Tag size={9} /> {kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className={cn('flex flex-wrap items-center justify-between gap-2 pt-3 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
                      <div className={cn('text-[10px] font-mono space-y-0.5', isLight ? 'text-slate-500' : 'text-white/45')}>
                        <div>Created {formatDateLabel(entry.createdAt)}</div>
                        <div>
                          Updated {formatDateLabel(entry.updatedAt || entry.createdAt)}
                          {entry.updatedByName ? ` • ${entry.updatedByName}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {canEditSupport && (pubStatus !== 'published' ? (
                          <button
                            type="button"
                            onClick={() => handleSetKbPublicationStatus(entry, 'published')}
                            className={cn(
                              'px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border transition-colors',
                              isLight
                                ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                            )}
                          >
                            <Power size={11} />
                            <span>Publish</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetKbPublicationStatus(entry, 'unpublished')}
                            className={cn(
                              'px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border transition-colors',
                              isLight
                                ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30'
                            )}
                          >
                            <Power size={11} />
                            <span>Unpublish</span>
                          </button>
                        ))}

                        {canEditSupport && pubStatus !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => handleSetKbPublicationStatus(entry, 'archived')}
                            className={cn(
                              'px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border',
                              isLight
                                ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                                : 'bg-white/5 hover:bg-white/15 text-white/75 border-white/10'
                            )}
                          >
                            <Archive size={11} />
                            <span>Archive</span>
                          </button>
                        )}

                        {canEditSupport && (
                          <button
                            type="button"
                            onClick={() => openEditKbModal(entry)}
                            className={cn(
                              'px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border',
                              isLight
                                ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                                : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                            )}
                          >
                            <Edit3 size={11} />
                            <span>Edit</span>
                          </button>
                        )}

                        {canDeleteSupport && (pendingDeleteKbId === entry.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteKbEntry(entry.id)}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-[#ffffff] text-[10px] font-black uppercase tracking-wider cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteKbId(null)}
                              className={cn(
                                'px-2 py-1.5 rounded-xl text-[10px] font-bold cursor-pointer',
                                isLight ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-white/75'
                              )}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteKbId(entry.id)}
                            className={cn(
                              'p-1.5 rounded-xl border cursor-pointer',
                              isLight
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                                : 'bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border-rose-500/20'
                            )}
                            title="Delete entry"
                          >
                            <Trash2 size={13} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 4: CHATBOT WELCOME QUESTIONS MANAGER ================= */}
      {activeTab === 'welcome_questions' && (
        <div className="space-y-5">
          {/* Header & Publish Bar */}
          <div
            className={cn(
              'flex flex-col lg:flex-row lg:items-center justify-between gap-4 border p-5 rounded-3xl',
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/5 border-white/10'
            )}
          >
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#009e42] flex items-center gap-2">
                <Sparkles size={15} /> Chatbot Welcome Questions Manager
              </h4>
              <p className={cn('text-xs', isLight ? 'text-slate-600' : 'text-white/70')}>
                Add, edit, reorder, activate/deactivate, or delete the suggested prompt buttons shown on the CGA Trades customer chatbot welcome screen.
              </p>
            </div>

            {(canCreateSupport || canEditSupport) && (
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {welcomeDirty && (
                  <button
                    type="button"
                    onClick={() => setWelcomeDirty(false)}
                    className={cn(
                      'px-3.5 py-2.5 rounded-xl text-[11px] font-bold cursor-pointer border',
                      isLight
                        ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                        : 'bg-white/10 hover:bg-white/20 border-transparent text-white/80'
                    )}
                  >
                    Discard Unsaved
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePublishWelcomeQuestions}
                  disabled={isPublishingWelcome}
                  className="px-4 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-50 text-[#ffffff] text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Save size={14} />
                  <span>{isPublishingWelcome ? 'Publishing...' : 'Publish Changes'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Editor & Ordering List */}
            <div className="xl:col-span-7 space-y-4">
              {/* Add Welcome Question Form */}
              {(canCreateSupport || canEditSupport) && (
              <form
                onSubmit={handleAddWelcomeQuestion}
                className={cn(
                  'p-5 rounded-3xl border space-y-3',
                  isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/[0.04] border-white/10'
                )}
              >
                <p className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Add New Welcome Question
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newWelcomeText}
                    onChange={(e) => setNewWelcomeText(e.target.value)}
                    placeholder="e.g. How do I withdraw my earnings from CGA Trades?"
                    className={cn(
                      'flex-1 border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400'
                        : 'bg-black/40 border-white/15 text-white placeholder:text-white/35'
                    )}
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus size={14} />
                    <span>Add Question</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
                  <select
                    aria-label="New Welcome Question Category"
                    value={newWelcomeCategory}
                    onChange={(e) => setNewWelcomeCategory(e.target.value)}
                    className={cn(
                      'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                      isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                    )}
                  >
                    <option value="">Optional category...</option>
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="New Welcome Question Linked KB Entry"
                    value={newWelcomeLinkedEntryId}
                    onChange={(e) => setNewWelcomeLinkedEntryId(e.target.value)}
                    className={cn(
                      'border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                      isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                    )}
                  >
                    <option value="">Optional linked KB entry...</option>
                    {kbEntries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.title}
                      </option>
                    ))}
                  </select>

                  <label className={cn('flex items-center gap-2 text-xs cursor-pointer px-2', isLight ? 'text-slate-700' : 'text-white/85')}>
                    <input
                      type="checkbox"
                      checked={newWelcomeActive}
                      onChange={(e) => setNewWelcomeActive(e.target.checked)}
                      className="accent-[#009e42]"
                    />
                    <span>Active on welcome screen</span>
                  </label>
                </div>
              </form>
              )}

              {/* Current List */}
              <div className="space-y-2.5">
                {welcomeDrafts.length === 0 ? (
                  <div
                    className={cn(
                      'p-10 text-center border border-dashed rounded-3xl',
                      isLight ? 'border-slate-300 bg-slate-50/70' : 'border-white/15 bg-white/[0.01]'
                    )}
                  >
                    <Sparkles className={cn('mx-auto mb-2', isLight ? 'text-slate-300' : 'text-white/15')} size={32} />
                    <p className={cn('text-xs', isLight ? 'text-slate-500' : 'text-white/55')}>
                      No welcome questions configured. Customers will use the standard chat input directly.
                    </p>
                  </div>
                ) : (
                  welcomeDrafts.map((item, idx) => {
                    const isEditing = editingWelcomeId === item.id;
                    return (
                      <div
                        key={item.id}
                        data-testid={`welcome-question-row-${idx}`}
                        className={cn(
                          'p-4 rounded-2xl border space-y-3 transition-colors',
                          item.isActive
                            ? isLight
                              ? 'bg-white border-slate-200 shadow-sm'
                              : 'bg-white/[0.04] border-white/15'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 opacity-65'
                            : 'bg-white/[0.015] border-white/10 opacity-65'
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span
                              className={cn(
                                'w-6 h-6 rounded-lg text-[11px] font-black font-mono flex items-center justify-center shrink-0 mt-0.5',
                                isLight ? 'bg-emerald-50 text-[#008a39]' : 'bg-white/10 text-aura-lime'
                              )}
                            >
                              {idx + 1}
                            </span>

                            {isEditing ? (
                              <div className="flex-1 space-y-2">
                                <input
                                  type="text"
                                  value={item.questionText}
                                  onChange={(e) =>
                                    handleUpdateWelcomeDraft(item.id, {
                                      questionText: e.target.value,
                                    })
                                  }
                                  className={cn(
                                    'w-full border border-[#009e42]/50 rounded-xl px-3 py-2 text-xs outline-none',
                                    isLight ? 'bg-slate-50 text-slate-900' : 'bg-black/50 text-white'
                                  )}
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <select
                                    aria-label="Welcome question category"
                                    value={item.category}
                                    onChange={(e) =>
                                      handleUpdateWelcomeDraft(item.id, {
                                        category: e.target.value,
                                      })
                                    }
                                    className={cn(
                                      'border rounded-xl px-3 py-1.5 text-xs outline-none',
                                      isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                                    )}
                                  >
                                    <option value="">Optional category...</option>
                                    {availableCategories.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {cat}
                                      </option>
                                    ))}
                                  </select>

                                  <select
                                    aria-label="Welcome question linked KB entry"
                                    value={item.linkedEntryId}
                                    onChange={(e) =>
                                      handleUpdateWelcomeDraft(item.id, {
                                        linkedEntryId: e.target.value,
                                      })
                                    }
                                    className={cn(
                                      'border rounded-xl px-3 py-1.5 text-xs outline-none',
                                      isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                                    )}
                                  >
                                    <option value="">Optional linked KB entry...</option>
                                    {kbEntries.map((entry) => (
                                      <option key={entry.id} value={entry.id}>
                                        {entry.title}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            ) : (
                              <div className="min-w-0 space-y-1">
                                <p className={cn('text-xs font-bold break-words', isLight ? 'text-slate-900' : 'text-white')}>
                                  {item.questionText}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span
                                    className={cn(
                                      'font-black uppercase px-2 py-0.5 rounded-full border',
                                      item.isActive
                                        ? isLight
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                        : isLight
                                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                                        : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                                    )}
                                  >
                                    {item.isActive ? 'Active' : 'Inactive'}
                                  </span>
                                  {item.category && (
                                    <span
                                      className={cn(
                                        'px-2 py-0.5 rounded-full',
                                        isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-white/70'
                                      )}
                                    >
                                      {item.category}
                                    </span>
                                  )}
                                  {item.linkedEntryId && (
                                    <span
                                      className={cn(
                                        'px-2 py-0.5 rounded-full border font-mono',
                                        isLight
                                          ? 'bg-slate-50 border-slate-200 text-slate-500'
                                          : 'bg-black/40 border-white/10 text-white/55'
                                      )}
                                    >
                                      KB: {item.linkedEntryId}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          {(canEditSupport || canDeleteSupport) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {canEditSupport && (
                                <>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveWelcomeItem(idx, -1)}
                                    className={cn(
                                      'p-1.5 rounded-lg disabled:opacity-30 cursor-pointer',
                                      isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                                    )}
                                    title="Move up"
                                  >
                                    <ArrowUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === welcomeDrafts.length - 1}
                                    onClick={() => handleMoveWelcomeItem(idx, 1)}
                                    className={cn(
                                      'p-1.5 rounded-lg disabled:opacity-30 cursor-pointer',
                                      isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                                    )}
                                    title="Move down"
                                  >
                                    <ArrowDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateWelcomeDraft(item.id, { isActive: !item.isActive })
                                    }
                                    className={cn(
                                      'px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase cursor-pointer border',
                                      item.isActive
                                        ? isLight
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                        : isLight
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    )}
                                  >
                                    {item.isActive ? 'Deactivate' : 'Activate'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingWelcomeId(isEditing ? null : item.id)
                                    }
                                    className={cn(
                                      'p-1.5 rounded-lg cursor-pointer',
                                      isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                                    )}
                                    title={isEditing ? 'Done editing' : 'Edit'}
                                  >
                                    <Edit3 size={13} />
                                  </button>
                                </>
                              )}
                              {canDeleteSupport && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteWelcomeDraft(item.id)}
                                  className={cn(
                                    'p-1.5 rounded-lg border cursor-pointer',
                                    isLight
                                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                                      : 'bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border-rose-500/20'
                                  )}
                                  title="Delete welcome question"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Customer Chatbot Live Welcome Screen Preview */}
            <div className="xl:col-span-5 space-y-3">
              <div
                className={cn(
                  'p-5 rounded-3xl border space-y-4',
                  isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-black/40 border-white/10'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#009e42] flex items-center gap-1.5">
                    <Eye size={13} /> Customer Welcome Preview
                  </span>
                  <span className={cn('text-[10px] font-mono', isLight ? 'text-slate-500' : 'text-white/50')}>
                    {counts.welcomeActive} active button{counts.welcomeActive === 1 ? '' : 's'}
                  </span>
                </div>

                <div
                  className={cn(
                    'p-4 rounded-2xl border space-y-3',
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0b0e14] border-white/10'
                  )}
                >
                  <div
                    className={cn(
                      'p-3.5 rounded-2xl rounded-tl-sm border text-xs leading-relaxed whitespace-pre-wrap',
                      isLight
                        ? 'bg-white border-slate-200 text-slate-800 shadow-2xs'
                        : 'bg-white/[0.04] border-white/10 text-slate-200'
                    )}
                  >
                    <div className="flex items-center gap-1.5 mb-1 font-bold text-[#009e42]">
                      <Bot size={14} />
                      <span>CGA AI Support</span>
                    </div>
                    Welcome to CGA Trades! Ask any question, we are here to assist and guide you properly.{'\n\n'}How can we help you today?
                  </div>

                  {welcomeDrafts.some((w) => w.isActive) ? (
                    <div className="flex flex-wrap gap-2">
                      {welcomeDrafts
                        .filter((w) => w.isActive)
                        .map((w) => (
                          <span
                            key={w.id}
                            className={cn(
                              'text-xs font-semibold px-3 py-2 rounded-xl border',
                              isLight
                                ? 'bg-white border-slate-200 text-slate-800 shadow-2xs'
                                : 'bg-white/5 border-white/15 text-slate-100'
                            )}
                          >
                            {w.questionText}
                          </span>
                        ))}
                    </div>
                  ) : (
                    <p className={cn('text-[11px] italic', isLight ? 'text-slate-400' : 'text-white/45')}>
                      0 active welcome buttons — customers can type any question directly into the chat box.
                    </p>
                  )}
                </div>

                {welcomeDirty && (
                  <p className={cn('text-[11px] font-semibold', isLight ? 'text-amber-700' : 'text-amber-300')}>
                    You have unpublished changes. Click “Publish Changes” to update the live customer chatbot.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 5: SUPPORT AGENT PROFILES & PHOTOS ================= */}
      {activeTab === 'agents' && (
        <div className="space-y-5" data-testid="support-agents-panel">
          <div
            className={cn(
              'flex flex-col lg:flex-row lg:items-center justify-between gap-4 border p-5 rounded-3xl',
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-white/5 border-white/10'
            )}
          >
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-[#009e42] flex items-center gap-2">
                <Users size={15} /> Support Agent Profiles & Avatars
              </h4>
              <p className={cn('text-xs', isLight ? 'text-slate-600' : 'text-white/70')}>
                Manage support representative names, roles, active status, and uploaded profile photographs. Assigning an agent dynamically updates the customer chatbot header and avatar in real time.
              </p>
            </div>

            {(canCreateSupport || canEditSupport) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSyncDefaultAgents}
                  disabled={isSyncingAgents}
                  className={cn(
                    'px-3.5 py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50',
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                      : 'bg-white/10 hover:bg-white/15 border-white/15 text-white'
                  )}
                >
                  <Database size={13} />
                  <span>{isSyncingAgents ? 'Syncing...' : 'Sync Default Agents'}</span>
                </button>

                {canCreateSupport && (
                  <button
                    type="button"
                    data-testid="add-agent-profile-btn"
                    onClick={openCreateAgentModal}
                    className="px-4 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Support Agent</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {managedAgentsList.length === 0 ? (
            <div
              className={cn(
                'p-14 text-center border border-dashed rounded-[32px]',
                isLight ? 'border-slate-300 bg-slate-50/70' : 'border-white/15 bg-white/[0.01]'
              )}
            >
              <Users className={cn('mx-auto mb-3', isLight ? 'text-slate-300' : 'text-white/15')} size={40} />
              <p className={cn('text-sm font-semibold', isLight ? 'text-slate-500' : 'text-white/55')}>
                No support agent profiles found yet. Add an agent or sync defaults to get started.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {managedAgentsList.map((agent) => (
                <div
                  key={agent.id}
                  data-testid={`agent-profile-card-${agent.id}`}
                  className={cn(
                    'p-5 rounded-3xl border flex flex-col justify-between gap-4 transition-colors',
                    agent.isActive !== false
                      ? isLight
                        ? 'bg-white border-slate-200 shadow-sm'
                        : 'bg-white/[0.04] border-white/15'
                      : isLight
                      ? 'bg-slate-50 border-slate-200 opacity-75'
                      : 'bg-white/[0.015] border-white/10 opacity-70'
                  )}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={cn(
                        'w-14 h-14 rounded-2xl overflow-hidden border flex items-center justify-center shrink-0',
                        isLight ? 'border-slate-200 bg-slate-100' : 'border-white/20 bg-white/10'
                      )}
                    >
                      {resolveAgentPhotoSrc(agent) ? (
                        <img
                          src={resolveAgentPhotoSrc(agent)}
                          alt={agent.displayName}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-base font-black text-[#009e42]">
                          {getCustomerInitials(agent.displayName)}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h5 className={cn('text-sm font-black truncate', isLight ? 'text-slate-900' : 'text-white')}>
                          {agent.displayName}
                        </h5>
                        <span
                          className={cn(
                            'text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border',
                            agent.isActive !== false
                              ? isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : isLight
                              ? 'bg-slate-100 text-slate-700 border-slate-300'
                              : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                          )}
                        >
                          {agent.isActive !== false ? 'Active' : 'Inactive'}
                        </span>
                      </div>

                      <p className={cn('text-xs truncate', isLight ? 'text-slate-600' : 'text-white/70')}>
                        {agent.roleTitle || 'Customer Support Specialist'}
                      </p>

                      <p className={cn('text-[10px] uppercase tracking-wider font-bold', isLight ? 'text-slate-500' : 'text-white/45')}>
                        {agent.gender || 'neutral'} •{' '}
                        {resolveAgentPhotoSrc(agent) ? 'Custom Photo Uploaded' : 'Initials Avatar'}
                      </p>
                    </div>
                  </div>

                  {(canEditSupport || canDeleteSupport) && (
                    <div className={cn('flex flex-wrap items-center justify-between gap-2 pt-3 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
                      {canEditSupport ? (
                        <button
                          type="button"
                          onClick={() => handleToggleAgentActive(agent)}
                          className={cn(
                            'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider cursor-pointer border',
                            agent.isActive !== false
                              ? isLight
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : isLight
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          )}
                        >
                          {agent.isActive !== false ? 'Deactivate' : 'Activate'}
                        </button>
                      ) : <span />}

                      <div className="flex items-center gap-1.5">
                        {canEditSupport && (
                          <button
                            type="button"
                            onClick={() => openEditAgentModal(agent)}
                            className={cn(
                              'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border',
                              isLight
                                ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800'
                                : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                            )}
                          >
                            <Camera size={12} />
                            <span>Edit / Photo</span>
                          </button>
                        )}

                        {canDeleteSupport && (pendingDeleteAgentId === agent.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteAgentProfile(agent)}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-[#ffffff] text-[10px] font-black uppercase cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteAgentId(null)}
                              className={cn(
                                'px-2 py-1.5 rounded-xl text-[10px] cursor-pointer',
                                isLight ? 'bg-slate-200 text-slate-700' : 'bg-white/10 text-white/75'
                              )}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteAgentId(agent.id)}
                            className={cn(
                              'p-1.5 rounded-xl border cursor-pointer',
                              isLight
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                                : 'bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border-rose-500/20'
                            )}
                            title="Delete agent profile"
                          >
                            <Trash2 size={13} />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SUPPORT AGENT CREATE / EDIT MODAL ================= */}
      {isAgentModalOpen && (
        <div
          className={cn(
            'fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto',
            isLight ? 'bg-slate-900/45' : 'bg-black/75'
          )}
        >
          <form
            onSubmit={handleSaveAgentProfile}
            className={cn(
              'w-full max-w-lg border rounded-[28px] p-6 space-y-4 shadow-2xl my-auto',
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0e1118] border-white/15 text-white'
            )}
          >
            <div className={cn('flex items-center justify-between gap-3 border-b pb-3', isLight ? 'border-slate-200' : 'border-white/10')}>
              <h4 className="text-sm font-black uppercase tracking-wider text-[#009e42] flex items-center gap-2">
                <Users size={15} />
                <span>{agentForm.id ? 'Edit Support Agent Profile' : 'Add Support Agent'}</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsAgentModalOpen(false)}
                className={cn(
                  'p-2 rounded-xl cursor-pointer',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                )}
              >
                <X size={16} />
              </button>
            </div>

            {/* Profile Photo Upload & Preview */}
            <div
              className={cn(
                'p-4 rounded-2xl border flex flex-col sm:flex-row items-center gap-4',
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/40 border-white/10'
              )}
            >
              <div
                className={cn(
                  'w-20 h-20 rounded-2xl overflow-hidden border flex items-center justify-center shrink-0',
                  isLight ? 'border-slate-200 bg-white' : 'border-white/20 bg-white/10'
                )}
              >
                {agentPendingPhoto?.dataUrl ? (
                  <img
                    src={agentPendingPhoto.dataUrl}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                ) : !agentRemoveExistingPhoto && resolveAgentPhotoSrc(agentForm) ? (
                  <img
                    src={resolveAgentPhotoSrc(agentForm)}
                    alt={agentForm.displayName || 'Agent'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <ImageIcon size={26} className={isLight ? 'text-slate-300' : 'text-white/35'} />
                )}
              </div>

              <div className="flex-1 space-y-2 text-center sm:text-left">
                <p className={cn('text-xs font-bold', isLight ? 'text-slate-900' : 'text-white')}>
                  Agent Profile Photograph
                </p>
                <p className={cn('text-[11px]', isLight ? 'text-slate-600' : 'text-white/55')}>
                  Accepts JPG, PNG, or WebP. Automatically compressed to a lightweight Base64 WebP/JPEG image and saved directly in Firestore for instant live chat avatars.
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <label
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 cursor-pointer border',
                      isProcessingAgentPhoto && 'opacity-60 pointer-events-none',
                      isLight
                        ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-800'
                        : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                    )}
                  >
                    <Upload size={12} />
                    <span>
                      {isProcessingAgentPhoto
                        ? 'Optimizing...'
                        : agentPendingPhoto?.dataUrl || (!agentRemoveExistingPhoto && resolveAgentPhotoSrc(agentForm))
                        ? 'Replace Photo'
                        : 'Upload Photo'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={isProcessingAgentPhoto || isSavingAgent}
                      onChange={handleAgentPhotoSelect}
                      className="hidden"
                    />
                  </label>

                  {(agentPendingPhoto?.dataUrl || (!agentRemoveExistingPhoto && resolveAgentPhotoSrc(agentForm))) && (
                    <button
                      type="button"
                      disabled={isProcessingAgentPhoto || isSavingAgent}
                      onClick={() => {
                        setAgentPendingPhoto(null);
                        setAgentRemoveExistingPhoto(true);
                        setAgentPhotoError(null);
                      }}
                      className={cn(
                        'px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer disabled:opacity-50',
                        isLight
                          ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                          : 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/30 text-rose-300'
                      )}
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            {agentPhotoError && (
              <div
                className={cn(
                  'px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2',
                  isLight
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                )}
              >
                <span>{agentPhotoError}</span>
                <button
                  type="button"
                  onClick={() => setAgentPhotoError(null)}
                  className="opacity-80 hover:opacity-100 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Display Name *
                </label>
                <input
                  type="text"
                  required
                  value={agentForm.displayName}
                  onChange={(e) =>
                    setAgentForm((prev) => ({ ...prev, displayName: e.target.value }))
                  }
                  placeholder="e.g. Sarah"
                  className={cn(
                    'w-full border rounded-xl px-3.5 py-2.5 text-[16px] lg:text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Group / Gender
                </label>
                <select
                  aria-label="Agent Gender Group"
                  value={agentForm.gender}
                  onChange={(e) =>
                    setAgentForm((prev) => ({
                      ...prev,
                      gender: e.target.value as 'female' | 'male' | 'neutral',
                    }))
                  }
                  className={cn(
                    'w-full border rounded-xl px-3 py-2.5 text-[16px] lg:text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                >
                  <option value="female">Female Agent</option>
                  <option value="male">Male Agent</option>
                  <option value="neutral">Neutral / Specialist</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                Role Title
              </label>
              <input
                type="text"
                value={agentForm.roleTitle}
                onChange={(e) =>
                  setAgentForm((prev) => ({ ...prev, roleTitle: e.target.value }))
                }
                placeholder="e.g. Senior Support Specialist"
                className={cn(
                  'w-full border rounded-xl px-3.5 py-2.5 text-[16px] lg:text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              />
            </div>

            <label className={cn('flex items-center gap-2 text-xs cursor-pointer', isLight ? 'text-slate-800' : 'text-white')}>
              <input
                type="checkbox"
                checked={agentForm.isActive}
                onChange={(e) =>
                  setAgentForm((prev) => ({ ...prev, isActive: e.target.checked }))
                }
                className="accent-[#009e42]"
              />
              <span>Active (available for customer live-support assignment)</span>
            </label>

            <div className={cn('flex items-center justify-end gap-2.5 pt-3 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
              <button
                type="button"
                onClick={() => setIsAgentModalOpen(false)}
                className={cn(
                  'px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                )}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingAgent || isProcessingAgentPhoto || !agentForm.displayName.trim()}
                className="px-5 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-50 text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                {isProcessingAgentPhoto
                  ? 'Optimizing Photo...'
                  : isSavingAgent
                  ? 'Saving...'
                  : 'Save Agent Profile'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= KB CREATE / EDIT MODAL ================= */}
      {isKbEditorOpen && (
        <div
          className={cn(
            'fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto',
            isLight ? 'bg-slate-900/45' : 'bg-black/75'
          )}
        >
          <form
            onSubmit={handleSaveKbEntry}
            className={cn(
              'w-full max-w-2xl border rounded-[28px] p-6 space-y-4 shadow-2xl my-auto max-h-[90vh] overflow-y-auto',
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0e1118] border-white/15 text-white'
            )}
          >
            <div className={cn('flex items-center justify-between gap-3 border-b pb-3', isLight ? 'border-slate-200' : 'border-white/10')}>
              <h4 className="text-sm font-black uppercase tracking-wider text-[#009e42]">
                {kbForm.id ? 'Edit Knowledge Base Q&A' : 'Create Knowledge Base Q&A'}
              </h4>
              <button
                type="button"
                onClick={() => setIsKbEditorOpen(false)}
                className={cn(
                  'p-2 rounded-xl cursor-pointer',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                )}
              >
                <X size={16} />
              </button>
            </div>

            {kbDuplicateMatches.length > 0 && (
              <div
                className={cn(
                  'p-3.5 rounded-2xl border text-xs space-y-1',
                  isLight
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                )}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle size={14} className={isLight ? 'text-amber-600 shrink-0' : 'text-amber-400 shrink-0'} />
                  <span>Possible duplicate entry already exists in Knowledge Base:</span>
                </div>
                {kbDuplicateMatches.slice(0, 3).map((dup) => (
                  <p key={dup.id} className={cn('text-[11px] pl-5', isLight ? 'text-amber-800' : 'text-amber-100/85')}>
                    • {dup.title} ({dup.category} • {getEffectiveKbStatus(dup)})
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                Question / Title *
              </label>
              <input
                type="text"
                required
                value={kbForm.title}
                onChange={(e) => setKbForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g. What are the benefits of CGA Trades?"
                className={cn(
                  'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Category *
                </label>
                <select
                  aria-label="Knowledge Base Category"
                  value={kbForm.category}
                  onChange={(e) => setKbForm((prev) => ({ ...prev, category: e.target.value }))}
                  className={cn(
                    'w-full border rounded-xl px-3 py-2.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Publication Status
                </label>
                <select
                  aria-label="Publication Status"
                  value={kbForm.publicationStatus}
                  onChange={(e) =>
                    setKbForm((prev) => ({
                      ...prev,
                      publicationStatus: e.target.value as SupportKnowledgePublicationStatus,
                    }))
                  }
                  className={cn(
                    'w-full border rounded-xl px-3 py-2.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                >
                  <option value="published">Published (Live in Chatbot)</option>
                  <option value="draft">Draft (Not Visible to Customers)</option>
                  <option value="unpublished">Unpublished (Hidden)</option>
                  <option value="archived">Archived (Hidden)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Dynamic Account Context
                </label>
                <select
                  aria-label="Dynamic Account Context"
                  value={kbForm.dynamicContextType}
                  onChange={(e) =>
                    setKbForm((prev) => ({
                      ...prev,
                      dynamicContextType: e.target.value as SupportDynamicContextType,
                    }))
                  }
                  className={cn(
                    'w-full border rounded-xl px-3 py-2.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                >
                  <option value="none">Static Approved Answer Only</option>
                  <option value="regional_limits">Append Account Plan Limits</option>
                  <option value="regional_deposits">Append Regional Deposit Methods</option>
                  <option value="regional_withdrawal_schedule">Append Withdrawal Portal Status</option>
                  <option value="account_verification">Append Verification Status</option>
                </select>
              </div>
            </div>

            {/* Interactive Alternative Questions */}
            <div className="space-y-2">
              <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                Alternative Questions ({kbForm.alternativeQuestions.length})
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={kbForm.altInput}
                  onChange={(e) => setKbForm((prev) => ({ ...prev, altInput: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddKbAlternativeQuestion();
                    }
                  }}
                  placeholder="Add an alternative phrasing customers might ask..."
                  className={cn(
                    'flex-1 border rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                />
                <button
                  type="button"
                  onClick={handleAddKbAlternativeQuestion}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-[11px] font-bold cursor-pointer shrink-0 border',
                    isLight ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800' : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                  )}
                >
                  Add
                </button>
              </div>

              {kbForm.alternativeQuestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {kbForm.alternativeQuestions.map((altQ, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs',
                        isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-white/5 border-white/15 text-white/85'
                      )}
                    >
                      <span>{altQ}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveKbAlternativeQuestion(idx)}
                        className="opacity-60 hover:text-rose-500 cursor-pointer"
                        aria-label={`Remove ${altQ}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                Keywords (comma-separated)
              </label>
              <input
                type="text"
                value={kbForm.keywordsText}
                onChange={(e) => setKbForm((prev) => ({ ...prev, keywordsText: e.target.value }))}
                placeholder="benefits, advantage, features, bonus"
                className={cn(
                  'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Approved Customer Answer *
                </label>
                <button
                  type="button"
                  onClick={() => setKbForm((prev) => ({ ...prev, showPreview: !prev.showPreview }))}
                  className="text-[10px] font-black uppercase tracking-wider text-[#009e42] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Eye size={11} />
                  <span>{kbForm.showPreview ? 'Hide Preview' : 'Preview Customer Answer'}</span>
                </button>
              </div>
              <textarea
                required
                rows={6}
                value={kbForm.answer}
                onChange={(e) => setKbForm((prev) => ({ ...prev, answer: e.target.value }))}
                placeholder="Write the exact administrator-approved response shown to customers..."
                className={cn(
                  'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              />
            </div>

            {/* Contextual Follow-Up Relationships */}
            <div
              className={cn(
                'p-3.5 rounded-2xl border space-y-3',
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/35 border-white/10'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={cn('text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5', isLight ? 'text-sky-700' : 'text-sky-300')}>
                  <Sparkles size={11} /> Suggested Follow-Up Questions ({kbForm.followUpEntryIds.length + kbForm.followUpQuestions.length}/12)
                </span>
                <span className={cn('text-[10px]', isLight ? 'text-slate-500' : 'text-white/45')}>
                  Chatbot shows 3–6 published suggestions
                </span>
              </div>

              <select
                aria-label="Add Linked Follow-Up KB Entry"
                value=""
                onChange={(e) => {
                  if (e.target.value) handleToggleKbFollowUpId(e.target.value);
                }}
                className={cn(
                  'w-full border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-black/50 border-white/15 text-white'
                )}
              >
                <option value="">+ Link an existing KB entry as follow-up...</option>
                {kbEntries
                  .filter(
                    (entry) =>
                      entry.id !== kbForm.id &&
                      getEffectiveKbStatus(entry) === 'published' &&
                      !kbForm.followUpEntryIds.includes(entry.id)
                  )
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      [{entry.category}] {entry.title}
                    </option>
                  ))}
              </select>

              {kbForm.followUpEntryIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {kbForm.followUpEntryIds.map((fid) => {
                    const target = kbEntries.find((e) => e.id === fid);
                    return (
                      <span
                        key={fid}
                        className={cn(
                          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px]',
                          isLight
                            ? 'bg-sky-50 border-sky-200 text-sky-800'
                            : 'bg-sky-500/15 border-sky-500/30 text-sky-200'
                        )}
                      >
                        <span>{target ? target.title : fid}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleKbFollowUpId(fid)}
                          className="opacity-70 hover:text-rose-500 cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={kbForm.followUpInput}
                  onChange={(e) => setKbForm((prev) => ({ ...prev, followUpInput: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddKbCustomFollowUp();
                    }
                  }}
                  placeholder="Optional custom follow-up chip text..."
                  className={cn(
                    'flex-1 border rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-black/50 border-white/15 text-white'
                  )}
                />
                <button
                  type="button"
                  onClick={handleAddKbCustomFollowUp}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer border',
                    isLight ? 'bg-slate-200 hover:bg-slate-300 border-slate-200 text-slate-800' : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                  )}
                >
                  Add
                </button>
              </div>

              {kbForm.followUpQuestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {kbForm.followUpQuestions.map((fq, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px]',
                        isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-white/5 border-white/15 text-white/85'
                      )}
                    >
                      <span>{fq}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveKbCustomFollowUp(idx)}
                        className="opacity-60 hover:text-rose-500 cursor-pointer"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {kbForm.showPreview && (
              <div
                className={cn(
                  'p-4 rounded-2xl border space-y-2.5',
                  isLight ? 'bg-emerald-50/50 border-emerald-200' : 'bg-[#070a0f] border-emerald-500/30'
                )}
              >
                <div className={cn('flex items-center justify-between text-[10px] font-black uppercase tracking-wider', isLight ? 'text-[#008a39]' : 'text-emerald-400')}>
                  <span>Live Customer Answer Preview</span>
                  <span>CGA AI Support</span>
                </div>
                <div
                  className={cn(
                    'p-3.5 rounded-2xl rounded-tl-sm border text-xs leading-relaxed',
                    isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-white/5 border-white/10 text-slate-200'
                  )}
                >
                  {renderFormattedPreviewAnswer(kbForm.answer, isLight)}
                </div>
                {(kbForm.followUpEntryIds.length > 0 || kbForm.followUpQuestions.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {kbForm.followUpEntryIds.slice(0, 6).map((fid) => {
                      const entry = kbEntries.find((e) => e.id === fid);
                      if (!entry) return null;
                      return (
                        <span
                          key={fid}
                          className={cn(
                            'text-[11px] px-2.5 py-1 rounded-xl border',
                            isLight
                              ? 'bg-emerald-50 border-emerald-200 text-[#008a39]'
                              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          )}
                        >
                          {entry.title}
                        </span>
                      );
                    })}
                    {kbForm.followUpQuestions.slice(0, 4).map((q, idx) => (
                      <span
                        key={`pq-${idx}`}
                        className={cn(
                          'text-[11px] px-2.5 py-1 rounded-xl border',
                          isLight
                            ? 'bg-emerald-50 border-emerald-200 text-[#008a39]'
                            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        )}
                      >
                        {q}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className={cn('flex items-center gap-2 text-xs cursor-pointer', isLight ? 'text-slate-800' : 'text-white')}>
                <input
                  type="checkbox"
                  checked={kbForm.triggersLiveSupport}
                  onChange={(e) =>
                    setKbForm((prev) => ({ ...prev, triggersLiveSupport: e.target.checked }))
                  }
                  className="accent-[#009e42]"
                />
                <span>Trigger Live Support Queue on match</span>
              </label>
            </div>

            <div className={cn('flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
              <button
                type="button"
                onClick={() => setIsKbEditorOpen(false)}
                className={cn(
                  'px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingKb}
                onClick={() => persistKbForm('draft')}
                className={cn(
                  'px-4 py-2.5 rounded-xl border text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50',
                  isLight
                    ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                    : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/30 text-amber-200'
                )}
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={isSavingKb}
                onClick={() => persistKbForm('published')}
                className="px-5 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-50 text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                {isSavingKb ? 'Saving...' : 'Publish to Chatbot'}
              </button>
              {kbForm.publicationStatus !== 'published' && kbForm.publicationStatus !== 'draft' && (
                <button
                  type="submit"
                  disabled={isSavingKb}
                  className={cn(
                    'px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50',
                    isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/15 hover:bg-white/25 text-white'
                  )}
                >
                  Save as {kbForm.publicationStatus}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* ================= UNANSWERED QUESTION REVIEW & PUBLISH MODAL ================= */}
      {uqReview && (
        <div
          className={cn(
            'fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto',
            isLight ? 'bg-slate-900/45' : 'bg-black/75'
          )}
        >
          <div
            className={cn(
              'w-full max-w-2xl border rounded-[28px] p-6 space-y-4 shadow-2xl my-auto max-h-[90vh] overflow-y-auto',
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0e1118] border-white/15 text-white'
            )}
          >
            <div className={cn('flex items-center justify-between gap-3 border-b pb-3', isLight ? 'border-slate-200' : 'border-white/10')}>
              <div>
                <h4 className="text-sm font-black uppercase tracking-wider text-[#009e42]">
                  Review & Answer Unanswered Question
                </h4>
                <p className={cn('text-[11px] mt-0.5', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Asked {Math.max(1, Number(uqReview.item.occurrenceCount || 1))}x • Status:{' '}
                  {formatUnansweredStatusLabel(normalizeUnansweredStatus(uqReview.item.status))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUqReview(null)}
                className={cn(
                  'p-2 rounded-xl cursor-pointer',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                )}
              >
                <X size={16} />
              </button>
            </div>

            <div
              className={cn(
                'p-3.5 rounded-2xl border space-y-1.5',
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/40 border-white/10'
              )}
            >
              <span className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/50')}>
                Original Customer Question
              </span>
              <p className={cn('text-sm font-bold', isLight ? 'text-slate-900' : 'text-white')}>
                “{uqReview.item.questionText}”
              </p>
            </div>

            {uqDuplicateKbMatches.length > 0 && (
              <div
                className={cn(
                  'p-4 rounded-2xl border space-y-2.5 text-xs',
                  isLight ? 'bg-amber-50 border-amber-200' : 'bg-amber-500/10 border-amber-500/30'
                )}
              >
                <div className={cn('flex items-center gap-1.5 font-bold', isLight ? 'text-amber-900' : 'text-amber-200')}>
                  <AlertTriangle size={15} className={isLight ? 'text-amber-600 shrink-0' : 'text-amber-400 shrink-0'} />
                  <span>
                    Equivalent Knowledge Base Entry Detected ({uqDuplicateKbMatches.length})
                  </span>
                </div>
                <p className={cn('text-[11px]', isLight ? 'text-amber-800' : 'text-amber-100/80')}>
                  You can merge these phrasings and update the existing KB entry instead of creating a duplicate.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setUqReview((prev) =>
                        prev
                          ? {
                              ...prev,
                              publishTargetMode: 'update_existing',
                              targetExistingEntryId:
                                prev.targetExistingEntryId || uqDuplicateKbMatches[0].id,
                            }
                          : null
                      )
                    }
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer border',
                      uqReview.publishTargetMode === 'update_existing'
                        ? 'bg-amber-400 text-black border-amber-300'
                        : isLight
                        ? 'bg-white text-amber-800 border-amber-300'
                        : 'bg-black/40 text-amber-200 border-amber-500/30'
                    )}
                  >
                    Update & Merge into Existing KB
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setUqReview((prev) =>
                        prev ? { ...prev, publishTargetMode: 'create_new' } : null
                      )
                    }
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer border',
                      uqReview.publishTargetMode === 'create_new'
                        ? isLight
                          ? 'bg-slate-900 text-[#ffffff] border-slate-900'
                          : 'bg-white text-black border-white'
                        : isLight
                        ? 'bg-white text-slate-700 border-slate-200'
                        : 'bg-black/40 text-white/80 border-white/15'
                    )}
                  >
                    Create Separate KB Entry
                  </button>
                </div>
                {uqReview.publishTargetMode === 'update_existing' && (
                  <select
                    aria-label="Target Existing Knowledge Base Entry"
                    value={uqReview.targetExistingEntryId}
                    onChange={(e) =>
                      setUqReview((prev) =>
                        prev ? { ...prev, targetExistingEntryId: e.target.value } : null
                      )
                    }
                    className={cn(
                      'w-full border rounded-xl px-3 py-2 text-xs outline-none',
                      isLight ? 'bg-white border-amber-300 text-slate-900' : 'bg-black/50 border-amber-500/30 text-white'
                    )}
                  >
                    {uqDuplicateKbMatches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title} ({m.category})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Primary Question Title
                </label>
                <input
                  type="text"
                  value={uqReview.title}
                  onChange={(e) =>
                    setUqReview((prev) => (prev ? { ...prev, title: e.target.value } : null))
                  }
                  className={cn(
                    'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                />
              </div>

              <div className="space-y-1.5">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Category
                </label>
                <select
                  aria-label="Unanswered Question Category"
                  value={uqReview.category}
                  onChange={(e) =>
                    setUqReview((prev) => (prev ? { ...prev, category: e.target.value } : null))
                  }
                  className={cn(
                    'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                Alternative Phrasings ({uqReview.alternativeQuestions.length})
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={uqReview.altInput}
                  onChange={(e) =>
                    setUqReview((prev) => (prev ? { ...prev, altInput: e.target.value } : null))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddUqAlternative();
                    }
                  }}
                  placeholder="Add another way customers ask this..."
                  className={cn(
                    'flex-1 border rounded-xl px-3.5 py-2 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                  )}
                />
                <button
                  type="button"
                  onClick={handleAddUqAlternative}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-[11px] font-bold cursor-pointer shrink-0 border',
                    isLight ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-800' : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                  )}
                >
                  Add
                </button>
              </div>
              {uqReview.alternativeQuestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {uqReview.alternativeQuestions.map((alt, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs',
                        isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-white/5 border-white/15 text-white/85'
                      )}
                    >
                      <span>{alt}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveUqAlternative(idx)}
                        className="opacity-60 hover:text-rose-500 cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                Keywords (comma-separated)
              </label>
              <input
                type="text"
                value={uqReview.keywordsText}
                onChange={(e) =>
                  setUqReview((prev) => (prev ? { ...prev, keywordsText: e.target.value } : null))
                }
                className={cn(
                  'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className={cn('text-[10px] font-black uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-white/60')}>
                  Admin-Written Answer *
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setUqReview((prev) =>
                      prev ? { ...prev, showPreview: !prev.showPreview } : null
                    )
                  }
                  className="text-[10px] font-black uppercase tracking-wider text-[#009e42] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Eye size={11} />
                  <span>{uqReview.showPreview ? 'Hide Preview' : 'Preview Answer'}</span>
                </button>
              </div>
              <textarea
                rows={5}
                value={uqReview.answer}
                onChange={(e) =>
                  setUqReview((prev) => (prev ? { ...prev, answer: e.target.value } : null))
                }
                placeholder="Write a draft or final approved answer for customers..."
                className={cn(
                  'w-full border rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                )}
              />
            </div>

            {/* Contextual Follow-Up Relationships for Unanswered Publish */}
            <div
              className={cn(
                'p-3.5 rounded-2xl border space-y-2.5',
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/35 border-white/10'
              )}
            >
              <span className={cn('text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5', isLight ? 'text-sky-700' : 'text-sky-300')}>
                <Sparkles size={11} /> Suggested Follow-Up Questions ({uqReview.followUpEntryIds.length + uqReview.followUpQuestions.length}/12)
              </span>

              <select
                aria-label="Add Linked Follow-Up KB Entry for Answer"
                value=""
                onChange={(e) => {
                  if (e.target.value) handleToggleUqFollowUpId(e.target.value);
                }}
                className={cn(
                  'w-full border rounded-xl px-3 py-2 text-xs outline-none focus:border-[#009e42]',
                  isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-black/50 border-white/15 text-white'
                )}
              >
                <option value="">+ Link an existing KB entry as follow-up...</option>
                {kbEntries
                  .filter(
                    (entry) =>
                      getEffectiveKbStatus(entry) === 'published' &&
                      !uqReview.followUpEntryIds.includes(entry.id)
                  )
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      [{entry.category}] {entry.title}
                    </option>
                  ))}
              </select>

              {uqReview.followUpEntryIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {uqReview.followUpEntryIds.map((fid) => {
                    const target = kbEntries.find((e) => e.id === fid);
                    return (
                      <span
                        key={fid}
                        className={cn(
                          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px]',
                          isLight
                            ? 'bg-sky-50 border-sky-200 text-sky-800'
                            : 'bg-sky-500/15 border-sky-500/30 text-sky-200'
                        )}
                      >
                        <span>{target ? target.title : fid}</span>
                        <button
                          type="button"
                          onClick={() => handleToggleUqFollowUpId(fid)}
                          className="opacity-70 hover:text-rose-500 cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={uqReview.followUpInput}
                  onChange={(e) =>
                    setUqReview((prev) =>
                      prev ? { ...prev, followUpInput: e.target.value } : null
                    )
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddUqCustomFollowUp();
                    }
                  }}
                  placeholder="Optional custom follow-up chip text..."
                  className={cn(
                    'flex-1 border rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[#009e42]',
                    isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-black/50 border-white/15 text-white'
                  )}
                />
                <button
                  type="button"
                  onClick={handleAddUqCustomFollowUp}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer border',
                    isLight ? 'bg-slate-200 hover:bg-slate-300 border-slate-200 text-slate-800' : 'bg-white/10 hover:bg-white/20 border-transparent text-white'
                  )}
                >
                  Add
                </button>
              </div>

              {uqReview.followUpQuestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {uqReview.followUpQuestions.map((fq, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px]',
                        isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-white/5 border-white/15 text-white/85'
                      )}
                    >
                      <span>{fq}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveUqCustomFollowUp(idx)}
                        className="opacity-60 hover:text-rose-500 cursor-pointer"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {uqReview.showPreview && (
              <div
                className={cn(
                  'p-4 rounded-2xl border space-y-2.5',
                  isLight ? 'bg-emerald-50/50 border-emerald-200' : 'bg-[#070a0f] border-emerald-500/30'
                )}
              >
                <div className={cn('flex items-center justify-between text-[10px] font-black uppercase tracking-wider', isLight ? 'text-[#008a39]' : 'text-emerald-400')}>
                  <span>Live Customer Answer Preview</span>
                  <span>CGA AI Support</span>
                </div>
                <div
                  className={cn(
                    'p-3.5 rounded-2xl rounded-tl-sm border text-xs leading-relaxed',
                    isLight ? 'bg-white border-slate-200 text-slate-800' : 'bg-white/5 border-white/10 text-slate-200'
                  )}
                >
                  {renderFormattedPreviewAnswer(uqReview.answer, isLight)}
                </div>
              </div>
            )}

            <div className={cn('flex flex-wrap items-center justify-between gap-2 pt-3 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingUqReview}
                  onClick={() => handleSaveUqDraftOrStatus('under_review')}
                  className={cn(
                    'px-3 py-2 rounded-xl border text-[11px] font-black uppercase cursor-pointer',
                    isLight
                      ? 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
                      : 'bg-blue-500/15 hover:bg-blue-500/25 border-blue-500/30 text-blue-300'
                  )}
                >
                  Under Review
                </button>
                <button
                  type="button"
                  disabled={isSavingUqReview}
                  onClick={() => handleSaveUqDraftOrStatus('archived')}
                  className={cn(
                    'px-3 py-2 rounded-xl text-[11px] font-black uppercase cursor-pointer',
                    isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white/80'
                  )}
                >
                  Archive
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingUqReview}
                  onClick={() => handleSaveUqDraftOrStatus('answer_drafted')}
                  className={cn(
                    'px-4 py-2 rounded-xl border text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50',
                    isLight
                      ? 'bg-purple-50 hover:bg-purple-100 border-purple-200 text-purple-700'
                      : 'bg-purple-500/20 hover:bg-purple-500/30 border-purple-500/30 text-purple-200'
                  )}
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={isSavingUqReview || !uqReview.answer.trim() || !uqReview.title.trim()}
                  onClick={handlePublishUqAnswer}
                  className="px-5 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-40 text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  {isSavingUqReview ? 'Publishing...' : 'Publish Answer to Chatbot'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= ADMIN ATTACHMENT LIGHTBOX MODAL ================= */}
      {adminLightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setAdminLightboxImage(null)}
          className={cn(
            'fixed inset-0 z-50 backdrop-blur-md flex items-center justify-center p-4 sm:p-8',
            isLight ? 'bg-slate-900/60' : 'bg-black/85'
          )}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'relative max-w-4xl max-h-[90vh] flex flex-col border rounded-3xl overflow-hidden shadow-2xl',
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0d1118] border-white/15 text-white'
            )}
          >
            <div className={cn('px-4 py-3 border-b flex items-center justify-between gap-4', isLight ? 'border-slate-200' : 'border-white/10')}>
              <div className="min-w-0">
                <p className={cn('text-xs font-bold truncate', isLight ? 'text-slate-900' : 'text-white')}>
                  {adminLightboxImage.fileName || 'Support Image Attachment'}
                </p>
                {adminLightboxImage.mimeType && (
                  <p className={cn('text-[10px] uppercase font-mono', isLight ? 'text-slate-500' : 'text-white/50')}>
                    {adminLightboxImage.mimeType}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAdminLightboxImage(null)}
                className={cn(
                  'p-2 rounded-xl cursor-pointer',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 text-white'
                )}
                aria-label="Close image preview"
              >
                <X size={16} />
              </button>
            </div>
            <div className={cn('p-4 flex items-center justify-center overflow-auto', isLight ? 'bg-slate-100' : 'bg-black')}>
              <img
                src={adminLightboxImage.url}
                alt={adminLightboxImage.fileName || 'Support Image'}
                className="max-h-[75vh] w-auto object-contain rounded-xl"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}

      {/* ================= SOFT-DELETE CHAT CONFIRMATION MODAL ================= */}
      {pendingDeleteTicket && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="admin-delete-chat-modal"
          onClick={() => !isDeletingTicket && setPendingDeleteTicket(null)}
          className={cn(
            'fixed inset-0 z-[200] backdrop-blur-sm flex items-center justify-center p-4',
            isLight ? 'bg-slate-900/50' : 'bg-black/80'
          )}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full max-w-md rounded-3xl border p-6 shadow-2xl space-y-4',
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0d1118] border-white/15 text-white'
            )}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0 text-rose-500">
                <Trash2 size={18} />
              </div>
              <div className="space-y-1 min-w-0">
                <h4 className="text-sm font-black uppercase tracking-wider text-rose-500">
                  Delete Support Conversation?
                </h4>
                <p className={cn('text-xs leading-relaxed', isLight ? 'text-slate-600' : 'text-white/70')}>
                  This removes the conversation from active admin support lists and restricts the customer from viewing messages or sending replies while preserving audit records in the database.
                </p>
              </div>
            </div>

            <div className={cn('flex items-center justify-end gap-2 pt-2 border-t', isLight ? 'border-slate-200' : 'border-white/10')}>
              <button
                type="button"
                disabled={isDeletingTicket}
                onClick={() => setPendingDeleteTicket(null)}
                className={cn(
                  'px-4 py-2 rounded-xl text-xs font-bold cursor-pointer border',
                  isLight ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700' : 'bg-white/10 hover:bg-white/20 border-white/10 text-white'
                )}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingTicket}
                data-testid="confirm-delete-chat-btn"
                onClick={handleConfirmDeleteTicket}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                {isDeletingTicket ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
