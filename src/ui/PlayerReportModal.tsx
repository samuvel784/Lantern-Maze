import { Check, Copy, ExternalLink, Send, ShieldAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CONTACT_URL } from '../legal/legalContent.ts';
import type { ActionAck, PlayerReportReceipt } from '../../shared/types.ts';
import { copyText } from '../utils/clipboard.ts';
import { buildPlayerReport } from './reportText.ts';

interface PlayerReportModalProps {
  playerName: string;
  roomCode?: string;
  /** Sends the report to the multiplayer server. Omitted in offline/copy-only contexts. */
  onSubmit?: (reason: string) => Promise<ActionAck<PlayerReportReceipt>>;
  onClose: () => void;
}

type SubmitState = 'idle' | 'sending' | 'sent' | 'error';

/**
 * Player report flow. The primary action sends the report to the server, where
 * it is stored for up to 30 days for the developer to review. Copying the text
 * and opening the contact page stay available as fallbacks.
 */
export function PlayerReportModal({
  playerName,
  roomCode,
  onSubmit,
  onClose,
}: PlayerReportModalProps) {
  const [reason, setReason] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [submitState, setSubmitState] = useState<SubmitState>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PlayerReportReceipt | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const mountedRef = useRef(true);
  const report = buildPlayerReport({ playerName, roomCode, reason });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = document.getElementById('player-report-dialog');
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      previousFocus?.focus?.();
    };
  }, []);

  const copy = async () => {
    setCopyError(false);
    if (await copyText(report)) {
      setCopied(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 1800);
    } else {
      setCopyError(true);
    }
  };

  const submit = async () => {
    if (!onSubmit || submitState === 'sending' || submitState === 'sent') return;
    setSubmitState('sending');
    setSubmitError(null);
    try {
      const res = await onSubmit(reason.trim());
      if (!mountedRef.current) return;
      if (res.ok && res.data) {
        setReceipt(res.data);
        setSubmitState('sent');
      } else {
        setSubmitError(res.error || 'Could not send the report right now.');
        setSubmitState('error');
      }
    } catch {
      if (!mountedRef.current) return;
      setSubmitError('Could not send the report right now. Check your connection and try again.');
      setSubmitState('error');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Report ${playerName}`}
      onClick={onClose}
      className="absolute inset-0 z-[80] flex items-center justify-center bg-[#07090d]/85 p-3 sm:p-5"
    >
      <div
        id="player-report-dialog"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#d4a037]/40 bg-[#12151c] shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#d4a037]" />
            <h2 className="font-display text-base font-bold text-[#f2ece1]">
              Report {playerName}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close report"
            className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <label className="block text-[11px] font-semibold text-[#c6c1b8]">
            What happened? (optional)
            <textarea
              value={reason}
              maxLength={300}
              rows={2}
              disabled={submitState === 'sent'}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. harassment in team chat"
              className="mt-1 w-full resize-none rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none disabled:opacity-60"
            />
          </label>
          <p className="text-[10px] leading-relaxed text-[#9ca3af]">
            Sending includes your explorer name, this player&apos;s name, the room code, the time
            and your text above. Reports are kept for up to 30 days and reviewed by the developer.
            Do not include personal details about yourself or anyone else.
          </p>

          {submitState === 'sent' && receipt && (
            <div
              role="status"
              className="rounded-lg border border-[#4ad295]/40 bg-[#0d1c16] px-3 py-2 text-[11px] leading-relaxed text-[#7ee7bf]"
            >
              Report saved for review. Reference: <span className="font-mono">{receipt.reportId}</span>
              . Keep this reference if you contact the developer about it.
            </div>
          )}
          {submitState === 'error' && submitError && (
            <div
              role="alert"
              className="rounded-lg border border-[#e86a28]/45 bg-[#1c110e] px-3 py-2 text-[11px] leading-relaxed text-[#f7b08a]"
            >
              {submitError} You can copy the report below and send it through the contact page
              instead.
            </div>
          )}

          <details className="rounded-lg border border-white/10 bg-[#0a0c10] p-2">
            <summary className="cursor-pointer text-[11px] font-semibold text-[#c6c1b8]">
              Copyable report text
            </summary>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed text-[#c6c1b8]">
              {report}
            </pre>
          </details>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/10 px-4 py-3">
          {copyError && (
            <span className="mr-auto text-[10px] text-[#f7b08a]">
              Clipboard blocked - select the text above and copy it manually.
            </span>
          )}
          <a
            href={CONTACT_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Contact page</span>
          </a>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/50"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy report'}</span>
          </button>
          <button
            type="button"
            disabled={!onSubmit || submitState === 'sending' || submitState === 'sent'}
            onClick={() => void submit()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-4 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046] disabled:cursor-default disabled:opacity-55"
          >
            <Send className="h-3.5 w-3.5" />
            <span>
              {submitState === 'sending'
                ? 'Sending...'
                : submitState === 'sent'
                  ? 'Report sent'
                  : 'Send report'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
