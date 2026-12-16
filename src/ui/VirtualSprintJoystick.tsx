import { ArrowUp, ChevronUp, Lock, Wind } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

interface VirtualSprintJoystickProps {
  onMove?: (x: number, y: number) => void;
  onSprintLockChange?: (locked: boolean) => void;
  /** Local cosmetic jump (mobile Jump button beside the joystick). */
  onJump?: () => void;
  variant?: 'lobby' | 'hud';
  paused?: boolean;
}

export function VirtualSprintJoystick({
  onMove,
  onSprintLockChange,
  onJump,
  variant = 'hud',
  paused = false,
}: VirtualSprintJoystickProps) {
  const [sprintLocked, setSprintLocked] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [hoveringSprintZone, setHoveringSprintZone] = useState(false);

  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const sprintBtnRef = useRef<HTMLButtonElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const latchedThisDragRef = useRef(false);
  const sprintLockedRef = useRef(false);

  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const onSprintLockChangeRef = useRef(onSprintLockChange);
  onSprintLockChangeRef.current = onSprintLockChange;

  const onJumpRef = useRef(onJump);
  onJumpRef.current = onJump;

  const getMaxRadius = useCallback(() => {
    const rect = joyBaseRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      return rect.width * 0.38;
    }
    return variant === 'lobby' ? 32 : 38;
  }, [variant]);

  const setKnobOffset = useCallback((dx: number, dy: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    }
  }, []);

  const applySprintLocked = useCallback(
    (next: boolean, syncIdleOutput = false) => {
      if (sprintLockedRef.current !== next) {
        sprintLockedRef.current = next;
        setSprintLocked(next);
        onSprintLockChangeRef.current?.(next);
      }
      if (syncIdleOutput && pointerIdRef.current === null) {
        if (next) {
          setKnobOffset(0, -getMaxRadius());
          onMoveRef.current?.(0, 1);
        } else {
          setKnobOffset(0, 0);
          onMoveRef.current?.(0, 0);
        }
      }
    },
    [getMaxRadius, setKnobOffset],
  );

  // Keep continuous forward sprint synced on pause/unmount
  useEffect(() => {
    if (!paused) return;
    pointerIdRef.current = null;
    latchedThisDragRef.current = false;
    setIsDragging(false);
    setHoveringSprintZone(false);
    applySprintLocked(false, true);
  }, [paused, applySprintLocked]);

  useEffect(() => {
    return () => {
      onMoveRef.current?.(0, 0);
      if (sprintLockedRef.current) {
        sprintLockedRef.current = false;
        onSprintLockChangeRef.current?.(false);
      }
    };
  }, []);

  const isInSprintLockZone = (
    clientX: number,
    clientY: number,
    dx: number,
    dy: number,
    maxRadius: number,
  ): boolean => {
    const btn = sprintBtnRef.current;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const padX = 14;
      const padTop = 18;
      const padBottom = 8;
      if (
        clientX >= rect.left - padX &&
        clientX <= rect.right + padX &&
        clientY >= rect.top - padTop &&
        clientY <= rect.bottom + padBottom
      ) {
        return true;
      }
    }
    return dy <= -(maxRadius + 18) && Math.abs(dx) <= maxRadius * 0.9;
  };

  const updateFromClient = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.38;

    const rawDx = clientX - cx;
    const rawDy = clientY - cy;

    if (isInSprintLockZone(clientX, clientY, rawDx, rawDy, maxRadius)) {
      setHoveringSprintZone(true);
      if (!latchedThisDragRef.current) {
        latchedThisDragRef.current = true;
        applySprintLocked(true, false);
      }
      setKnobOffset(0, -maxRadius);
      onMoveRef.current?.(0, 1);
      return;
    }

    setHoveringSprintZone(false);

    let dx = rawDx;
    let dy = rawDy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius && dist > 0) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }

    const nx = dx / maxRadius;
    const ny = -dy / maxRadius;

    if (sprintLockedRef.current) {
      const mag = Math.hypot(nx, ny);
      if (mag > 0.4 && ny < mag * 0.7) {
        // Pulled to the side or back: cancel the locked run and steer normally from here on.
        applySprintLocked(false, false);
      } else {
        // Still pointing roughly forward: keep running forward while allowing gentle steering.
        setKnobOffset(dx, dy);
        onMoveRef.current?.(nx, Math.max(ny, 0.95));
        return;
      }
    }

    setKnobOffset(dx, dy);
    onMoveRef.current?.(nx, ny);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    latchedThisDragRef.current = false;
    setIsDragging(false);
    setHoveringSprintZone(false);

    if (sprintLockedRef.current) {
      // Maintain continuous forward sprint when released while locked
      setKnobOffset(0, -getMaxRadius());
      onMoveRef.current?.(0, 1);
    } else {
      setKnobOffset(0, 0);
      onMoveRef.current?.(0, 0);
    }
  };

  const handleJoyPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    latchedThisDragRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClient(e.clientX, e.clientY);
  };

  const handleJoyPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClient(e.clientX, e.clientY);
  };

  const handleJoyPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    resetStick();
  };

  const stopMouseBubble = (e: ReactMouseEvent<HTMLElement>) => {
    e.stopPropagation();
  };

  const handleToggleSprintButton = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    applySprintLocked(!sprintLockedRef.current, true);
  };

  const handleJumpPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (paused) return;
    onJumpRef.current?.();
  };

  const handleJumpClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    // Pointer presses already jumped on pointer-down; only keyboard activation
    // (Enter/Space on the focused button) reaches here with detail === 0.
    if (e.detail === 0 && !paused) onJumpRef.current?.();
  };

  const baseSizeClass =
    variant === 'lobby'
      ? 'h-20 w-20 sm:h-24 sm:w-24'
      : 'h-24 w-24 sm:h-28 sm:w-28';

  const knobSizeClass =
    variant === 'lobby'
      ? 'h-8 w-8 sm:h-9 sm:w-9'
      : 'h-9 w-9 sm:h-10 sm:w-10';

  const sprintBtnSizeClass =
    variant === 'lobby'
      ? 'h-11 w-11'
      : 'h-11 w-11 sm:h-12 sm:w-12';

  const sprintVisualActive = sprintLocked || hoveringSprintZone;

  return (
    <div
      onMouseDown={stopMouseBubble}
      className="pointer-events-auto relative flex items-end gap-2 select-none touch-none"
    >
      <div className="flex flex-col items-center">
      {/* Run / Sprint Lock Button positioned directly above joystick */}
      <button
        ref={sprintBtnRef}
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={stopMouseBubble}
        onClick={handleToggleSprintButton}
        aria-pressed={sprintLocked}
        aria-label={sprintLocked ? 'Unlock continuous sprint' : 'Lock continuous sprint'}
        title={
          sprintLocked
            ? 'Continuous sprint locked (tap to unlock)'
            : 'Drag joystick up here or tap to run continuously'
        }
        className={`relative flex flex-col items-center justify-center rounded-full border shadow-lg transition-transform duration-150 ${sprintBtnSizeClass} ${
          hoveringSprintZone
            ? 'scale-110 border-[#f4c55b] bg-[#f4c55b] text-[#0e1014]'
            : sprintLocked
              ? 'border-[#f4c55b] bg-[#d4a037] text-[#0e1014]'
              : 'border-white/20 bg-[#0e1014]/88 text-[#f2ece1] hover:border-[#d4a037]/65'
        }`}
      >
        <div className="relative flex items-center justify-center">
          <Wind className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
          {sprintLocked && (
            <Lock
              className="absolute -right-2 -top-1.5 h-2.5 w-2.5 stroke-[2.5]"
              aria-hidden="true"
            />
          )}
        </div>
        <span className="mt-0.5 text-[8px] sm:text-[9px] font-bold uppercase tracking-wider leading-none">
          {hoveringSprintZone ? 'Lock' : sprintLocked ? 'Locked' : 'Run'}
        </span>
      </button>

      {/* Subtle upward drag-to-sprint rail */}
      <div
        aria-hidden="true"
        className={`my-1.5 sm:my-2 h-4 sm:h-5 w-1 rounded-full transition-colors duration-150 ${
          sprintVisualActive
            ? 'bg-[#f4c55b]'
            : isDragging
              ? 'bg-[#d4a037]/65'
              : 'bg-white/15'
        }`}
      />

      {/* 360° Analog Movement Joystick */}
      <div
        ref={joyBaseRef}
        onPointerDown={handleJoyPointerDown}
        onPointerMove={handleJoyPointerMove}
        onPointerUp={handleJoyPointerEnd}
        onPointerCancel={handleJoyPointerEnd}
        onMouseDown={stopMouseBubble}
        style={{ touchAction: 'none' }}
        aria-label="Virtual movement joystick — drag up into Run icon to lock continuous sprint"
        className={`relative flex items-center justify-center rounded-full border bg-[#0e1014]/82 shadow-2xl transition-colors duration-150 ${baseSizeClass} ${
          hoveringSprintZone
            ? 'border-[#f4c55b]'
            : sprintLocked
              ? 'border-[#d4a037]/75'
              : 'border-white/20'
        }`}
      >
        <div className="pointer-events-none absolute inset-3 rounded-full border border-white/10" />
        <ChevronUp
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 h-3 w-3 transition-colors duration-150 ${
            sprintVisualActive
              ? 'text-[#f4c55b]'
              : isDragging
                ? 'text-[#d4a037]/80'
                : 'text-white/30'
          }`}
        />
        <div
          ref={knobRef}
          className={`pointer-events-none rounded-full border shadow-md will-change-transform ${knobSizeClass} ${
            sprintVisualActive
              ? 'border-[#fff2c2] bg-[#f4c55b]'
              : 'border-[#f4c55b]/85 bg-[#d4a037]/85'
          }`}
        />
      </div>
      </div>

      {onJump && (
        <button
          type="button"
          onPointerDown={handleJumpPointerDown}
          onMouseDown={stopMouseBubble}
          onClick={handleJumpClick}
          aria-label="Jump"
          title="Jump (Space / gamepad RB)"
          className="mb-0.5 flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 flex-col items-center justify-center rounded-full border border-[#d4a037]/55 bg-[#0e1014]/88 text-[#f4c55b] shadow-lg transition-transform duration-100 active:scale-95 active:border-[#f4c55b] active:bg-[#d4a037] active:text-[#0e1014]"
        >
          <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          <span className="mt-0.5 text-[8px] sm:text-[9px] font-bold uppercase tracking-wider leading-none">
            Jump
          </span>
        </button>
      )}
    </div>
  );
}
