import { Maximize2, Smartphone } from 'lucide-react';

interface RotateLandscapeOverlayProps {
  isPlaying: boolean;
  fullscreenSupported: boolean;
  onLockLandscape: () => void;
}

export function RotateLandscapeOverlay({
  isPlaying,
  fullscreenSupported,
  onLockLandscape,
}: RotateLandscapeOverlayProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotate-landscape-title"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#07090d] p-6 text-center"
    >
      <div className="w-full max-w-sm rounded-xl border border-[#d4a037]/40 bg-[#12151c] p-6 shadow-2xl">
        {/* Animated Rotate-Device Icon */}
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-xl border border-[#d4a037]/35 bg-[#d4a037]/10">
          <Smartphone
            className="h-8 w-8 text-[#f4c55b] animate-[spin_2.4s_ease-in-out_infinite]"
            style={{ animationName: 'rotateDeviceHint' }}
          />
        </div>

        <style>{`
          @keyframes rotateDeviceHint {
            0%, 20% { transform: rotate(0deg); }
            55%, 80% { transform: rotate(-90deg); }
            100% { transform: rotate(0deg); }
          }
        `}</style>

        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d4a037]">
          Landscape Mode Required
        </p>
        <h2
          id="rotate-landscape-title"
          className="font-display mt-1.5 text-lg font-bold text-[#f2ece1]"
        >
          Please rotate your device to landscape mode.
        </h2>
        <p className="mt-2.5 text-xs leading-relaxed text-[#9ca3af]">
          {isPlaying
            ? 'Gameplay is paused while your screen is in portrait orientation. Turn your device sideways to resume automatically.'
            : 'Turn your device sideways for widescreen 3D navigation and dual-thumb touch controls.'}
        </p>

        {fullscreenSupported && (
          <button
            type="button"
            onClick={onLockLandscape}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4a037] px-4 py-3 text-sm font-semibold text-[#0e1014] hover:bg-[#e2b046] whitespace-nowrap shrink-0"
          >
            <Maximize2 className="h-4 w-4 shrink-0" />
            <span>Enter Landscape Fullscreen</span>
          </button>
        )}
      </div>
    </div>
  );
}
