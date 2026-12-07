import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronLeft,
  Building2,
  Mail,
  MessageSquare,
  ExternalLink,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  Copy,
  Check,
  Bot
} from 'lucide-react';
import {
  SUPPORT_BANK_REQUEST_EMAIL,
  buildBankTransferRequestMessage,
  formatInvestmentPlanName,
  getEmailBankTransferUrl,
  resolveInvestmentPlanByAmount,
  WhatsAppBankTransferDetails
} from '../services/paymentRouting';
import { useChatbot } from '../contexts/ChatbotContext';
import { cn } from '../lib/utils';

export type IntlBankTransferStage = 'contact' | 'confirm';
export type IntlBankContactChannel = 'chatbot' | 'email';

interface InternationalBankTransferFlowProps {
  amountUsd: number;
  amountLabel?: string;
  planName?: string;
  stage: IntlBankTransferStage;
  contactChannel?: IntlBankContactChannel | null;
  transactionReference: string;
  isSubmitting: boolean;
  onTransactionReferenceChange: (val: string) => void;
  onStageChange: (stage: IntlBankTransferStage) => void;
  onInitiateContact: (channel: IntlBankContactChannel) => void;
  onBackToMethodSelect: () => void;
  onSubmitPayment: () => void;
  transferDetails?: WhatsAppBankTransferDetails;
  flowType?: 'fund' | 'invest';
}

