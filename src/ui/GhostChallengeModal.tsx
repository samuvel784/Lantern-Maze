import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Ghost, Upload, X } from 'lucide-react';
import { formatStopwatch } from '../../shared/mazeMechanics.ts';
import { copyText } from '../utils/clipboard.ts';
import {
  clearChallengeGhostTrace,
  decodeGhostChallenge,
  encodeGhostChallenge,
  hasChallengeGhostTrace,
  loadChallengeGhostTrace,
  loadGhostTrace,
  MAX_GHOST_CHALLENGE_CHARS,
  saveChallengeGhostTrace,
} from '../storage/GhostStorage.ts';

interface GhostChallengeModalProps {
  mazeId: string;
  mazeName: string;
  relicHunt: boolean;
  onClose: () => void;
}

type Status = { kind: 'ok' | 'error'; text: string } | null;

/**
 * Share a recorded ghost with a friend as a code/file, or import theirs.
 * Everything stays on the device: no server, no account.
 */
export function GhostChallengeModal({ mazeId, mazeName, relicHunt, onClose }: GhostChallengeModalProps) {
  const [code, setCode] = useState('');
  const [importCode, setImportCode] = useState('');
  const [status, setStatus] = useState<Status>(null);
  const [hasImported, setHasImported] = useState(() => hasChallengeGhostTrace(mazeId, relicHunt));
  const [codeVersion, setCodeVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Recompute both values together so the share code and the "active" note
    // always describe the same stored ghost, even after an import or a clear.
    setHasImported(hasChallengeGhostTrace(mazeId, relicHunt));
    void (async () => {
      const trace =
        loadChallengeGhostTrace(mazeId, relicHunt) ?? loadGhostTrace(mazeId, relicHunt);
      if (!trace) {
        if (!cancelled) setCode('');
        return;
      }
      try {
        const encoded = await encodeGhostChallenge(trace, relicHunt);
        if (!cancelled) setCode(encoded);
      } catch {
        if (!cancelled) setCode('');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mazeId, relicHunt, codeVersion]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopy = async () => {
    if (!code) return;
    setStatus(
      (await copyText(code))
        ? { kind: 'ok', text: 'Ghost code copied. Send it to a friend.' }
        : { kind: 'error', text: 'Clipboard blocked — select the code and copy it manually.' },
    );
  };

  const handleDownload = () => {
    if (!code) return;
    try {
      const blob = new Blob([code], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `lantern-ghost-${mazeId}.txt`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setStatus({ kind: 'ok', text: 'Ghost file downloaded.' });
    } catch {
      setStatus({ kind: 'error', text: 'Could not create the ghost file.' });
    }
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_GHOST_CHALLENGE_CHARS) {
      setStatus({ kind: 'error', text: 'That file is too large to be a ghost code.' });
      return;
    }
    try {
      setImportCode(await file.text());
      setStatus({ kind: 'ok', text: 'Ghost file loaded. Press Import Ghost.' });
    } catch {
      setStatus({ kind: 'error', text: 'Could not read that file.' });
    }
  };

  const handleImport = async () => {
    if (!importCode.trim()) return;
    setBusy(true);
    const decoded = await decodeGhostChallenge(importCode);
    setBusy(false);
    if (!decoded) {
      setStatus({ kind: 'error', text: 'That is not a valid Lantern Maze ghost code.' });
      return;
    }
    saveChallengeGhostTrace(decoded.trace);
    // The modal may be open for a different maze than the one the code belongs
    // to; the effect re-reads the selected maze rather than assuming the import
    // applied here, and refreshes the share code at the same time.
    setCodeVersion((v) => v + 1);
    setStatus({
      kind: 'ok',
      text: `Imported a ${formatStopwatch(decoded.trace.bestTimeMs)} ghost for ${
        decoded.trace.mazeId === mazeId ? mazeName : decoded.trace.mazeId
      }. It races whenever you play that maze in Solo.`,
    });
  };

  const handleClear = () => {
    clearChallengeGhostTrace(mazeId, relicHunt);
    setCodeVersion((v) => v + 1);
    setStatus({ kind: 'ok', text: 'Imported ghost cleared. Your own PB ghost is used again.' });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ghost challenge"
      onClick={onClose}
      className="fixed inset-0 z-[72] flex items-center justify-center bg-[#06070a]/86 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#38bdf8]/35 bg-[#12151d] p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#38bdf8]/40 bg-[#0d1822] text-[#7dd3fc]">
              <Ghost className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#f2ece1]">Ghost Challenge</h2>
              <p className="text-[11px] text-[#9ca3af]">
                {mazeName} · share your run, race a friend&apos;s
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close ghost challenge"
            className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <section className="mb-4 rounded-xl border border-white/10 bg-[#0e1015] p-3">
          <h3 className="mb-1.5 text-xs font-semibold text-[#7dd3fc]">Share my ghost</h3>
          {code ? (
            <>
              <textarea
                readOnly
                value={code}
                aria-label="Ghost challenge code"
                className="h-24 w-full resize-none rounded-lg border border-white/10 bg-[#0a0c10] p-2 font-mono-tabular text-[10px] text-[#c6c1b8]"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-medium text-[#f2ece1] hover:border-[#38bdf8]/60"
                >
                  <Copy className="h-3 w-3" />
                  <span>Copy Code</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-medium text-[#f2ece1] hover:border-[#38bdf8]/60"
                >
                  <Download className="h-3 w-3" />
                  <span>Download File</span>
                </button>
              </div>
            </>
          ) : (
            <p className="text-[11px] leading-relaxed text-[#9ca3af]">
              No ghost recorded for this maze yet. Finish a Solo run to record one.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-white/10 bg-[#0e1015] p-3">
          <h3 className="mb-1.5 text-xs font-semibold text-[#7dd3fc]">Race a friend&apos;s ghost</h3>
          <textarea
            value={importCode}
            onChange={(e) => setImportCode(e.target.value)}
            maxLength={MAX_GHOST_CHALLENGE_CHARS}
            placeholder="Paste a ghost code here…"
            aria-label="Ghost code to import"
            className="h-20 w-full resize-none rounded-lg border border-white/10 bg-[#0a0c10] p-2 font-mono-tabular text-[10px] text-[#f2ece1] focus:border-[#38bdf8] focus:outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !importCode.trim()}
              onClick={() => void handleImport()}
              className="flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#38bdf8]/20 px-3 py-1.5 text-[11px] font-semibold text-[#7dd3fc] hover:bg-[#38bdf8]/30 disabled:opacity-45"
            >
              <Upload className="h-3 w-3" />
              <span>{busy ? 'Importing…' : 'Import Ghost'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-[11px] font-medium text-[#f2ece1] hover:border-[#38bdf8]/60"
            >
              <Upload className="h-3 w-3" />
              <span>From File</span>
            </button>
            {hasImported && (
              <button
                type="button"
                onClick={handleClear}
                className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#e86a28]/40 px-3 py-1.5 text-[11px] font-medium text-[#f7b08a] hover:bg-[#e86a28]/15"
              >
                <X className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.lmghost,text/plain,application/json"
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {hasImported && (
            <p className="mt-2 text-[10px] text-[#7dd3fc]">
              A friend&apos;s ghost is active for this maze and replaces your PB ghost until cleared.
            </p>
          )}
        </section>

        {status && (
          <p
            role="status"
            className={`mt-3 flex items-center gap-1 text-[11px] ${
              status.kind === 'error' ? 'text-[#f7b08a]' : 'text-[#4ad295]'
            }`}
          >
            {status.kind === 'ok' && <Check className="h-3 w-3" />}
            <span>{status.text}</span>
          </p>
        )}
      </div>
    </div>
  );
}
