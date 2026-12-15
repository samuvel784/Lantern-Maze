import { useEffect, useRef, useState } from 'react';
import { Check, Copy, QrCode, Share2, X } from 'lucide-react';
import { copyText } from '../utils/clipboard.ts';
import { buildInviteUrl, shareInvite } from '../utils/invite.ts';

interface InviteModalProps {
  roomCode: string;
  onClose: () => void;
}

type QrFactory = (typeNumber: number, errorCorrection: 'L' | 'M' | 'Q' | 'H') => {
  addData(data: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
};

type CopyStatus = 'idle' | 'copied' | 'shared' | 'failed';

/**
 * Friends-only invite sheet: QR code, share sheet and plain copy. The QR
 * library is loaded on demand so the main game bundle stays small.
 */
export function InviteModal({ roomCode, onClose }: InviteModalProps) {
  const [modules, setModules] = useState<boolean[][] | null>(null);
  const [status, setStatus] = useState<CopyStatus>('idle');
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const url = buildInviteUrl(roomCode);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const mod = (await import('qrcode-generator')) as unknown as {
          default?: QrFactory;
        };
        const factory = mod.default ?? (mod as unknown as QrFactory);
        const qr = factory(0, 'M');
        qr.addData(url);
        qr.make();
        const count = qr.getModuleCount();
        const grid: boolean[][] = [];
        for (let row = 0; row < count; row++) {
          const cells: boolean[] = [];
          for (let col = 0; col < count; col++) cells.push(qr.isDark(row, col));
          grid.push(cells);
        }
        if (!cancelled) setModules(grid);
      } catch {
        // No QR: the link and code below still work.
        if (!cancelled) setModules(null);
      }
    })();
    return () => {
      cancelled = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [url]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const flash = (next: CopyStatus) => {
    setStatus(next);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setStatus('idle');
      timerRef.current = null;
    }, 2200);
  };

  const handleShare = async () => {
    const result = await shareInvite(roomCode);
    flash(result === 'shared' ? 'shared' : result === 'copied' ? 'copied' : 'failed');
  };

  const handleCopyLink = async () => {
    flash((await copyText(url)) ? 'copied' : 'failed');
  };

  const handleCopyCode = async () => {
    flash((await copyText(roomCode)) ? 'copied' : 'failed');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Invite friends"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#06070a]/85 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[#d4a037]/40 bg-[#12151d] p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d4a037]/45 bg-[#1a1d26] text-[#f4c55b]">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#f2ece1]">Invite Friends</h2>
              <p className="font-mono-tabular text-xs tracking-widest text-[#f4c55b]">{roomCode}</p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close invite"
            className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex justify-center rounded-xl border border-white/10 bg-white p-3">
          {modules ? (
            <svg
              role="img"
              aria-label={`QR code for squad ${roomCode}`}
              viewBox={`0 0 ${modules.length} ${modules.length}`}
              className="h-44 w-44"
              shapeRendering="crispEdges"
            >
              {modules.map((row, r) =>
                row.map((dark, c) =>
                  dark ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#000" /> : null,
                ),
              )}
            </svg>
          ) : (
            <div className="flex h-44 w-44 items-center justify-center text-center text-[11px] text-[#6b7280]">
              QR unavailable — share the link instead.
            </div>
          )}
        </div>

        <p className="mb-3 break-all rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 font-mono-tabular text-[10px] text-[#c6c1b8]">
          {url}
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#d4a037] px-3 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share Invite</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{status === 'copied' ? 'Copied' : 'Copy Link'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            className="col-span-2 flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#d4a037]/35 px-3 py-1.5 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/15"
          >
            <Copy className="h-3 w-3" />
            <span>Copy Room Code</span>
          </button>
        </div>

        <p
          role="status"
          className={`mt-2 flex items-center justify-center gap-1 text-[11px] ${
            status === 'failed' ? 'text-[#f7b08a]' : 'text-[#4ad295]'
          }`}
        >
          {status === 'idle' ? (
            'Friends join with the link, QR code or room code.'
          ) : status === 'failed' ? (
            'Clipboard blocked — select the link above and copy it manually.'
          ) : status === 'shared' ? (
            <>
              <Check className="h-3 w-3" /> Invite shared.
            </>
          ) : (
            <>
              <Check className="h-3 w-3" /> Invite link copied.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
