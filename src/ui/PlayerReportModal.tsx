import { Check, Copy, ExternalLink, ShieldAlert, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CONTACT_URL } from '../legal/legalContent.ts';
import { copyText } from '../utils/clipboard.ts';
import { buildPlayerReport } from './reportText.ts';

interface PlayerReportModalProps {
  playerName: string;
  roomCode?: string;
  onClose: () => void;
}

/**
 * Local-only report flow: no server storage, no paid service. The player can
 * edit a reason, copy the pre-filled report and open the developer's contact page.
 */
export function PlayerReportModal({ playerName, roomCode, onClose }: PlayerReportModalProps) {
  const [reason, setReason] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const report = buildPlayerReport({ playerName, roomCode, reason });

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
            <input
              type="text"
              value={reason}
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. harassment in team chat"
              className="mt-1 w-full rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
            />
          </label>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-[#0a0c10] p-3 text-[11px] leading-relaxed text-[#c6c1b8]">
            {report}
          </pre>
          <p className="text-[10px] leading-relaxed text-[#9ca3af]">
            Reports are not sent to or stored by the game. Copy this text and send it to the
            developer, or open the contact page.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/10 px-4 py-3">
          {copyError && (
            <span className="mr-auto text-[10px] text-[#f7b08a]">
              Clipboard blocked — select the text above and copy it manually.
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-4 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy report'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
