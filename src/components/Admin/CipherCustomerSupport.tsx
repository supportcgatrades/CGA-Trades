import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Building2,
  CheckCircle,
  Clock,
  Headset,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { toast } from 'sonner';
import { db } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import {
  buildSupportMessageDoc,
  sanitizeFirestoreData,
} from '../../utils/firestoreSupportUtils';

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
  adminName?: string;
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

export default function CipherCustomerSupport({
  supportTickets,
  users,
  selectedSupportTicket,
  setSelectedSupportTicket,
  seenSupportTicketIds,
  setSeenSupportTicketIds,
  adminUid,
  adminName = 'CGA Support Agent',
}: CipherCustomerSupportProps) {
  const [filter, setFilter] = useState<SupportFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [transcript, setTranscript] = useState<any[]>([]);
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const liveTicket = useMemo(() => {
    if (!selectedSupportTicket) return null;
    return supportTickets.find((t) => t.id === selectedSupportTicket.id) || selectedSupportTicket;
  }, [supportTickets, selectedSupportTicket]);

  const matchedUserProfile = useMemo(() => {
    if (!liveTicket || liveTicket.isGuest) return null;
    return (
      users.find(
        (u) => u.id === liveTicket.userId || u.uid === liveTicket.userId || (liveTicket.email && u.email === liveTicket.email)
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

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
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
    return {
      all: supportTickets.length,
      bank: supportTickets.filter(
        (t) => t.bankTransferRequest || t.category === 'bank_transfer_request'
      ).length,
      queued: supportTickets.filter((t) => t.status === 'queued' || t.handlingMode === 'queued')
        .length,
      active: supportTickets.filter(
        (t) => t.status === 'open' || t.status === 'assigned' || t.status === 'reopened' || t.status === 'in-progress'
      ).length,
      resolved: supportTickets.filter((t) => t.status === 'resolved' || t.status === 'closed')
        .length,
    };
  }, [supportTickets]);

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
      senderName: 'CGA Support Desk',
      text,
      createdAtSentinel: serverTimestamp(),
    });
    await setDoc(doc(db, 'support_tickets', ticketId, 'messages', msgId), payload);
  };

  const handleAcceptAndAssign = async (ticket: any) => {
    try {
      await updateDoc(doc(db, 'support_tickets', ticket.id), {
        status: 'assigned',
        handlingMode: 'human',
        assignedAgentUid: adminUid || 'cipher_admin',
        assignedAgentName: adminName,
        unreadForAdmin: false,
        unreadForUser: true,
        updated_at: serverTimestamp(),
      });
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
      await appendAdminSystemMessage(
        ticket.id,
        'You are now connected to our live customer support agent. You can continue chatting with our team here.'
      );
      toast.success('Ticket accepted and assigned to live support.');
    } catch (err: any) {
      toast.error('Failed to assign ticket: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleUpdateTicketState = async (
    ticket: any,
    nextStatus: 'open' | 'pending' | 'resolved' | 'reopened',
    nextHandlingMode?: 'ai' | 'human',
    systemNote?: string
  ) => {
    try {
      const payload: Record<string, any> = {
        status: nextStatus,
        unreadForAdmin: false,
        updated_at: serverTimestamp(),
      };
      if (nextHandlingMode) payload.handlingMode = nextHandlingMode;
      if (nextStatus === 'resolved') payload.unreadForUser = true;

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
      toast.success(`Updated status to ${nextStatus}`);
    } catch (err: any) {
      toast.error('Failed to update status: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveTicket?.id || !replyText.trim() || isSendingReply) return;

    const cleanReply = replyText.trim();
    setIsSendingReply(true);
    try {
      const msgId = `adm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const msgPayload = buildSupportMessageDoc({
        ticketId: liveTicket.id,
        senderType: 'admin',
        senderName: adminName || 'CGA Support Agent',
        senderUid: adminUid || 'cipher_admin',
        text: cleanReply,
        createdAtSentinel: serverTimestamp(),
      });
      await setDoc(doc(db, 'support_tickets', liveTicket.id, 'messages', msgId), msgPayload);

      await updateDoc(
        doc(db, 'support_tickets', liveTicket.id),
        sanitizeFirestoreData({
          status: 'assigned',
          handlingMode: 'human',
          assignedAgentUid: adminUid || 'cipher_admin',
          assignedAgentName: adminName || 'CGA Support Agent',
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
      toast.success('Reply delivered to customer');
    } catch (err: any) {
      toast.error('Failed to send reply: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSendingReply(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary Banner */}
      <div className="p-6 lg:p-8 bg-white/5 border border-white/10 rounded-[32px] flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 relative overflow-hidden backdrop-blur-xl">
        <div className="space-y-1.5 relative z-10">
          <h3 className="text-sm font-black uppercase tracking-[0.2em] text-aura-lime flex items-center gap-2">
            <Headset size={18} /> Customer Support & Live Chat Desk
          </h3>
          <p className="text-[11px] text-aura-muted font-medium">
            Manage AI handovers, queued live support chats, bank transfer account detail requests, and user tickets in real time.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 relative z-10">
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Bank Requests</span>
            <span className="text-lg font-black text-emerald-400 font-mono">{counts.bank}</span>
          </div>
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Queued Live</span>
            <span className="text-lg font-black text-amber-400 font-mono">{counts.queued}</span>
          </div>
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Open / Active</span>
            <span className="text-lg font-black text-rose-400 font-mono">{counts.active}</span>
          </div>
          <div className="px-4 py-2 bg-white/5 border border-white/10 rounded-2xl">
            <span className="text-[9px] font-black uppercase tracking-widest text-white/50 block">Resolved</span>
            <span className="text-lg font-black text-blue-400 font-mono">{counts.resolved}</span>
          </div>
        </div>
      </div>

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
            placeholder="Search name, email, ID, reference..."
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
                          ticket.status === 'resolved' || ticket.status === 'closed'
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
                        {ticket.lastSenderType && (
                          <>
                            <span>•</span>
                            <span className="uppercase font-black text-white/60">
                              Last: {ticket.lastSenderType}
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
        <div className="xl:col-span-7">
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
                      Plan / Purpose: <span className="font-bold">{liveTicket.paymentContext.planName || 'Account Funding'}</span>
                    </p>
                    <p className="text-white/75">
                      Flow: <span className="uppercase font-bold">{liveTicket.paymentContext.flowType || 'invest'}</span>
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
                      Updated: <span className="font-mono">{formatDateLabel(liveTicket.updated_at || liveTicket.created_at)}</span>
                    </p>
                    {liveTicket.assignedAgentName && (
                      <p className="text-emerald-400 font-bold">
                        Assigned Agent: {liveTicket.assignedAgentName}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Action Controls */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleAcceptAndAssign(liveTicket)}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck size={13} /> Accept & Assign
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateTicketState(liveTicket, 'pending', undefined, 'Ticket marked as Pending review.')
                  }
                  className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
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
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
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
                      'Live agent handed conversation back to CGA AI Support.'
                    )
                  }
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-aura-lime text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Bot size={13} /> Return to AI
                </button>
              </div>

              {/* Transcript Window */}
              <div className="bg-black/40 border border-white/10 rounded-2xl p-4 h-[340px] overflow-y-auto space-y-3">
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

                    if (isSystem) {
                      return (
                        <div key={msg.id} className="flex justify-center">
                          <div className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-white/70 text-center max-w-[90%]">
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
                              <span className="text-blue-400">{msg.senderName || 'CGA Agent'}</span>
                            </>
                          ) : isAi ? (
                            <>
                              <Bot size={11} className="text-aura-lime" />
                              <span className="text-aura-lime">CGA AI</span>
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
                <div ref={transcriptEndRef} />
              </div>

              {/* Admin Real-Time Reply Composer */}
              <form onSubmit={handleSendAdminReply} className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a real-time support reply (or send official bank transfer details)..."
                  className="flex-1 bg-black/40 border border-white/15 rounded-2xl px-4 py-3 text-xs text-white placeholder:text-white/35 outline-none focus:border-aura-lime"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || isSendingReply}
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
    </div>
  );
}
