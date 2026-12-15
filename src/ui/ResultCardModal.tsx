import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Share2, X } from 'lucide-react';
import { copyText } from '../utils/clipboard.ts';
import { buildChallengeText, renderResultCard, type ResultCardInput } from './resultCard.ts';

interface ResultCardModalProps {
  input: ResultCardInput;
  onClose: () => void;
}

type CardStatus = 'idle' | 'copied' | 'shared' | 'failed';

/** Post-run share sheet: preview the result card, download it or share it. */
export function ResultCardModal({ input, onClose }: ResultCardModalProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<CardStatus>('idle');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const challenge = buildChallengeText(input);

  useEffect(() => {
    try {
      const canvas = renderResultCard(input);
      canvasRef.current = canvas;
      setDataUrl(canvas.toDataURL('image/png'));
    } catch {
      setDataUrl(null);
    }
    // Only the visible result fields matter; the object identity can change every render.
  }, [input.mazeName, input.timeMs, input.medal, input.modeLabel, input.roomCode, input.isNewBest]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [onClose]);

  const flash = (next: CardStatus) => {
    setStatus(next);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setStatus('idle');
      timerRef.current = null;
    }, 2200);
  };

  const handleDownload = () => {
    if (!dataUrl) {
      flash('failed');
      return;
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'lantern-maze-result.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleShare = async () => {
    const canvas = canvasRef.current;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        if (canvas && typeof navigator.canShare === 'function') {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png'),
          );
          if (blob) {
            const file = new File([blob], 'lantern-maze-result.png', { type: 'image/png' });
            if (navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title: 'Lantern Maze result', text: challenge });
              flash('shared');
              return;
            }
          }
        }
        await navigator.share({ title: 'Lantern Maze', text: challenge });
        flash('shared');
        return;
      } catch {
        // Dismissed: fall through to copying.
      }
    }
    flash((await copyText(challenge)) ? 'copied' : 'failed');
  };

  const handleCopyChallenge = async () => {
    flash((await copyText(challenge)) ? 'copied' : 'failed');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share result"
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-[#06070a]/88 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-[#d4a037]/40 bg-[#12151d] p-4 shadow-2xl sm:p-5"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#f2ece1]">Share Your Result</h2>
            <p className="text-[11px] text-[#9ca3af]">
              Only the result is shown — never the exit or hidden items.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close result card"
            className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 overflow-hidden rounded-xl border border-white/10 bg-[#0a0c10]">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt="Result card preview"
              className="block h-auto w-full"
            />
          ) : (
            <div className="flex h-40 items-center justify-center text-xs text-[#9ca3af]">
              Could not draw the card on this device.
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#d4a037] px-3 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyChallenge()}
            className="col-span-2 flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#d4a037]/35 px-3 py-1.5 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/15"
          >
            <Copy className="h-3 w-3" />
            <span>{status === 'copied' ? 'Challenge copied' : 'Copy Challenge Text'}</span>
          </button>
        </div>

        <p
          role="status"
          className={`mt-2 text-center text-[11px] ${
            status === 'failed' ? 'text-[#f7b08a]' : 'text-[#4ad295]'
          }`}
        >
          {status === 'idle'
            ? challenge
            : status === 'failed'
              ? 'Sharing blocked — copy the challenge text manually.'
              : status === 'shared'
                ? (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3 w-3" /> Shared.
                  </span>
                )
                : (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3 w-3" /> Copied.
                  </span>
                )}
        </p>
      </div>
    </div>
  );
}
