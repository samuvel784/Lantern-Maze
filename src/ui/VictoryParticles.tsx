import { useEffect, useRef } from 'react';

interface Particle {
  kind: 'confetti' | 'dust';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  color: string;
  alpha: number;
  spin: number;
  spinSpeed: number;
  swayPhase: number;
  swayFreq: number;
}

const PALETTE = ['#f4c55b', '#d4a037', '#f2ece1', '#e86a28', '#4db8c4'] as const;

export function VictoryParticles() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const parent = canvas.parentElement;
    if (!parent) return;

    let width = Math.max(1, parent.clientWidth);
    let height = Math.max(1, parent.clientHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = Math.max(1, parent.clientWidth);
      height = Math.max(1, parent.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const particles: Particle[] = [];

    // Initial celebratory brass/gold foil confetti burst
    for (let i = 0; i < 92; i++) {
      const fromSide = i < 46;
      const leftSide = i % 2 === 0;
      const startX = fromSide
        ? leftSide
          ? width * (0.04 + Math.random() * 0.14)
          : width * (0.82 + Math.random() * 0.14)
        : width * Math.random();
      const startY = fromSide ? height * (0.28 + Math.random() * 0.25) : -12 - Math.random() * 140;

      const vx = fromSide
        ? (leftSide ? 1 : -1) * (120 + Math.random() * 210)
        : (Math.random() - 0.5) * 90;
      const vy = fromSide
        ? -(180 + Math.random() * 220)
        : 65 + Math.random() * 110;

      particles.push({
        kind: 'confetti',
        x: startX,
        y: startY,
        vx,
        vy,
        size: 5 + Math.random() * 6,
        aspect: 0.45 + Math.random() * 0.35,
        color: PALETTE[i % PALETTE.length],
        alpha: 0.78 + Math.random() * 0.22,
        spin: Math.random() * Math.PI * 2,
        spinSpeed: (Math.random() - 0.5) * 9,
        swayPhase: Math.random() * Math.PI * 2,
        swayFreq: 2 + Math.random() * 2.5,
      });
    }

    // Persistent ambient sanctuary golden dust motes
    for (let i = 0; i < 54; i++) {
      particles.push({
        kind: 'dust',
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 14,
        vy: -(16 + Math.random() * 28),
        size: 1.5 + Math.random() * 2.8,
        aspect: 1,
        color: i % 4 === 0 ? '#e86a28' : '#f4c55b',
        alpha: 0.28 + Math.random() * 0.48,
        spin: 0,
        spinSpeed: 0,
        swayPhase: Math.random() * Math.PI * 2,
        swayFreq: 1.2 + Math.random() * 1.6,
      });
    }

    const reducedMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion');
    if (reducedMotion) {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (p.kind !== 'dust') continue;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
      ro?.observe(parent);
      return () => ro?.disconnect();
    }

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.swayPhase += p.swayFreq * dt;

        if (p.kind === 'confetti') {
          p.vy += 260 * dt; // gravity
          p.vx *= Math.exp(-1.15 * dt); // air drag
          p.vy = Math.min(p.vy, 230); // terminal flutter speed
          p.x += (p.vx + Math.sin(p.swayPhase) * 32) * dt;
          p.y += p.vy * dt;
          p.spin += p.spinSpeed * dt;

          if (p.y > height + 36) {
            particles.splice(i, 1);
            continue;
          }

          const tiltY = Math.cos(p.spin);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.spin * 0.45);
          ctx.scale(1, Math.max(0.22, Math.abs(tiltY)));
          ctx.globalAlpha = p.alpha * (p.y > height * 0.8 ? Math.max(0, (height - p.y) / (height * 0.2)) : 1);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 0.5, -p.size * p.aspect * 0.5, p.size, p.size * p.aspect);
          ctx.restore();
        } else {
          p.x += (p.vx + Math.sin(p.swayPhase) * 10) * dt;
          p.y += p.vy * dt;

          if (p.y < -12) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;

          const twinkle = 0.65 + 0.35 * Math.sin(p.swayPhase * 1.4);
          ctx.save();
          ctx.globalAlpha = p.alpha * twinkle;
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = p.size * 3.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(parent);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full"
    />
  );
}
