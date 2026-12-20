import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Compass, Sparkles, X } from 'lucide-react';

export type TutorialContext = 'lobby' | 'game';

interface TutorialOverlayProps {
  device: 'desktop' | 'touch';
  context: TutorialContext;
  /** Pause while another panel is open; the current step is kept for when it closes. */
  paused?: boolean;
  onClose: () => void;
}

interface TutorialStep {
  id: string;
  title: string;
  body: ReactNode;
  /** Optional `data-tutorial` target to spotlight. */
  target?: string;
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-[#d4a037]/45 bg-[#1a160d] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[#f4c55b]">
      {children}
    </kbd>
  );
}

/** First-run tour: four short lobby steps or three short in-run steps. */
export function buildSteps(device: 'desktop' | 'touch', context: TutorialContext): TutorialStep[] {
  const touch = device === 'touch';
  const isLobby = context === 'lobby';

  const movementBody = touch ? (
    <>
      Use the <span className="font-semibold text-[#f2ece1]">joystick</span> to walk and pull it
      up (or use its Run control) to sprint. Drag the view to look around, and tap the{' '}
      <span className="font-semibold text-[#f2ece1]">Jump button</span> to hop. Jumping is a local,
      cosmetic hop - it never changes collision, timers, gates or exits.
    </>
  ) : (
    <>
      <span className="font-semibold text-[#f2ece1]">WASD / Arrow keys</span> move,{' '}
      <Kbd>R</Kbd> or <Kbd>Shift</Kbd> runs, and <Kbd>Space</Kbd> jumps. Drag the viewport to look
      around; click or double-click it to toggle mouse look (or press <Kbd>P</Kbd>). Press{' '}
      <Kbd>F</Kbd> to toggle fullscreen. Jumping is cosmetic and never changes collision, timers,
      gates or exits.
    </>
  );

  const lanternBody = touch ? (
    <>
      Every run begins with the lantern <span className="font-semibold text-[#f4c55b]">OFF</span>.
      Tap the HUD light button (or use gamepad B / D-pad Up) to toggle it. When ON it uses the beam
      chosen in Settings - <span className="font-semibold text-[#f2ece1]">Wide Flood (16m)</span> or{' '}
      <span className="font-semibold text-[#f2ece1]">Focused Spot (30m)</span>.
    </>
  ) : (
    <>
      Every run begins with the lantern <span className="font-semibold text-[#f4c55b]">OFF</span>.
      Press <Kbd>G</Kbd> (or gamepad B / D-pad Up) or tap the HUD light button to toggle it. When
      ON it uses the beam chosen in Settings -{' '}
      <span className="font-semibold text-[#f2ece1]">Wide Flood (16m)</span> or{' '}
      <span className="font-semibold text-[#f2ece1]">Focused Spot (30m)</span>.
    </>
  );

  const toolsBody = touch ? (
    <>
      On-screen buttons drop a marker flare, send a spatial ping, use emotes, and open chat or quick
      callouts in a squad. Tap the prompt that appears near levers and switches to use them. The
      book icon opens the Survival Handbook.
    </>
  ) : (
    <>
      <Kbd>Q</Kbd> drops a chalk/flare marker, <Kbd>V</Kbd> sends a 3D spatial ping, <Kbd>E</Kbd>{' '}
      uses levers and switches, <Kbd>C</Kbd> opens the callout wheel and <Kbd>T</Kbd> opens squad
      chat. The book icon opens the Survival Handbook at any time.
    </>
  );

  const settingsStep: TutorialStep = {
    id: 'settings-tutorial',
    title: 'Settings, tutorial & coach hints',
    target: isLobby ? 'settings' : undefined,
    body: (
      <>
        Open Settings to change lantern beam, look sensitivity, audio, HUD layout and more. The{' '}
        <span className="font-semibold text-[#f2ece1]">Tutorial &amp; Coach Hints</span> switch is
        ON by default; turn it OFF to hide every tutorial step and coach hint. Use{' '}
        <span className="font-semibold text-[#f2ece1]">Replay tutorial</span> to see this tour
        again, or <span className="font-semibold text-[#f2ece1]">Skip</span> at any time.
      </>
    ),
  };

  if (isLobby) {
    return [
      {
        id: 'welcome',
        title: 'Pick a world and mode',
        target: 'map',
        body: (
          <>
            {touch ? 'Tap' : 'Select'} the{' '}
            <span className="font-semibold text-[#f2ece1]">world selector</span> to open the map
            collection. Use <span className="font-semibold text-[#f2ece1]">Solo / Squad Prep</span>{' '}
            for Campaign or a Squad Room and rules like{' '}
            <span className="font-semibold text-[#f2ece1]">Relic Hunt</span>,{' '}
            <span className="font-semibold text-[#f2ece1]">Maze Royale</span> and{' '}
            <span className="font-semibold text-[#f2ece1]">Ghost</span>. Co-op shares one squad
            clock; Royale keeps each racer's own time.
          </>
        ),
      },
      {
        id: 'movement-lantern',
        title: 'Move, look and lantern',
        target: touch ? 'joystick' : undefined,
        body: (
          <>
            <p>{movementBody}</p>
            <p className="mt-2">{lanternBody}</p>
            <p className="mt-2">
              You spawn in the starting plaza while the gate counts down from 10 seconds. You can
              move around the plaza already; the run clock starts when you enter the maze.
            </p>
          </>
        ),
      },
      {
        id: 'tools',
        title: 'Tools and team features',
        body: toolsBody,
      },
      settingsStep,
    ];
  }

  return [
    {
      id: 'objective',
      title: 'Inside the run',
      body: (
        <>
          <p>
            The gate is open - step into the maze to start the timer. Find the exit (and any relics
            when Relic Hunt is ON). You can hop and explore the plaza during the countdown; jumping
            never bypasses walls, gates, timers or the exit.
          </p>
          <p className="mt-2">{movementBody}</p>
          <p className="mt-2">{lanternBody}</p>
        </>
      ),
    },
    {
      id: 'tools',
      title: 'Flares, pings and switches',
      body: toolsBody,
    },
    settingsStep,
  ];
}

