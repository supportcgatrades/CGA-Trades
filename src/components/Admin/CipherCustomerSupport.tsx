import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Bot,
  Building2,
  CheckCircle,
  Clock,
  Database,
  Edit3,
  Eye,
  FileText,
  Headset,
  HelpCircle,
  Link2,
  MessageSquare,
  Plus,
  Power,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  User,
  UserCheck,
  X,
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
import { toast } from 'sonner';
import { auth, db } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import {
  buildSupportMessageDoc,
  sanitizeFirestoreData,
} from '../../utils/firestoreSupportUtils';
import {
  DEFAULT_SUPPORT_KB_ENTRIES,
  DEFAULT_WELCOME_QUESTIONS,
  SUPPORT_KB_CATEGORIES,
  SupportDynamicContextType,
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
  'Sarah',
] as const;

export const MALE_SUPPORT_AGENTS = [
  'Daniel',
  'James',
  'Michael',
  'David',
  'Ethan',
  'Benjamin',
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

type SupportDeskTab = 'tickets' | 'unanswered' | 'knowledge_base' | 'welcome_questions';
type SupportFilterType =
  | 'all'
  | 'bank_transfer'
  | 'queued'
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
  dynamicContextType: SupportDynamicContextType;
  triggersLiveSupport: boolean;
  publishTargetMode: 'create_new' | 'update_existing';
  targetExistingEntryId: string;
}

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
}: CipherCustomerSupportProps) {
  const [activeTab, setActiveTab] = useState<SupportDeskTab>('tickets');

  // --- LIVE TICKET STATES ---
  const [filter, setFilter] = useState<SupportFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [transcript, setTranscript] = useState<any[]>([]);
  const [replyText, setReplyText] = useState('');
  const [selectedAgentOption, setSelectedAgentOption] = useState<string>('');
  const [customAgentName, setCustomAgentName] = useState<string>('');
  const [isAssigningAgent, setIsAssigningAgent] = useState(false);
  const [isSendingReply, setIsSendingReply] = useState(false);

  // --- KNOWLEDGE BASE STATES ---
  const [kbEntries, setKbEntries] = useState<SupportKnowledgeEntry[]>([]);
  const [kbLoaded, setKbLoaded] = useState(false);
  const [kbMetaSeeded, setKbMetaSeeded] = useState<boolean | null>(null);
  const [kbSearch, setKbSearch] = useState('');
  const [kbCategoryFilter, setKbCategoryFilter] = useState<string>('all');
  const [kbStatusFilter, setKbStatusFilter] = useState<'all' | SupportKnowledgePublicationStatus>('all');
  const [isKbEditorOpen, setIsKbEditorOpen] = useState(false);
  const [kbForm, setKbForm] = useState<KbFormState>(EMPTY_KB_FORM);
  const [isSavingKb, setIsSavingKb] = useState(false);
  const [isSyncingDefaults, setIsSyncingDefaults] = useState(false);
  const [pendingDeleteKbId, setPendingDeleteKbId] = useState<string | null>(null);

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

  const transcriptBoxRef = useRef<HTMLDivElement>(null);
  const detailPanelRef = useRef<HTMLDivElement>(null);
  const autoSeedTriggeredRef = useRef(false);
  const autoSeedWelcomeTriggeredRef = useRef(false);
  const consolidateUqInFlightRef = useRef(false);

  const liveTicket = useMemo(() => {
    if (!selectedSupportTicket) return null;
    return supportTickets.find((t) => t.id === selectedSupportTicket.id) || selectedSupportTicket;
  }, [supportTickets, selectedSupportTicket]);

  const liveAssignedValidAgent = useMemo(() => {
    if (!liveTicket?.assignedAgentName) return '';
    return isValidSupportAgentName(liveTicket.assignedAgentName)
      ? liveTicket.assignedAgentName.trim()
      : '';
  }, [liveTicket?.assignedAgentName]);

  const resolvedSelectedAgentName = useMemo(() => {
    if (selectedAgentOption === CUSTOM_AGENT_SENTINEL) {
      return customAgentName.trim();
    }
    return selectedAgentOption.trim();
  }, [selectedAgentOption, customAgentName]);

  // Sync selector when switching tickets; never auto-pick random names or 'Cipher'
  useEffect(() => {
    if (!liveTicket?.id) {
      setSelectedAgentOption('');
      setCustomAgentName('');
      return;
    }
    const existing = sanitizeDisplayAgentName(liveTicket.assignedAgentName);
    if (existing) {
      if (SUPPORT_AGENT_NAMES.includes(existing)) {
        setSelectedAgentOption(existing);
        setCustomAgentName('');
      } else {
        setSelectedAgentOption(CUSTOM_AGENT_SENTINEL);
        setCustomAgentName(existing);
      }
    } else {
      setSelectedAgentOption('');
      setCustomAgentName('');
    }
  }, [liveTicket?.id, liveTicket?.assignedAgentName]);

  // Recover any assigned human ticket whose approval greeting hasn't finished yet
  useEffect(() => {
    for (const ticket of supportTickets) {
      if (
        ticket?.id &&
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
  }, [supportTickets, adminUid]);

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

    return () => {
      unsubKb();
      unsubMeta();
      unsubUq();
      unsubWq();
      unsubWqMeta();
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

  // Automatically initialize Firestore Welcome Questions once if unseeded
  useEffect(() => {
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
    const timer = setInterval(triggerReconcile, 60 * 1000);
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

  // Real-time transcript listener
  useEffect(() => {
    if (!liveTicket?.id) {
      setTranscript([]);
      return;
    }

    const msgCol = collection(db, 'support_tickets', liveTicket.id, 'messages');
    const unsubscribe = onSnapshot(
      msgCol,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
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

  // Keep transcript scrolled internally without scrolling the outer admin <main> viewport
  useEffect(() => {
    const box = transcriptBoxRef.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
    }
  }, [transcript.length, liveTicket?.id]);

  const sortedTickets = useMemo(() => {
    return [...supportTickets].sort((a, b) => {
      const aTime = Math.max(toMs(a.updated_at), toMs(a.created_at));
      const bTime = Math.max(toMs(b.updated_at), toMs(b.created_at));
      return bTime - aTime;
    });
  }, [supportTickets]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedTickets.filter((t) => {
      const isBank = Boolean(t.bankTransferRequest || t.category === 'bank_transfer_request');
      if (filter === 'bank_transfer' && !isBank) return false;
      if (filter === 'queued' && t.status !== 'queued' && t.handlingMode !== 'queued') return false;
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

      if (!q) return true;
      const hay = [
        t.id,
        t.name,
        t.guestName,
        t.username,
        t.email,
        t.guestEmail,
        t.country,
        t.subject,
        t.message,
        t.lastMessage,
        t.assignedAgentName,
        t.paymentContext?.planName,
        t.paymentContext?.transactionReference,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sortedTickets, filter, searchQuery]);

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

    return {
      all: supportTickets.length,
      bank: supportTickets.filter(
        (t) => t.bankTransferRequest || t.category === 'bank_transfer_request'
      ).length,
      queued: supportTickets.filter((t) => t.status === 'queued' || t.handlingMode === 'queued')
        .length,
      active: supportTickets.filter(
        (t) =>
          t.status === 'open' ||
          t.status === 'assigned' ||
          t.status === 'reopened' ||
          t.status === 'in-progress'
      ).length,
      resolved: supportTickets.filter((t) => t.status === 'resolved' || t.status === 'closed')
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
    };
  }, [supportTickets, kbEntries, unansweredList, welcomeDrafts]);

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
    const set = new Set<string>(SUPPORT_KB_CATEGORIES);
    for (const e of kbEntries) {
      if (e.category?.trim()) set.add(e.category.trim());
    }
    return Array.from(set);
  }, [kbEntries]);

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

  const handleSelectTicket = async (ticket: any) => {
    setSelectedSupportTicket(ticket);
    if (!seenSupportTicketIds.includes(ticket.id)) {
      const updated = [...seenSupportTicketIds, ticket.id];
      setSeenSupportTicketIds(updated);
      try {
        localStorage.setItem('seen_support_ticket_ids', JSON.stringify(updated));
      } catch {}
    }
    if (ticket.unreadForAdmin) {
      updateDoc(doc(db, 'support_tickets', ticket.id), { unreadForAdmin: false }).catch(() => {});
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

    const chosenAgent = resolvedSelectedAgentName;
    if (!isValidSupportAgentName(chosenAgent)) {
      toast.error('Please select or enter a valid support agent name before approving.');
      return;
    }

    const alreadySameAgentAssigned =
      ticket.status === 'assigned' &&
      ticket.handlingMode === 'human' &&
      ticket.assignedAgentName === chosenAgent;

    if (alreadySameAgentAssigned) {
      toast.info(`${chosenAgent} is already assigned to this conversation.`);
      return;
    }

    setIsAssigningAgent(true);
    try {
      const nextSeq = Number(ticket.assignmentApprovalSeq || 0) + 1;
      const typingDurationMs = 2000;

      // Update ticket immediately so customer sees assigned agent's typing indicator for ~2s.
      // Do NOT write any extra queue/approval announcement into chat messages.
      await updateDoc(
        doc(db, 'support_tickets', ticket.id),
        sanitizeFirestoreData({
          status: 'assigned',
          handlingMode: 'human',
          assignedAgentUid: adminUid || 'support_desk',
          assignedAgentName: chosenAgent,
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
          ? 'Conversation marked resolved. It will automatically close 1 hour after resolution.'
          : `Updated status to ${nextStatus}`
      );
    } catch (err: any) {
      toast.error('Failed to update status: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveTicket?.id || !replyText.trim() || isSendingReply) return;

    if (liveTicket.status === 'closed') {
      toast.error('This session is already closed.');
      return;
    }

    const activeAgentName = liveAssignedValidAgent
      ? liveAssignedValidAgent
      : isValidSupportAgentName(resolvedSelectedAgentName)
      ? resolvedSelectedAgentName
      : null;

    if (!activeAgentName) {
      toast.error('Please select a support agent name and approve assignment first.');
      return;
    }

    const cleanReply = replyText.trim();
    setIsSendingReply(true);
    try {
      const msgId = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const msgPayload = buildSupportMessageDoc({
        ticketId: liveTicket.id,
        senderType: 'admin',
        senderName: activeAgentName,
        senderUid: adminUid || 'support_desk',
        text: cleanReply,
        createdAtSentinel: serverTimestamp(),
      });
      await setDoc(doc(db, 'support_tickets', liveTicket.id, 'messages', msgId), msgPayload);

      await updateDoc(
        doc(db, 'support_tickets', liveTicket.id),
        sanitizeFirestoreData({
          status: 'assigned',
          handlingMode: 'human',
          assignedAgentUid: adminUid || 'support_desk',
          assignedAgentName: activeAgentName,
          agentTypingUntilMs: 0,
          lastMessage: msgPayload.text,
          lastSenderType: 'admin',
          unreadForAdmin: false,
          unreadForUser: true,
          updated_at: serverTimestamp(),
        })
      );

      await setDoc(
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

      setReplyText('');
      toast.success(`Reply delivered as ${activeAgentName}`);
    } catch (err: any) {
      toast.error('Failed to send reply: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSendingReply(false);
    }
  };

  // --- KNOWLEDGE BASE HANDLERS ---
  const openCreateKbModal = (prefill?: Partial<KbFormState>) => {
    setKbForm({
      ...EMPTY_KB_FORM,
      ...prefill,
    });
    setIsKbEditorOpen(true);
  };

  const openEditKbModal = (entry: SupportKnowledgeEntry) => {
    setKbForm({
      id: entry.id,
      title: entry.title || '',
      category: entry.category || SUPPORT_KB_CATEGORIES[0],
      alternativeQuestions: [...(entry.alternativeQuestions || [])],
      altInput: '',
      keywordsText: (entry.keywords || []).join(', '),
      answer: entry.answer || '',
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

  const persistKbForm = async (overrideStatus?: SupportKnowledgePublicationStatus) => {
    if (isSavingKb) return;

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
            isActive: nextIsActive,
            publicationStatus: targetStatus,
            triggersLiveSupport: kbForm.triggersLiveSupport,
            dynamicContextType: kbForm.dynamicContextType,
            sortOrder: Number(kbForm.sortOrder) || 100,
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
            isActive: nextIsActive,
            publicationStatus: targetStatus,
            triggersLiveSupport: kbForm.triggersLiveSupport,
            dynamicContextType: kbForm.dynamicContextType,
            sortOrder: Number(kbForm.sortOrder) || 100,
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
    try {
      await deleteDoc(doc(db, 'support_knowledge_base', entryId));
      setPendingDeleteKbId(null);
      toast.success('Knowledge base entry deleted.');
    } catch (err: any) {
      toast.error('Failed to delete entry: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleSyncMissingDefaults = async () => {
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
        SUPPORT_KB_CATEGORIES[0],
      alternativeQuestions: initialAlt,
      altInput: '',
      keywordsText: defaultKeywords,
      answer: item.draftAnswer || '',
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

  const handleSaveUqDraftOrStatus = async (
    nextStatus: 'under_review' | 'answer_drafted' | 'archived'
  ) => {
    if (!uqReview || isSavingUqReview) return;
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

        await updateDoc(
          doc(db, 'support_knowledge_base', existingTarget.id),
          sanitizeFirestoreData({
            alternativeQuestions: mergedAlts,
            answer: cleanAnswer.slice(0, 8000),
            category: cleanCategory.slice(0, 120),
            keywords: mergedKeywords,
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
    setWelcomeDrafts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
    setWelcomeDirty(true);
  };

  const handleMoveWelcomeItem = (index: number, direction: -1 | 1) => {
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

  return (
    <div className="space-y-6">
      {/* Header Summary Banner */}
      <div className="p-6 lg:p-8 bg-white/5 border border-white/10 rounded-[32px] flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 relative overflow-hidden backdrop-blur-xl">
        <div className="space-y-1.5 relative z-10">
          <h3 className="text-sm font-black uppercase tracking-[0.2em] text-aura-lime flex items-center gap-2">
            <Headset size={18} /> Customer Support & Knowledge Control
          </h3>
          <p className="text-[11px] text-aura-muted font-medium">
            Manage live support queues, review unanswered customer questions, author approved KB answers, and customize chatbot welcome questions.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 relative z-10">
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Queued Live</span>
            <span className="text-lg font-black text-amber-400 font-mono">{counts.queued}</span>
          </div>
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Unanswered</span>
            <span className="text-lg font-black text-blue-400 font-mono">{counts.unansweredOpen}</span>
          </div>
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">KB Published</span>
            <span className="text-lg font-black text-emerald-400 font-mono">
              {counts.kbPublished}/{counts.kbTotal}
            </span>
          </div>
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Welcome Chips</span>
            <span className="text-lg font-black text-aura-lime font-mono">
              {counts.welcomeActive}/{counts.welcomeTotal}
            </span>
          </div>
        </div>
      </div>

      {/* Primary View Switcher */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('tickets')}
          className={cn(
            'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border',
            activeTab === 'tickets'
              ? 'bg-aura-lime text-aura-black border-aura-lime'
              : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
          )}
        >
          <MessageSquare size={15} />
          <span>Live Support & Tickets</span>
          {counts.queued + counts.active > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/25 font-mono">
              {counts.queued + counts.active}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('unanswered')}
          className={cn(
            'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border',
            activeTab === 'unanswered'
              ? 'bg-aura-lime text-aura-black border-aura-lime'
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
            'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border',
            activeTab === 'knowledge_base'
              ? 'bg-aura-lime text-aura-black border-aura-lime'
              : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
          )}
        >
          <BookOpen size={15} />
          <span>Chatbot Knowledge Base</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/25 font-mono">
            {counts.kbTotal}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('welcome_questions')}
          className={cn(
            'px-4 py-2.5 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border',
            activeTab === 'welcome_questions'
              ? 'bg-aura-lime text-aura-black border-aura-lime'
              : 'bg-white/5 text-white/75 border-white/10 hover:bg-white/10 hover:text-white'
          )}
        >
          <Sparkles size={15} />
          <span>Chatbot Welcome Questions</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/25 font-mono">
            {counts.welcomeActive}
          </span>
        </button>
      </div>

      {/* ================= TAB 1: LIVE SUPPORT & TICKETS ================= */}
      {activeTab === 'tickets' && (
        <>
          {/* Filters & Search Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'bank_transfer', label: `Bank Transfer Requests (${counts.bank})` },
                  { id: 'queued', label: `Queued (${counts.queued})` },
                  { id: 'open', label: 'Open' },
                  { id: 'assigned', label: 'Assigned' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'resolved', label: 'Resolved / Closed' },
                ] as { id: SupportFilterType; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    'px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer border',
                    filter === item.id
                      ? 'bg-aura-lime text-aura-black border-aura-lime'
                      : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[240px]">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, email, agent, ID..."
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/5 border border-white/10 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime"
              />
            </div>
          </div>

          {/* Main Split View */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left List */}
            <div className="xl:col-span-5 space-y-3">
              <div className="flex justify-between items-center bg-white/5 border border-white/10 px-4 py-3 rounded-2xl">
                <span className="text-[11px] font-black uppercase tracking-widest text-white/90">
                  Conversations ({filteredTickets.length})
                </span>
                {supportTickets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allIds = supportTickets.map((t) => t.id);
                      setSeenSupportTicketIds(allIds);
                      try {
                        localStorage.setItem('seen_support_ticket_ids', JSON.stringify(allIds));
                      } catch {}
                      toast.success('All support conversations marked as read');
                    }}
                    className="text-[10px] font-black uppercase tracking-wider text-aura-lime hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {filteredTickets.length === 0 ? (
                <div className="p-14 text-center border border-dashed border-white/15 rounded-[32px] bg-white/[0.01]">
                  <MessageSquare className="mx-auto text-white/15 mb-3" size={40} />
                  <p className="text-sm font-semibold text-white/50">No matching support tickets</p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[760px] overflow-y-auto pr-1">
                  {filteredTickets.map((ticket) => {
                    const isBank = Boolean(
                      ticket.bankTransferRequest || ticket.category === 'bank_transfer_request'
                    );
                    const isUnread =
                      Boolean(ticket.unreadForAdmin) ||
                      (!seenSupportTicketIds.includes(ticket.id) &&
                        (ticket.status === 'open' || ticket.status === 'queued'));
                    const isSelected = liveTicket?.id === ticket.id;
                    const displayName =
                      ticket.name || ticket.guestName || ticket.username || 'CGA Customer';
                    const publicAssignedName = sanitizeDisplayAgentName(ticket.assignedAgentName);

                    return (
                      <button
                        key={ticket.id}
                        type="button"
                        onClick={() => handleSelectTicket(ticket)}
                        className={cn(
                          'w-full p-4 border rounded-2xl transition-all cursor-pointer text-left flex flex-col gap-2.5',
                          isSelected
                            ? 'bg-white/10 border-aura-lime/50 ring-1 ring-aura-lime/30'
                            : isBank
                            ? 'bg-emerald-500/[0.06] border-emerald-500/25 hover:bg-emerald-500/[0.1]'
                            : 'bg-white/[0.02] border-white/10 hover:bg-white/[0.05]'
                        )}
                      >
                        {isBank && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#009e42]/20 border border-[#009e42]/40 text-emerald-300 text-[9px] font-black uppercase tracking-wider w-fit">
                            <Building2 size={11} />
                            BANK TRANSFER ACCOUNT DETAILS REQUEST
                          </div>
                        )}

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {isUnread && (
                                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                              )}
                              <span className="text-xs font-bold text-white truncate">
                                {displayName}
                              </span>
                              {ticket.isGuest && (
                                <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                                  Guest
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] font-semibold text-white/80 truncate mt-0.5">
                              {ticket.subject || 'Customer Support Inquiry'}
                            </p>
                          </div>

                          <span
                            className={cn(
                              'text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                              ticket.status === 'closed'
                                ? 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                                : ticket.status === 'resolved'
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                : ticket.status === 'assigned'
                                ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                                : ticket.status === 'queued'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 animate-pulse'
                                : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                            )}
                          >
                            {ticket.status || 'open'}
                          </span>
                        </div>

                        <p className="text-xs text-white/60 line-clamp-2 leading-relaxed">
                          {ticket.lastMessage || ticket.message}
                        </p>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5 text-[9px] text-white/45">
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="text-aura-lime font-bold">
                              @{ticket.username || 'user'}
                            </span>
                            <span>•</span>
                            <span className="truncate">{ticket.country || 'Global'}</span>
                            {publicAssignedName && (
                              <>
                                <span>•</span>
                                <span className="text-blue-300 font-bold truncate">
                                  Agent: {publicAssignedName}
                                </span>
                              </>
                            )}
                          </div>
                          <span className="font-mono shrink-0">
                            {formatDateLabel(ticket.updated_at || ticket.created_at)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Detail & Live Chat Workspace */}
            <div ref={detailPanelRef} className="xl:col-span-7">
              {liveTicket ? (
                <div className="bg-white/5 border border-white/10 rounded-[32px] p-5 lg:p-6 space-y-5 backdrop-blur-xl">
                  {/* Top Ticket Bar */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-white/80">
                          {liveTicket.id}
                        </span>
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/10 text-aura-lime">
                          Mode: {liveTicket.handlingMode || 'ticket'}
                        </span>
                        <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/10 text-white/85">
                          Status: {liveTicket.status || 'open'}
                        </span>
                      </div>
                      <h3 className="text-base font-black text-white">
                        {liveTicket.subject || 'Platform Support Conversation'}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedSupportTicket(null)}
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white cursor-pointer"
                      title="Close panel"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  {/* Customer Metadata & Payment Context */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-2 text-xs">
                      <p className="text-[9px] font-black uppercase tracking-widest text-white/40">
                        Customer Details
                      </p>
                      <p className="font-bold text-white">
                        {liveTicket.name ||
                          liveTicket.guestName ||
                          matchedUserProfile?.name ||
                          'CGA Customer'}{' '}
                        <span className="text-aura-lime font-mono">
                          @{liveTicket.username || matchedUserProfile?.username || 'user'}
                        </span>
                      </p>
                      <p className="text-white/75 break-all">
                        Email: {liveTicket.email || liveTicket.guestEmail || matchedUserProfile?.email || 'N/A'}
                      </p>
                      <p className="text-white/75">
                        Phone: {liveTicket.phone || matchedUserProfile?.phone || 'N/A'} • Country:{' '}
                        {liveTicket.country || matchedUserProfile?.country || 'N/A'}
                      </p>
                      <p className="text-white/50 font-mono text-[10px]">
                        Public ID: {liveTicket.publicId || matchedUserProfile?.public_id || liveTicket.userId}
                      </p>
                    </div>

                    {liveTicket.paymentContext ? (
                      <div className="p-4 rounded-2xl bg-[#009e42]/10 border border-[#009e42]/30 space-y-1.5 text-xs">
                        <p className="text-[9px] font-black uppercase tracking-widest text-emerald-300 flex items-center gap-1.5">
                          <Building2 size={12} /> Bank Transfer Request Context
                        </p>
                        <p className="font-black text-white text-sm">
                          ${Number(liveTicket.paymentContext.amountUsd || 0).toLocaleString()}{' '}
                          {liveTicket.paymentContext.currency || 'USD'}
                        </p>
                        <p className="text-white/85">
                          Plan / Purpose:{' '}
                          <span className="font-bold">
                            {liveTicket.paymentContext.planName || 'Account Funding'}
                          </span>
                        </p>
                        <p className="text-white/75">
                          Flow:{' '}
                          <span className="uppercase font-bold">
                            {liveTicket.paymentContext.flowType || 'invest'}
                          </span>
                        </p>
                        {liveTicket.paymentContext.transactionReference && (
                          <p className="text-white/75 font-mono text-[11px]">
                            Ref: {liveTicket.paymentContext.transactionReference}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-1.5 text-xs">
                        <p className="text-[9px] font-black uppercase tracking-widest text-white/40">
                          Session Timeline
                        </p>
                        <p className="text-white/75">
                          Created: <span className="font-mono">{formatDateLabel(liveTicket.created_at)}</span>
                        </p>
                        <p className="text-white/75">
                          Updated:{' '}
                          <span className="font-mono">
                            {formatDateLabel(liveTicket.updated_at || liveTicket.created_at)}
                          </span>
                        </p>
                        {liveAssignedValidAgent && (
                          <p className="text-emerald-400 font-bold">
                            Assigned Agent: {liveAssignedValidAgent}
                          </p>
                        )}
                        {liveTicket.status === 'resolved' && liveTicket.closeAfterMs && (
                          <p className="text-amber-300 text-[11px]">
                            Auto-closes at:{' '}
                            <span className="font-mono">{formatDateLabel(liveTicket.closeAfterMs)}</span>
                          </p>
                        )}
                        {liveTicket.status === 'closed' && (
                          <p className="text-slate-300 text-[11px]">
                            Closed:{' '}
                            <span className="font-mono">
                              {formatDateLabel(liveTicket.autoClosedAtMs || liveTicket.autoClosedAt)}
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Explicit Agent Identity Selection & Assignment Approval */}
                  <div className="p-4 rounded-2xl bg-black/35 border border-white/10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <UserCheck size={14} className="text-aura-lime" />
                        <span className="text-[10px] font-black uppercase tracking-widest text-white">
                          Assign Live Support Agent Identity
                        </span>
                      </div>
                      {liveAssignedValidAgent ? (
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-300">
                          Active Agent: {liveAssignedValidAgent}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300">
                          Unassigned — Select & Approve Required
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <select
                        aria-label="Select Support Agent Name"
                        value={selectedAgentOption}
                        onChange={(e) => setSelectedAgentOption(e.target.value)}
                        disabled={liveTicket.status === 'closed' || isAssigningAgent}
                        className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-white outline-none focus:border-aura-lime"
                      >
                        <option value="">Select support agent name...</option>
                        <optgroup label="Female Agents">
                          {FEMALE_SUPPORT_AGENTS.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Male Agents">
                          {MALE_SUPPORT_AGENTS.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </optgroup>
                        <option value={CUSTOM_AGENT_SENTINEL}>Custom Agent Name...</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleApproveAndAssign(liveTicket)}
                        disabled={
                          liveTicket.status === 'closed' ||
                          !isValidSupportAgentName(resolvedSelectedAgentName) ||
                          isAssigningAgent ||
                          isSelectedAlreadyApprovedForCurrentChoice
                        }
                        className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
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
                    </div>

                    {selectedAgentOption === CUSTOM_AGENT_SENTINEL && (
                      <input
                        type="text"
                        value={customAgentName}
                        onChange={(e) => setCustomAgentName(e.target.value)}
                        disabled={liveTicket.status === 'closed' || isAssigningAgent}
                        placeholder="Enter support agent display name (e.g. Cynthia, David)..."
                        className="w-full bg-white/5 border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime"
                      />
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap gap-2">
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
                      disabled={liveTicket.status === 'closed'}
                      className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-500/30 text-amber-300 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <Clock size={13} /> Pending
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateTicketState(
                          liveTicket,
                          'resolved',
                          undefined,
                          'This support conversation has been marked Resolved by CGA Support.'
                        )
                      }
                      disabled={liveTicket.status === 'closed'}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle size={13} /> Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateTicketState(
                          liveTicket,
                          'reopened',
                          undefined,
                          'Ticket reopened by CGA Support.'
                        )
                      }
                      className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw size={13} /> Reopen
                    </button>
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
                      disabled={liveTicket.status === 'closed'}
                      className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-aura-lime text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                    >
                      <Bot size={13} /> Return to Automated Support
                    </button>
                  </div>

                  {/* Transcript Window */}
                  <div
                    ref={transcriptBoxRef}
                    className="bg-black/40 border border-white/10 rounded-2xl p-4 h-[340px] overflow-y-auto space-y-3"
                  >
                    {transcript.length === 0 ? (
                      <div className="space-y-3">
                        <div className="p-4 rounded-2xl bg-white/5 border border-white/10 text-xs text-slate-200 whitespace-pre-wrap">
                          <p className="text-[10px] font-black uppercase tracking-wider text-aura-lime mb-1">
                            Initial Ticket Message
                          </p>
                          {liveTicket.message}
                        </div>
                        {liveTicket.screenshot && (
                          <div className="p-2 rounded-2xl bg-black/50 border border-white/10 inline-block">
                            <img
                              src={liveTicket.screenshot}
                              alt="Attachment"
                              className="max-h-[200px] rounded-lg object-contain"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      transcript.map((msg) => {
                        const isAdmin = msg.senderType === 'admin';
                        const isSystem = msg.senderType === 'system';
                        const isAi = msg.senderType === 'ai';
                        const displayAdminSender =
                          sanitizeDisplayAgentName(msg.senderName) ||
                          liveAssignedValidAgent ||
                          'Support Agent';

                        if (isSystem) {
                          return (
                            <div key={msg.id} className="flex justify-center">
                              <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-white/60 text-center max-w-[90%]">
                                {msg.text}
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={msg.id}
                            className={cn(
                              'flex flex-col max-w-[85%] space-y-1',
                              isAdmin ? 'ml-auto items-end' : 'mr-auto items-start'
                            )}
                          >
                            <span className="text-[10px] font-bold text-white/50 flex items-center gap-1 px-1">
                              {isAdmin ? (
                                <>
                                  <Headset size={11} className="text-blue-400" />
                                  <span className="text-blue-400">{displayAdminSender}</span>
                                </>
                              ) : isAi ? (
                                <>
                                  <Bot size={11} className="text-aura-lime" />
                                  <span className="text-aura-lime">CGA Support</span>
                                </>
                              ) : (
                                <>
                                  <User size={11} />
                                  <span>{msg.senderName || 'Customer'}</span>
                                </>
                              )}
                              <span>• {formatDateLabel(msg.created_at || msg.clientTimestamp)}</span>
                            </span>

                            <div
                              className={cn(
                                'px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap break-words',
                                isAdmin
                                  ? 'bg-blue-600 text-white rounded-tr-sm'
                                  : isAi
                                  ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-100 rounded-tl-sm'
                                  : 'bg-white/10 border border-white/10 text-white rounded-tl-sm'
                              )}
                            >
                              {msg.text}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Admin Real-Time Reply Composer */}
                  <form onSubmit={handleSendAdminReply} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      disabled={liveTicket.status === 'closed'}
                      placeholder={
                        liveTicket.status === 'closed'
                          ? 'Conversation is closed (read-only history)...'
                          : liveAssignedValidAgent
                          ? `Reply as ${liveAssignedValidAgent}...`
                          : 'Select an agent name & approve assignment first...'
                      }
                      className="flex-1 bg-black/40 border border-white/15 rounded-2xl px-4 py-3 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={
                        liveTicket.status === 'closed' ||
                        !replyText.trim() ||
                        isSendingReply ||
                        (!liveAssignedValidAgent && !isValidSupportAgentName(resolvedSelectedAgentName))
                      }
                      className="px-5 py-3 rounded-2xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer shrink-0"
                    >
                      <Send size={14} />
                      <span>{isSendingReply ? 'Sending...' : 'Send Reply'}</span>
                    </button>
                  </form>
                </div>
              ) : (
                <div className="p-16 text-center border border-dashed border-white/10 rounded-[32px] bg-white/[0.01]">
                  <MessageSquare className="mx-auto text-white/10 mb-4" size={48} />
                  <p className="text-sm font-semibold text-white/45">
                    Select a conversation or ticket to view live transcript and reply
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* ================= TAB 2: DEDICATED UNANSWERED QUESTIONS PAGE ================= */}
      {activeTab === 'unanswered' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white/5 border border-white/10 p-4 rounded-2xl">
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-aura-lime">
                Unanswered Customer Questions
              </h4>
              <p className="text-xs text-white/70">
                Genuine unmatched questions are automatically grouped when phrased similarly. Review, save drafts, or publish approved answers directly to the chatbot.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  value={uqSearch}
                  onChange={(e) => setUqSearch(e.target.value)}
                  placeholder="Search unanswered questions..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-black/30 p-1.5 rounded-2xl border border-white/10 w-fit">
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
                    ? 'bg-aura-lime text-aura-black'
                    : 'text-white/65 hover:text-white'
                )}
              >
                {statusOpt.label}
              </button>
            ))}
          </div>

          {filteredUnanswered.length === 0 ? (
            <div className="p-14 text-center border border-dashed border-white/15 rounded-[32px] bg-white/[0.01]">
              <HelpCircle className="mx-auto text-white/15 mb-3" size={40} />
              <p className="text-sm font-semibold text-white/50">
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
                    className="p-4 lg:p-5 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border',
                            statusNorm === 'new'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : statusNorm === 'under_review'
                              ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                              : statusNorm === 'answer_drafted'
                              ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                              : statusNorm === 'published'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                          )}
                        >
                          {formatUnansweredStatusLabel(statusNorm)}
                        </span>

                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-white/10 text-aura-lime font-mono">
                          Asked {askCount}x
                        </span>

                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75">
                          {item.draftCategory || item.suggestedCategory || inferSupportCategory(item.questionText)}
                        </span>

                        {item.draftAnswer && statusNorm !== 'published' && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-200 border border-purple-500/30 inline-flex items-center gap-1">
                            <FileText size={10} /> Draft Saved
                          </span>
                        )}

                        {item.linkedEntryId && (
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                            <Link2 size={10} /> Linked KB: {item.linkedEntryId.slice(0, 18)}
                          </span>
                        )}

                        <span className="text-xs font-bold text-white/80">
                          {item.userName || (item.isGuest ? 'Guest Visitor' : 'Customer')}
                        </span>
                        {item.isGuest && (
                          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            Guest
                          </span>
                        )}
                      </div>

                      <p className="text-sm font-bold text-white break-words">
                        “{item.questionText}”
                      </p>

                      {phrasings.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/65">
                          <span className="font-bold text-white/75">Similar phrasings:</span>
                          {phrasings.slice(0, 4).map((p, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-lg bg-black/40 border border-white/10 text-white/75"
                            >
                              “{p}”
                            </span>
                          ))}
                          {phrasings.length > 4 && (
                            <span className="text-white/50">+{phrasings.length - 4} more</span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-[10px] text-white/45 font-mono">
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
                            className="text-aura-lime hover:underline cursor-pointer"
                          >
                            View Ticket: {item.ticketId}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openUnansweredReview(item)}
                        className="px-3.5 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 size={12} />
                        <span>{item.draftAnswer ? 'Edit Draft & Publish' : 'Review & Answer'}</span>
                      </button>

                      {statusNorm === 'new' && (
                        <button
                          type="button"
                          onClick={() => handleQuickUqStatus(item.id, 'under_review')}
                          className="px-3 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-[10px] font-black uppercase tracking-wider cursor-pointer"
                        >
                          Under Review
                        </button>
                      )}

                      {statusNorm !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleQuickUqStatus(item.id, 'archived')}
                          className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                        >
                          <Archive size={11} />
                          <span>Archive</span>
                        </button>
                      )}

                      {pendingDeleteUqId === item.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteUnanswered(item.id)}
                            className="px-2.5 py-2 rounded-xl bg-rose-600 text-white text-[10px] font-black uppercase cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteUqId(null)}
                            className="px-2 py-2 rounded-xl bg-white/10 text-white/75 text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteUqId(item.id)}
                          className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border border-rose-500/20 cursor-pointer"
                          title="Delete question"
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

      {/* ================= TAB 3: CHATBOT KNOWLEDGE BASE MANAGEMENT ================= */}
      {activeTab === 'knowledge_base' && (
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-white/5 border border-white/10 p-4 rounded-2xl">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-sm">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  type="text"
                  value={kbSearch}
                  onChange={(e) => setKbSearch(e.target.value)}
                  placeholder="Search questions, keywords, answers..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime"
                />
              </div>

              <select
                aria-label="Filter KB Category"
                value={kbCategoryFilter}
                onChange={(e) => setKbCategoryFilter(e.target.value)}
                className="bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-aura-lime"
              >
                <option value="all">All Categories ({availableCategories.length})</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10">
                {(['all', 'published', 'draft', 'unpublished', 'archived'] as const).map((statusOpt) => (
                  <button
                    key={statusOpt}
                    type="button"
                    onClick={() => setKbStatusFilter(statusOpt)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider cursor-pointer transition-colors',
                      kbStatusFilter === statusOpt
                        ? 'bg-aura-lime text-aura-black'
                        : 'text-white/60 hover:text-white'
                    )}
                  >
                    {statusOpt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSyncMissingDefaults}
                disabled={isSyncingDefaults}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Database size={13} />
                <span>{isSyncingDefaults ? 'Syncing...' : 'Sync Default CGA KB'}</span>
              </button>

              <button
                type="button"
                onClick={() => openCreateKbModal()}
                className="px-4 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                <span>Create Q&A Entry</span>
              </button>
            </div>
          </div>

          {/* KB Entries List */}
          {filteredKbEntries.length === 0 ? (
            <div className="p-14 text-center border border-dashed border-white/15 rounded-[32px] bg-white/[0.01]">
              <BookOpen className="mx-auto text-white/15 mb-3" size={40} />
              <p className="text-sm font-semibold text-white/55">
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
                return (
                  <div
                    key={entry.id}
                    data-testid={`kb-entry-${entry.id}`}
                    className={cn(
                      'p-5 rounded-3xl border flex flex-col justify-between gap-4 transition-colors',
                      isPublished
                        ? 'bg-white/[0.04] border-white/15'
                        : 'bg-white/[0.015] border-white/10 opacity-75'
                    )}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/10 text-aura-lime">
                              {entry.category}
                            </span>
                            <span
                              className={cn(
                                'text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border',
                                pubStatus === 'published'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : pubStatus === 'draft'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : pubStatus === 'archived'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                              )}
                            >
                              {pubStatus}
                            </span>
                            {entry.triggersLiveSupport && (
                              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                                Escalates Live
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-black text-white leading-snug">
                            {entry.title}
                          </h4>
                        </div>
                      </div>

                      <p className="text-xs text-white/75 whitespace-pre-line line-clamp-4 leading-relaxed">
                        {entry.answer}
                      </p>

                      {entry.alternativeQuestions && entry.alternativeQuestions.length > 0 && (
                        <div className="text-[11px] text-white/55">
                          <span className="font-bold text-white/70">Alt questions: </span>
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
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/40 border border-white/10 text-[10px] text-white/65"
                            >
                              <Tag size={9} /> {kw}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
                      <div className="text-[10px] text-white/45 font-mono space-y-0.5">
                        <div>Created {formatDateLabel(entry.createdAt)}</div>
                        <div>
                          Updated {formatDateLabel(entry.updatedAt || entry.createdAt)}
                          {entry.updatedByName ? ` • ${entry.updatedByName}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {pubStatus !== 'published' ? (
                          <button
                            type="button"
                            onClick={() => handleSetKbPublicationStatus(entry, 'published')}
                            className="px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30 transition-colors"
                          >
                            <Power size={11} />
                            <span>Publish</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetKbPublicationStatus(entry, 'unpublished')}
                            className="px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30 transition-colors"
                          >
                            <Power size={11} />
                            <span>Unpublish</span>
                          </button>
                        )}

                        {pubStatus !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => handleSetKbPublicationStatus(entry, 'archived')}
                            className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/75 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer border border-white/10"
                          >
                            <Archive size={11} />
                            <span>Archive</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openEditKbModal(entry)}
                          className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 size={11} />
                          <span>Edit</span>
                        </button>

                        {pendingDeleteKbId === entry.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteKbEntry(entry.id)}
                              className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black uppercase tracking-wider cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteKbId(null)}
                              className="px-2 py-1.5 rounded-xl bg-white/10 text-white/75 text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteKbId(entry.id)}
                            className="p-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border border-rose-500/20 cursor-pointer"
                            title="Delete entry"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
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
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white/5 border border-white/10 p-5 rounded-3xl">
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-aura-lime flex items-center gap-2">
                <Sparkles size={15} /> Chatbot Welcome Questions Manager
              </h4>
              <p className="text-xs text-white/70">
                Add, edit, reorder, activate/deactivate, or delete the suggested prompt buttons shown on the CGA Trades customer chatbot welcome screen.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {welcomeDirty && (
                <button
                  type="button"
                  onClick={() => setWelcomeDirty(false)}
                  className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 text-[11px] font-bold cursor-pointer"
                >
                  Discard Unsaved
                </button>
              )}
              <button
                type="button"
                onClick={handlePublishWelcomeQuestions}
                disabled={isPublishingWelcome}
                className="px-4 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-50 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={14} />
                <span>{isPublishingWelcome ? 'Publishing...' : 'Publish Changes'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* Left: Editor & Ordering List */}
            <div className="xl:col-span-7 space-y-4">
              {/* Add Welcome Question Form */}
              <form
                onSubmit={handleAddWelcomeQuestion}
                className="p-5 rounded-3xl bg-white/[0.04] border border-white/10 space-y-3"
              >
                <p className="text-[10px] font-black uppercase tracking-wider text-white/60">
                  Add New Welcome Question
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newWelcomeText}
                    onChange={(e) => setNewWelcomeText(e.target.value)}
                    placeholder="e.g. How do I withdraw my earnings from CGA Trades?"
                    className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-aura-lime text-aura-black text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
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
                    className="bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-aura-lime"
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
                    className="bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-aura-lime"
                  >
                    <option value="">Optional linked KB entry...</option>
                    {kbEntries.map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.title}
                      </option>
                    ))}
                  </select>

                  <label className="flex items-center gap-2 text-xs text-white/85 cursor-pointer px-2">
                    <input
                      type="checkbox"
                      checked={newWelcomeActive}
                      onChange={(e) => setNewWelcomeActive(e.target.checked)}
                      className="accent-aura-lime"
                    />
                    <span>Active on welcome screen</span>
                  </label>
                </div>
              </form>

              {/* Current List */}
              <div className="space-y-2.5">
                {welcomeDrafts.length === 0 ? (
                  <div className="p-10 text-center border border-dashed border-white/15 rounded-3xl bg-white/[0.01]">
                    <Sparkles className="mx-auto text-white/15 mb-2" size={32} />
                    <p className="text-xs text-white/55">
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
                            ? 'bg-white/[0.04] border-white/15'
                            : 'bg-white/[0.015] border-white/10 opacity-65'
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span className="w-6 h-6 rounded-lg bg-white/10 text-[11px] font-black font-mono text-aura-lime flex items-center justify-center shrink-0 mt-0.5">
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
                                  className="w-full bg-black/50 border border-aura-lime/50 rounded-xl px-3 py-2 text-xs text-white outline-none"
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
                                    className="bg-black/40 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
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
                                    className="bg-black/40 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white outline-none"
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
                                <p className="text-xs font-bold text-white break-words">
                                  {item.questionText}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span
                                    className={cn(
                                      'font-black uppercase px-2 py-0.5 rounded-full border',
                                      item.isActive
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                        : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                                    )}
                                  >
                                    {item.isActive ? 'Active' : 'Inactive'}
                                  </span>
                                  {item.category && (
                                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                                      {item.category}
                                    </span>
                                  )}
                                  {item.linkedEntryId && (
                                    <span className="px-2 py-0.5 rounded-full bg-black/40 border border-white/10 text-white/55 font-mono">
                                      KB: {item.linkedEntryId}
                                    </span>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveWelcomeItem(idx, -1)}
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 text-white cursor-pointer"
                              title="Move up"
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === welcomeDrafts.length - 1}
                              onClick={() => handleMoveWelcomeItem(idx, 1)}
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 text-white cursor-pointer"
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
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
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
                              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                              title={isEditing ? 'Done editing' : 'Edit'}
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteWelcomeDraft(item.id)}
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border border-rose-500/20 cursor-pointer"
                              title="Delete welcome question"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right: Customer Chatbot Live Welcome Screen Preview */}
            <div className="xl:col-span-5 space-y-3">
              <div className="p-5 rounded-3xl bg-black/40 border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-aura-lime flex items-center gap-1.5">
                    <Eye size={13} /> Customer Welcome Preview
                  </span>
                  <span className="text-[10px] font-mono text-white/50">
                    {counts.welcomeActive} active button{counts.welcomeActive === 1 ? '' : 's'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-[#0b0e14] border border-white/10 space-y-3">
                  <div className="p-3.5 rounded-2xl rounded-tl-sm bg-white/[0.04] border border-white/10 text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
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
                            className="text-xs font-semibold px-3 py-2 rounded-xl bg-white/5 border border-white/15 text-slate-100"
                          >
                            {w.questionText}
                          </span>
                        ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-white/45 italic">
                      0 active welcome buttons — customers can type any question directly into the chat box.
                    </p>
                  )}
                </div>

                {welcomeDirty && (
                  <p className="text-[11px] text-amber-300 font-semibold">
                    You have unpublished changes. Click “Publish Changes” to update the live customer chatbot.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= KB CREATE / EDIT MODAL ================= */}
      {isKbEditorOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveKbEntry}
            className="w-full max-w-2xl bg-[#0e1118] border border-white/15 rounded-[28px] p-6 space-y-4 shadow-2xl my-auto max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <h4 className="text-sm font-black uppercase tracking-wider text-aura-lime">
                {kbForm.id ? 'Edit Knowledge Base Q&A' : 'Create Knowledge Base Q&A'}
              </h4>
              <button
                type="button"
                onClick={() => setIsKbEditorOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {kbDuplicateMatches.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                  <span>Possible duplicate entry already exists in Knowledge Base:</span>
                </div>
                {kbDuplicateMatches.slice(0, 3).map((dup) => (
                  <p key={dup.id} className="text-[11px] text-amber-100/85 pl-5">
                    • {dup.title} ({dup.category} • {getEffectiveKbStatus(dup)})
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                Question / Title *
              </label>
              <input
                type="text"
                required
                value={kbForm.title}
                onChange={(e) => setKbForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g. What are the benefits of CGA Trades?"
                className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                  Category *
                </label>
                <select
                  aria-label="Knowledge Base Category"
                  value={kbForm.category}
                  onChange={(e) => setKbForm((prev) => ({ ...prev, category: e.target.value }))}
                  className="w-full bg-black/40 border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
                >
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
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
                  className="w-full bg-black/40 border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
                >
                  <option value="published">Published (Live in Chatbot)</option>
                  <option value="draft">Draft (Not Visible to Customers)</option>
                  <option value="unpublished">Unpublished (Hidden)</option>
                  <option value="archived">Archived (Hidden)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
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
                  className="w-full bg-black/40 border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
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
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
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
                  className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-aura-lime"
                />
                <button
                  type="button"
                  onClick={handleAddKbAlternativeQuestion}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>

              {kbForm.alternativeQuestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {kbForm.alternativeQuestions.map((altQ, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/15 text-xs text-white/85"
                    >
                      <span>{altQ}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveKbAlternativeQuestion(idx)}
                        className="text-white/50 hover:text-rose-400 cursor-pointer"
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
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                Keywords (comma-separated)
              </label>
              <input
                type="text"
                value={kbForm.keywordsText}
                onChange={(e) => setKbForm((prev) => ({ ...prev, keywordsText: e.target.value }))}
                placeholder="benefits, advantage, features, bonus"
                className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                Approved Customer Answer *
              </label>
              <textarea
                required
                rows={6}
                value={kbForm.answer}
                onChange={(e) => setKbForm((prev) => ({ ...prev, answer: e.target.value }))}
                placeholder="Write the exact administrator-approved response shown to customers..."
                className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
              />
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={kbForm.triggersLiveSupport}
                  onChange={(e) =>
                    setKbForm((prev) => ({ ...prev, triggersLiveSupport: e.target.checked }))
                  }
                  className="accent-aura-lime"
                />
                <span>Trigger Live Support Queue on match</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsKbEditorOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSavingKb}
                onClick={() => persistKbForm('draft')}
                className="px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-200 text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={isSavingKb}
                onClick={() => persistKbForm('published')}
                className="px-5 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                {isSavingKb ? 'Saving...' : 'Publish to Chatbot'}
              </button>
              {kbForm.publicationStatus !== 'published' && kbForm.publicationStatus !== 'draft' && (
                <button
                  type="submit"
                  disabled={isSavingKb}
                  className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#0e1118] border border-white/15 rounded-[28px] p-6 space-y-4 shadow-2xl my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h4 className="text-sm font-black uppercase tracking-wider text-aura-lime">
                  Review & Answer Unanswered Question
                </h4>
                <p className="text-[11px] text-white/60 mt-0.5">
                  Asked {Math.max(1, Number(uqReview.item.occurrenceCount || 1))}x • Status:{' '}
                  {formatUnansweredStatusLabel(normalizeUnansweredStatus(uqReview.item.status))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUqReview(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-white/50">
                Original Customer Question
              </span>
              <p className="text-sm font-bold text-white">“{uqReview.item.questionText}”</p>
            </div>

            {uqDuplicateKbMatches.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-amber-200">
                  <AlertTriangle size={15} className="text-amber-400 shrink-0" />
                  <span>
                    Equivalent Knowledge Base Entry Detected ({uqDuplicateKbMatches.length})
                  </span>
                </div>
                <p className="text-[11px] text-amber-100/80">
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
                        ? 'bg-white text-black border-white'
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
                    className="w-full bg-black/50 border border-amber-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none"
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
                <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                  Primary Question Title
                </label>
                <input
                  type="text"
                  value={uqReview.title}
                  onChange={(e) =>
                    setUqReview((prev) => (prev ? { ...prev, title: e.target.value } : null))
                  }
                  className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                  Category
                </label>
                <select
                  aria-label="Unanswered Question Category"
                  value={uqReview.category}
                  onChange={(e) =>
                    setUqReview((prev) => (prev ? { ...prev, category: e.target.value } : null))
                  }
                  className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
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
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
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
                  className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-aura-lime"
                />
                <button
                  type="button"
                  onClick={handleAddUqAlternative}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  Add
                </button>
              </div>
              {uqReview.alternativeQuestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {uqReview.alternativeQuestions.map((alt, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/15 text-xs text-white/85"
                    >
                      <span>{alt}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveUqAlternative(idx)}
                        className="text-white/50 hover:text-rose-400 cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                Keywords (comma-separated)
              </label>
              <input
                type="text"
                value={uqReview.keywordsText}
                onChange={(e) =>
                  setUqReview((prev) => (prev ? { ...prev, keywordsText: e.target.value } : null))
                }
                className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-wider text-white/60">
                Admin-Written Answer *
              </label>
              <textarea
                rows={5}
                value={uqReview.answer}
                onChange={(e) =>
                  setUqReview((prev) => (prev ? { ...prev, answer: e.target.value } : null))
                }
                placeholder="Write a draft or final approved answer for customers..."
                className="w-full bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-aura-lime"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingUqReview}
                  onClick={() => handleSaveUqDraftOrStatus('under_review')}
                  className="px-3 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 text-[11px] font-black uppercase cursor-pointer"
                >
                  Under Review
                </button>
                <button
                  type="button"
                  disabled={isSavingUqReview}
                  onClick={() => handleSaveUqDraftOrStatus('archived')}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 text-[11px] font-black uppercase cursor-pointer"
                >
                  Archive
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isSavingUqReview}
                  onClick={() => handleSaveUqDraftOrStatus('answer_drafted')}
                  className="px-4 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-500/30 text-purple-200 text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={isSavingUqReview || !uqReview.answer.trim() || !uqReview.title.trim()}
                  onClick={handlePublishUqAnswer}
                  className="px-5 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-40 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  {isSavingUqReview ? 'Publishing...' : 'Publish Answer to Chatbot'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
