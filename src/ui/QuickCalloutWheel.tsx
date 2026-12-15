import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Eye,
  Flag,
  Hand,
  HelpCircle,
  Navigation,
  X,
} from 'lucide-react';
import {
  QUICK_CALLOUT_PRESETS,
  type QuickCalloutPreset,
  type QuickCalloutTone,
} from '../../shared/callouts.ts';
import type { QuickCalloutId } from '../../shared/types.ts';

interface QuickCalloutWheelProps {
  touchActive: boolean;
  onSelectCallout: (calloutId: QuickCalloutId) => void;
  onClose: () => void;
}

const TONE_ACCENT: Record<QuickCalloutTone, string> = {
  guide: '#d4a037',
  exit: '#f4c55b',
  alert: '#e86a28',
  support: '#93c5fd',
};

function CalloutIcon({ id, className }: { id: QuickCalloutId; className?: string }): ReactNode {
  if (id === 'follow_me') return <Navigation className={className} />;
  if (id === 'found_exit') return <Flag className={className} />;
  if (id === 'look_here') return <Eye className={className} />;
  if (id === 'dead_end') return <AlertTriangle className={className} />;
  if (id === 'need_help') return <HelpCircle className={className} />;
  return <Hand className={className} />;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
): string {
  const p1 = polarToCartesian(cx, cy, outerR, startDeg);
  const p2 = polarToCartesian(cx, cy, outerR, endDeg);
  const p3 = polarToCartesian(cx, cy, innerR, endDeg);
  const p4 = polarToCartesian(cx, cy, innerR, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function QuickCalloutWheel({
  touchActive,
  onSelectCallout,
  onClose,
}: QuickCalloutWheelProps) {
  const [hoveredId, setHoveredId] = useState<QuickCalloutId | null>(null);

  const count = QUICK_CALLOUT_PRESETS.length;
  const sliceSpan = 360 / count;
  const cx = 150;
  const cy = 150;
  const innerR = 46;
  const outerR = 142;
  const labelR = 96;

  const activePreset: QuickCalloutPreset | undefined = QUICK_CALLOUT_PRESETS.find(
    (p) => p.id === hoveredId,
  );

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#06070a]/72"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-label="Quick Callout Wheel"
    >
      <div
        className="relative flex h-[232px] w-[232px] sm:h-[288px] sm:w-[288px] items-center justify-center select-none"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <svg
          viewBox="0 0 300 300"
          className="h-full w-full drop-shadow-[0_14px_32px_rgba(0,0,0,0.72)]"
          aria-hidden="true"
        >
          <circle
            cx={cx}
            cy={cy}
            r={outerR + 3}
            fill="none"
            stroke="rgba(212, 160, 55, 0.28)"
            strokeWidth="1.5"
          />
          {QUICK_CALLOUT_PRESETS.map((preset, idx) => {
            const centerAngle = -90 + idx * sliceSpan;
            const startAngle = centerAngle - sliceSpan / 2 + 1.8;
            const endAngle = centerAngle + sliceSpan / 2 - 1.8;
            const isActive = hoveredId === preset.id;
            const accent = TONE_ACCENT[preset.tone];

            return (
              <path
                key={preset.id}
                d={describeAnnularSector(cx, cy, innerR, outerR, startAngle, endAngle)}
                fill={isActive ? 'rgba(28, 32, 42, 0.97)' : 'rgba(14, 16, 20, 0.92)'}
                stroke={isActive ? accent : 'rgba(255, 255, 255, 0.14)'}
                strokeWidth={isActive ? 2.4 : 1.1}
                className="transition-colors duration-100"
              />
            );
          })}
        </svg>

        {QUICK_CALLOUT_PRESETS.map((preset, idx) => {
          const centerAngle = -90 + idx * sliceSpan;
          const pt = polarToCartesian(cx, cy, labelR, centerAngle);
          const leftPct = (pt.x / 300) * 100;
          const topPct = (pt.y / 300) * 100;
          const isActive = hoveredId === preset.id;
          const accent = TONE_ACCENT[preset.tone];

          return (
            <button
              key={preset.id}
              type="button"
              onMouseEnter={() => setHoveredId(preset.id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === preset.id ? null : prev))}
              onFocus={() => setHoveredId(preset.id)}
              onClick={() => onSelectCallout(preset.id)}
              aria-label={`Send callout: ${preset.label}`}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                transform: `translate(-50%, -50%) scale(${isActive ? 1.06 : 1})`,
              }}
              className="absolute flex h-[54px] w-[72px] sm:h-[64px] sm:w-[86px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-center transition-transform duration-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f4c55b]"
            >
              <span style={{ color: accent }}>
                <CalloutIcon id={preset.id} className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold leading-tight text-[#f2ece1] whitespace-nowrap">
                {preset.shortLabel}
              </span>
              {!touchActive && (
                <span className="font-mono-tabular text-[9px] text-[#9ca3af]">
                  {preset.hotkey}
                </span>
              )}
            </button>
          );
        })}

        {/* Central Hub: Active Preview or Cancel */}
        <button
          type="button"
          onClick={() => {
            if (activePreset) onSelectCallout(activePreset.id);
            else onClose();
          }}
          aria-label={activePreset ? `Send callout: ${activePreset.label}` : 'Close callout wheel'}
          className="absolute flex h-[74px] w-[74px] sm:h-[86px] sm:w-[86px] flex-col items-center justify-center rounded-full border border-[#d4a037]/50 bg-[#0e1014]/96 px-2 text-center shadow-lg hover:border-[#f4c55b]"
        >
          {activePreset ? (
            <>
              <span
                className="text-[10px] sm:text-[11px] font-semibold leading-tight text-[#f2ece1]"
                style={{ color: TONE_ACCENT[activePreset.tone] }}
              >
                {activePreset.label}
              </span>
              <span className="mt-0.5 text-[9px] text-[#9ca3af]">Click to send</span>
            </>
          ) : (
            <>
              <X className="h-4 w-4 text-[#d4a037]" />
              <span className="mt-0.5 text-[10px] font-medium text-[#f2ece1]">
                {touchActive ? 'Cancel' : 'Esc / C'}
              </span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