export const InternationalBankTransferFlow: React.FC<InternationalBankTransferFlowProps> = ({
  amountUsd,
  amountLabel = 'Amount to pay:',
  planName,
  stage,
  contactChannel,
  transactionReference,
  isSubmitting,
  onTransactionReferenceChange,
  onStageChange,
  onInitiateContact,
  onBackToMethodSelect,
  onSubmitPayment,
  transferDetails,
  flowType
}) => {
  const { openBankTransferSupport } = useChatbot();
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const resolvedFlowType: 'fund' | 'invest' = flowType || (planName ? 'invest' : 'fund');
  const resolvedPlanLabel =
    resolvedFlowType === 'invest'
      ? resolveInvestmentPlanByAmount(amountUsd, planName || transferDetails?.planName || transferDetails?.plan)
      : formatInvestmentPlanName(planName || transferDetails?.planName || transferDetails?.plan) ||
        'Account Funding';
  const effectiveTransferDetails: WhatsAppBankTransferDetails = {
    ...transferDetails,
    planName: resolvedPlanLabel,
    flowType: resolvedFlowType,
  };
  const emailUrl = getEmailBankTransferUrl(amountUsd, effectiveTransferDetails);
  const requestMessage = buildBankTransferRequestMessage(amountUsd, effectiveTransferDetails);

  const handleCopyMessage = () => {
    try {
      navigator.clipboard.writeText(requestMessage);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2000);
    } catch {}
  };

  const handleConfirmSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!transactionReference.trim()) {
      setValidationError('Please enter your Transaction ID before submitting.');
      return;
    }
    setValidationError(null);
    onSubmitPayment();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-5 pt-1 text-slate-900 dark:text-white"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => {
            if (stage === 'confirm') {
              onStageChange('contact');
            } else {
              onBackToMethodSelect();
            }
          }}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 dark:text-aura-muted dark:hover:text-white transition-colors cursor-pointer py-1.5 px-3 rounded-xl hover:bg-slate-100 dark:hover:bg-white/5"
        >
          <ChevronLeft size={16} />
          <span>Back</span>
        </button>

        <span className="text-[10px] font-black uppercase tracking-widest text-[#009e42] flex items-center gap-1.5">
          <Building2 size={13} />
          Bank Transfer
        </span>
      </div>

      {/* Amount & Plan Summary */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-2">
        <div className="flex justify-between items-center text-xs">
          <span className="text-slate-500 dark:text-aura-muted font-bold uppercase tracking-wider text-[10px]">
            {amountLabel}
          </span>
          <span className="text-[#009e42] font-mono font-black text-sm">
            ${amountUsd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
        {resolvedFlowType === 'invest' || planName ? (
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-500 dark:text-aura-muted font-bold uppercase tracking-wider text-[10px]">
              Allocation Plan:
            </span>
            <span className="text-slate-900 dark:text-white font-bold text-xs uppercase tracking-wide">
              {resolvedPlanLabel}
            </span>
          </div>
        ) : null}
      </div>

      {stage === 'contact' ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight font-serif italic text-slate-900 dark:text-white">
              Request Bank Transfer Details
            </h3>
            <p className="text-xs text-slate-600 dark:text-gray-300 leading-relaxed">
              Select CGA Support Chat or Email below to request official bank details for this transfer. Your request details will be pre-filled automatically.
            </p>
          </div>

          <div className="space-y-3">
            {/* Option 1: CGA Support Chat */}
            <button
              type="button"
              onClick={() => {
                openBankTransferSupport({
                  amountUsd,
                  currency: 'USD',
                  planName: resolvedPlanLabel,
                  transactionReference,
                  flowType: resolvedFlowType,
                });
                onInitiateContact('chatbot');
              }}
              className="w-full p-4 rounded-2xl border border-[#009e42]/30 bg-[#009e42]/10 hover:bg-[#009e42]/15 hover:border-[#009e42]/60 transition-all flex items-center justify-between gap-3 cursor-pointer group text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#009e42] text-white flex items-center justify-center shadow-md shadow-[#009e42]/25 group-hover:scale-105 transition-transform shrink-0">
                  <Bot size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-white">
                      CGA Support Chat
                    </p>
                    <span className="px-1.5 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider bg-[#009e42]/20 text-[#009e42] border border-[#009e42]/30">
                      Instant
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-aura-muted truncate mt-0.5">
                    Request bank details directly in CGA Support Chat
                  </p>
                </div>
              </div>
              <MessageSquare size={16} className="text-[#009e42] group-hover:translate-x-0.5 transition-transform shrink-0" />
            </button>

            {/* Option 2: Email */}
            <a
              href={emailUrl}
              onClick={() => onInitiateContact('email')}
              className="w-full p-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 hover:border-[#009e42]/50 transition-all flex items-center justify-between gap-3 cursor-pointer group text-left"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-[#009e42] flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
                  <Mail size={20} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-white">
                    Email
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-aura-muted truncate mt-0.5 font-mono">
                    {SUPPORT_BANK_REQUEST_EMAIL}
                  </p>
                </div>
              </div>
              <ExternalLink size={16} className="text-slate-400 dark:text-aura-muted group-hover:text-[#009e42] group-hover:translate-x-0.5 transition-all shrink-0" />
            </a>
          </div>

          <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-aura-muted">
            <button
              type="button"
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer font-semibold"
            >
              {copiedMessage ? <Check size={13} className="text-[#009e42]" /> : <Copy size={13} />}
              <span>{copiedMessage ? 'Request message copied' : 'Copy request message'}</span>
            </button>

            <button
              type="button"
              onClick={() => onStageChange('confirm')}
              className="inline-flex items-center gap-1 text-[#009e42] hover:underline font-bold cursor-pointer"
            >
              <span>Already requested?</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleConfirmSubmit} className="space-y-5">
          {/* Active request notice */}
          <div className="p-3.5 rounded-2xl bg-[#009e42]/10 border border-[#009e42]/25 flex items-start gap-3">
            <ShieldCheck size={18} className="text-[#009e42] shrink-0 mt-0.5" />
            <div className="space-y-1 text-left">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {contactChannel === 'email'
                  ? 'Email Bank Details Request Ready'
                  : contactChannel === 'chatbot'
                  ? 'Bank Transfer Request Sent to CGA Support Chat'
                  : 'Bank Transfer Verification'}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-gray-300 leading-relaxed">
                Complete your transfer using the bank details provided by support, then submit your Transaction ID below.
              </p>
            </div>
          </div>

          {/* Required Payment Confirmation Copy */}
          <div className="space-y-1.5">
            <h3 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white font-serif italic">
              I Have Made the Payment
            </h3>
            <p className="text-xs text-slate-600 dark:text-gray-300 leading-relaxed">
              Once you have completed your payment, enter your transaction ID below to submit your payment for verification.
            </p>
          </div>

          {/* Transaction ID Input */}
          <div className="space-y-2">
            <label
              htmlFor="intl-bank-tx-id"
              className="block text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-aura-muted ml-1"
            >
              Transaction ID
            </label>
            <input
              id="intl-bank-tx-id"
              type="text"
              value={transactionReference}
              onChange={(e) => {
                onTransactionReferenceChange(e.target.value);
                if (validationError && e.target.value.trim()) {
                  setValidationError(null);
                }
              }}
              placeholder="Enter your transaction ID"
              className={cn(
                "w-full bg-slate-50 dark:bg-black/40 border rounded-xl px-4 py-3.5 text-sm font-mono outline-none transition-all text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/30",
                validationError
                  ? "border-red-500 focus:border-red-500"
                  : "border-slate-200 dark:border-white/10 focus:border-[#009e42]"
              )}
              autoComplete="off"
            />
            {validationError && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-red-500 ml-1">
                <AlertCircle size={13} className="shrink-0" />
                <span>{validationError}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-4 bg-[#009e42] hover:bg-[#02d147] active:bg-[#008236] disabled:opacity-50 text-white font-black uppercase tracking-[0.18em] text-xs rounded-2xl shadow-xl shadow-[#009e42]/20 transition-all duration-200 cursor-pointer"
          >
            {isSubmitting ? 'Submitting Payment...' : 'I Have Made Payment'}
          </button>

          <div className="text-center">
            <button
              type="button"
              onClick={() => onStageChange('contact')}
              className="text-[11px] font-semibold text-slate-500 dark:text-aura-muted hover:text-[#009e42] transition-colors cursor-pointer"
            >
              Need the bank details again? Open CGA Support Chat or Email
            </button>
          </div>
        </form>
      )}
    </motion.div>
  );
};