export function TutorialOverlay({ device, context, paused = false, onClose }: TutorialOverlayProps) {
  const steps = useMemo(() => buildSteps(device, context), [device, context]);
  const [index, setIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 1024 : window.innerWidth,
    height: typeof window === 'undefined' ? 768 : window.innerHeight,
  }));
  const [cardHeight, setCardHeight] = useState(240);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const safeIndex = Math.min(index, steps.length - 1);
  const step = steps[safeIndex];
  const isLast = safeIndex === steps.length - 1;

  useEffect(() => {
    setIndex(0);
  }, [device, context]);

  useEffect(() => {
    const onResize = () =>
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  // Spotlight the current step's target only when it exists, is visible, and
  // sits inside the viewport. Missing targets fall back to a centred card.
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    const measure = () => {
      if (!step.target) {
        setTargetRect(null);
        return;
      }
      const el = document.querySelector<HTMLElement>(`[data-tutorial="${step.target}"]`);
      if (!el) {
        setTargetRect(null);
        return;
      }
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        setTargetRect(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) {
        setTargetRect(null);
        return;
      }
      // A target scrolled entirely off-screen is not useful to spotlight.
      if (
        rect.right <= 0 ||
        rect.bottom <= 0 ||
        rect.left >= window.innerWidth ||
        rect.top >= window.innerHeight
      ) {
        setTargetRect(null);
        return;
      }
      const pad = 8;
      const left = Math.max(4, rect.left - pad);
      const top = Math.max(4, rect.top - pad);
      const right = Math.min(window.innerWidth - 4, rect.right + pad);
      const bottom = Math.min(window.innerHeight - 4, rect.bottom + pad);
      setTargetRect({ left, top, width: right - left, height: bottom - top });
    };
    raf = window.requestAnimationFrame(measure);
    const timer = window.setTimeout(measure, 180);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step.target, safeIndex, context, viewport.width, viewport.height, paused]);

  // Keep the measured card height in sync with content and viewport changes.
  useEffect(() => {
    if (paused) return;
    const el = cardRef.current;
    if (!el) return;
    const update = () => setCardHeight(el.offsetHeight || el.scrollHeight || 240);
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [safeIndex, viewport.width, viewport.height, paused]);

  // Hidden while another panel is open. State (including the current step) is
  // preserved so closing the panel resumes the tour where it left off.
  if (paused) return null;

  const margin = 12;
  const cardWidth = Math.min(380, Math.max(220, viewport.width - margin * 2));
  const maxCardHeight = Math.max(140, viewport.height - margin * 2);
  const effectiveHeight = Math.min(cardHeight, maxCardHeight);

  let cardLeft = (viewport.width - cardWidth) / 2;
  let cardTop = (viewport.height - effectiveHeight) / 2;
  let maxHeight = maxCardHeight;

  if (targetRect) {
    const gap = 12;
    const spaceBelow = viewport.height - margin - (targetRect.top + targetRect.height) - gap;
    const spaceAbove = targetRect.top - margin - gap;
    const spaceRight = viewport.width - margin - (targetRect.left + targetRect.width) - gap;
    const spaceLeft = targetRect.left - margin - gap;
    const targetCenterX = targetRect.left + targetRect.width / 2;
    const centeredLeft = Math.max(
      margin,
      Math.min(viewport.width - cardWidth - margin, targetCenterX - cardWidth / 2),
    );
    const centeredTopForTarget = Math.max(
      margin,
      Math.min(
        viewport.height - effectiveHeight - margin,
        targetRect.top + targetRect.height / 2 - effectiveHeight / 2,
      ),
    );

    if (spaceBelow >= effectiveHeight) {
      cardLeft = centeredLeft;
      cardTop = targetRect.top + targetRect.height + gap;
    } else if (spaceAbove >= effectiveHeight) {
      cardLeft = centeredLeft;
      cardTop = targetRect.top - effectiveHeight - gap;
    } else if (spaceRight >= cardWidth && spaceLeft < cardWidth) {
      cardLeft = targetRect.left + targetRect.width + gap;
      cardTop = centeredTopForTarget;
    } else if (spaceLeft >= cardWidth) {
      cardLeft = targetRect.left - cardWidth - gap;
      cardTop = centeredTopForTarget;
    } else {
      // Tight viewport: use whichever side has the most room and let the card
      // scroll internally instead of covering the spotlight.
      if (spaceBelow >= spaceAbove) {
        cardLeft = centeredLeft;
        cardTop = targetRect.top + targetRect.height + gap;
        maxHeight = Math.max(96, spaceBelow);
      } else {
        cardLeft = centeredLeft;
        cardTop = margin;
        maxHeight = Math.max(96, spaceAbove);
      }
    }
    cardLeft = Math.max(margin, Math.min(viewport.width - cardWidth - margin, cardLeft));
    cardTop = Math.max(
      margin,
      Math.min(viewport.height - margin - Math.min(effectiveHeight, maxHeight), cardTop),
    );
    maxHeight = Math.max(96, Math.min(maxHeight, viewport.height - cardTop - margin));
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-[95]" aria-live="polite">
      {targetRect ? (
        <div
          className="pointer-events-none fixed rounded-2xl border-2 border-[#f4c55b] shadow-[0_0_0_9999px_rgba(6,7,10,0.74),0_0_28px_rgba(244,197,91,0.45)] transition-all duration-200"
          style={{
            left: targetRect.left,
            top: targetRect.top,
            width: targetRect.width,
            height: targetRect.height,
          }}
        />
      ) : (
        <div className="pointer-events-none fixed inset-0 bg-[#06070a]/72" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-label="New player tutorial"
        aria-modal="false"
        className="pointer-events-auto fixed rounded-2xl border border-[#d4a037]/50 bg-[#0e1014]/97 p-3 shadow-2xl sm:p-4"
        style={{
          left: cardLeft,
          top: cardTop,
          width: cardWidth,
          maxHeight,
          overflowY: 'auto',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#d4a037]/45 bg-[#1a160d] text-[#f4c55b]">
              {step.id === 'welcome' || step.id === 'objective' ? (
                <Compass className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
            </span>
            <h2 className="font-display text-sm font-bold text-[#f4c55b] sm:text-base">
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Skip tutorial"
            className="rounded-md p-1 text-[#9ca3af] hover:bg-white/5 hover:text-[#f4c55b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2.5 text-xs leading-relaxed text-[#d2cec5] sm:text-[13px]">
          {step.body}
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/12 bg-[#14171f] px-3 py-1.5 text-[11px] font-semibold text-[#c6c1b8] hover:border-[#d4a037]/60 hover:text-[#f4c55b]"
          >
            Skip
          </button>

          <div className="flex items-center gap-1" aria-hidden="true">
            {steps.map((s, i) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full transition-all ${
                  i === safeIndex ? 'w-4 bg-[#f4c55b]' : 'w-1.5 bg-white/20'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              className="rounded-lg border border-white/12 bg-[#14171f] px-3 py-1.5 text-[11px] font-semibold text-[#f2ece1] hover:border-[#d4a037]/60 disabled:opacity-35"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLast) onClose();
                else setIndex((i) => Math.min(steps.length - 1, i + 1));
              }}
              className="rounded-lg bg-[#d4a037] px-3 py-1.5 text-[11px] font-bold text-[#0e1014] hover:bg-[#e2b046]"
            >
              {isLast ? 'Finish' : 'Next'}
            </button>
          </div>
        </div>

        <div className="mt-2 text-right text-[10px] text-[#6b7280]">
          {safeIndex + 1} / {steps.length}
        </div>
      </div>
    </div>
  );
}
