import { Smile } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { EmoteKind } from '../../shared/characters.ts';

const LABELS: Record<EmoteKind, string> = { wave: 'Wave', cheer: 'Cheer', dance: 'Dance' };

interface EmoteButtonProps {
  onEmote: (kind: EmoteKind) => void;
  /** Which way the little menu opens. */
  direction?: 'up' | 'down';
  className?: string;
}

/** A small button that opens a three-choice emote menu. One emote costs a single tiny message. */
export function EmoteButton({ onEmote, direction = 'down', className = '' }: EmoteButtonProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`pointer-events-auto relative ${className}`}>
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
        aria-label="Emotes"
        aria-expanded={open}
        title="Emotes"
        className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0e1014]/92 text-[#f2ece1] shadow-lg hover:border-[#d4a037]/60"
      >
        <Smile className="h-4 w-4 text-[#d4a037]" />
      </button>
      {open && (
        <div
          className={`absolute right-0 z-30 flex flex-col gap-1 rounded-xl border border-white/10 bg-[#0e1014]/95 p-1.5 shadow-xl ${
            direction === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {(Object.keys(LABELS) as EmoteKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                onEmote(kind);
                setOpen(false);
              }}
              className="rounded-lg px-3 py-1.5 text-left text-xs font-semibold text-[#c6c1b8] hover:bg-white/10 hover:text-[#f4c55b]"
            >
              {LABELS[kind]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
