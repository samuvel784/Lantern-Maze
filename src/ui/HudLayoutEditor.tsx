import {
  Check,
  ChevronUp,
  Crosshair,
  Flame,
  FlipHorizontal2,
  Lock,
  MessageSquare,
  Move,
  Plus,
  Radio,
  RotateCcw,
  Smile,
  Trash2,
  Users,
  Wind,
  X,
} from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  HUD_CONTROL_IDS,
  HUD_CONTROL_META,
  cloneDefaultHudLayout,
  type CustomHudLayout,
  type HudControlId,
} from '../storage/SettingsStorage.ts';

interface HudLayoutEditorProps {
  initialLayout: CustomHudLayout;
  onSave: (next: CustomHudLayout) => void;
  onCancel: () => void;
}

const MIN_X = 0.06;
const MAX_X = 0.94;
const MIN_Y = 0.14;
const MAX_Y = 0.91;

const chip = 'flex h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-[#0e1014]/90 px-2.5 text-xs font-medium text-[#f2ece1]';

/** Simple look-alikes of the real controls, so the editor stays light. */
const PREVIEWS: Record<HudControlId, ReactNode> = {
  joystick: (
    <div className="flex flex-col items-center">
      <div className="flex h-11 w-11 flex-col items-center justify-center rounded-full border border-[#d4a037]/70 bg-[#0e1014]/90 text-[#f2ece1]">
        <Wind className="h-4 w-4 text-[#f4c55b]" />
        <span className="text-[8px] font-bold uppercase leading-none">Run</span>
      </div>
      <div className="my-1.5 h-4 w-1 rounded-full bg-[#d4a037]/50" />
      <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-white/25 bg-[#0e1014]/85">
        <ChevronUp className="absolute top-1 h-3 w-3 text-[#d4a037]/75" />
        <div className="h-9 w-9 rounded-full border border-[#f4c55b]/85 bg-[#d4a037]/85" />
      </div>
    </div>
  ),
  flare: (
    <div className={chip}>
      <Flame className="h-3.5 w-3.5 text-[#fb923c]" />
      <span>Flare</span>
    </div>
  ),
  ping: (
    <div className={chip}>
      <Crosshair className="h-3.5 w-3.5 text-[#38bdf8]" />
      <span>Ping</span>
    </div>
  ),
  emote: (
    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-[#0e1014]/90">
      <Smile className="h-4 w-4 text-[#d4a037]" />
    </div>
  ),
  comms: (
    <div className="flex items-center gap-1.5">
      <div className={chip}>
        <Radio className="h-4 w-4 text-[#d4a037]" />
        <span>Callout</span>
      </div>
      <div className={chip}>
        <MessageSquare className="h-4 w-4 text-[#d4a037]" />
        <span>Chat</span>
      </div>
    </div>
  ),
  squad: (
    <div className="min-w-[150px] rounded-xl border border-white/20 bg-[#0e1014]/90 px-2.5 py-1.5 text-[11px] text-[#f2ece1]">
      <div className="mb-1 flex items-center gap-1 text-[10px] text-[#9ca3af]">
        <Users className="h-3 w-3 text-[#d4a037]" />
        <span>Squad (3/4)</span>
      </div>
      <div className="space-y-0.5 text-[#c6c1b8]">
        <div>Teammate 1</div>
        <div>Teammate 2</div>
      </div>
    </div>
  ),
};

export function HudLayoutEditor({ initialLayout, onSave, onCancel }: HudLayoutEditorProps) {
  const [draft, setDraft] = useState<CustomHudLayout>(() => ({
    customized: initialLayout.customized,
    controls: Object.fromEntries(
      HUD_CONTROL_IDS.map((id) => [id, { ...initialLayout.controls[id] }]),
    ) as CustomHudLayout['controls'],
  }));
  const [selectedId, setSelectedId] = useState<HudControlId>('joystick');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: HudControlId; pointerId: number; offsetX: number; offsetY: number } | null>(null);

  const selected = draft.controls[selectedId];
  const selectedMeta = HUD_CONTROL_META[selectedId];
  const hiddenIds = HUD_CONTROL_IDS.filter((id) => draft.controls[id].hidden);

  const patch = (id: HudControlId, change: Partial<CustomHudLayout['controls'][HudControlId]>) =>
    setDraft((prev) => ({
      customized: true,
      controls: { ...prev.controls, [id]: { ...prev.controls[id], ...change } },
    }));

  const handlePointerDown = (id: HudControlId, e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return; // left button / touch only
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const current = draft.controls[id];
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      offsetX: e.clientX - (rect.left + current.x * rect.width),
      offsetY: e.clientY - (rect.top + current.y * rect.height),
    };
    setSelectedId(id);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (id: HudControlId, e: ReactPointerEvent<HTMLDivElement>) => {
    const active = dragRef.current;
    if (!active || active.id !== id || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(MIN_X, Math.min(MAX_X, (e.clientX - active.offsetX - rect.left) / rect.width));
    const y = Math.max(MIN_Y, Math.min(MAX_Y, (e.clientY - active.offsetY - rect.top) / rect.height));
    patch(id, { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) });
  };

  const handlePointerEnd = (id: HudControlId, e: ReactPointerEvent<HTMLDivElement>) => {
    const active = dragRef.current;
    if (!active || active.id !== id || active.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
  };

  const handleMirror = () =>
    setDraft((prev) => ({
      customized: true,
      controls: Object.fromEntries(
        HUD_CONTROL_IDS.map((id) => [id, { ...prev.controls[id], x: Number((1 - prev.controls[id].x).toFixed(4)) }]),
      ) as CustomHudLayout['controls'],
    }));

  const button =
    'inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-[#14171f] px-2.5 py-1.5 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60';

  return (
    <div
      ref={stageRef}
      className="safe-area-hud fixed inset-0 z-50 overflow-hidden bg-[#080a0f]/92 select-none touch-none"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(212,160,55,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(212,160,55,0.22) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Toolbar */}
      <div className="relative z-20 mx-auto mt-1 flex w-full max-w-4xl flex-wrap items-center justify-between gap-1.5 rounded-xl border border-white/15 bg-[#0e1015]/96 px-3 py-1.5 shadow-2xl sm:mt-2">
        <div className="flex min-w-0 items-center gap-2">
          <Move className="h-4 w-4 shrink-0 text-[#d4a037]" />
          <div className="min-w-0">
            <h2 className="truncate text-xs font-bold text-[#f2ece1] sm:text-sm">Customize Controls</h2>
            <p className="hidden text-[11px] text-[#9ca3af] sm:block">Drag a control to move it. Select one to resize or remove it.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#14171f] px-2.5 py-1">
            <span className="whitespace-nowrap text-[11px] text-[#c6c1b8]">{selectedMeta.label}</span>
            <input
              type="range"
              aria-label="Selected control size"
              min={0.75}
              max={1.35}
              step={0.05}
              value={selected.scale}
              onChange={(e) => patch(selectedId, { scale: Number(e.target.value) })}
              className="w-20 accent-[#d4a037]"
            />
            <span className="font-mono-tabular w-9 text-right text-[11px] text-[#f4c55b]">
              {Math.round(selected.scale * 100)}%
            </span>
          </div>

          {selectedMeta.locked ? (
            <span
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#d4a037]/40 bg-[#1a160d] px-2.5 text-[11px] font-semibold text-[#f4c55b]"
              title="Essential control: you can move and resize it, but not remove it."
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Essential</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => patch(selectedId, { hidden: true })}
              className={`${button} hover:border-[#ef4444]/60`}
              title="Remove this control from the screen"
            >
              <Trash2 className="h-3.5 w-3.5 text-[#f87171]" />
              <span>Remove</span>
            </button>
          )}

          <button type="button" onClick={handleMirror} className={button} title="Mirror left and right">
            <FlipHorizontal2 className="h-3.5 w-3.5 text-[#d4a037]" />
            <span className="hidden md:inline">Mirror</span>
          </button>
          <button type="button" onClick={() => setDraft(cloneDefaultHudLayout())} className={button}>
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
          <button type="button" onClick={onCancel} className={`${button} text-[#c6c1b8]`}>
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cancel</span>
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#d4a037] px-3.5 py-1.5 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </div>

      {/* Draggable controls */}
      {HUD_CONTROL_IDS.map((id) => {
        const placement = draft.controls[id];
        if (placement.hidden) return null;
        return (
          <div
            key={id}
            onPointerDown={(e) => handlePointerDown(id, e)}
            onPointerMove={(e) => handlePointerMove(id, e)}
            onPointerUp={(e) => handlePointerEnd(id, e)}
            onPointerCancel={(e) => handlePointerEnd(id, e)}
            style={{
              left: `${placement.x * 100}%`,
              top: `${placement.y * 100}%`,
              transform: `translate(-50%, -50%) scale(${placement.scale})`,
              touchAction: 'none',
            }}
            className={`absolute z-10 flex cursor-grab flex-col items-center rounded-2xl p-1.5 transition-shadow active:cursor-grabbing ${
              selectedId === id ? 'bg-[#d4a037]/10 ring-2 ring-[#f4c55b]' : 'bg-black/25 ring-1 ring-white/15'
            }`}
          >
            {PREVIEWS[id]}
            <span className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-[#f4c55b]">
              {HUD_CONTROL_META[id].locked && <Lock className="h-2.5 w-2.5" />}
              {HUD_CONTROL_META[id].label}
            </span>
          </div>
        );
      })}

      {/* Removed controls: tap to bring them back */}
      {hiddenIds.length > 0 && (
        <div className="absolute bottom-2 left-1/2 z-20 flex max-w-[90%] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#0e1015]/96 px-3 py-1.5 shadow-2xl">
          <span className="text-[11px] text-[#9ca3af]">Removed:</span>
          {hiddenIds.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                patch(id, { hidden: false });
                setSelectedId(id);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/40 bg-[#1a160d] px-2 py-1 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20"
            >
              <Plus className="h-3 w-3" />
              <span>{HUD_CONTROL_META[id].label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
