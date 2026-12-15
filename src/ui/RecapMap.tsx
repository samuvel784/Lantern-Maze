import { useEffect, useRef } from 'react';
import type { RunRecap } from '../../shared/types.ts';

/**
 * Post-finish route map: draws only the cells the player explored, so it can
 * never reveal the exit or hidden items that were not found.
 */
export function RecapMap({ recap }: { recap: RunRecap }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cell = Math.max(3, Math.min(10, Math.floor(320 / Math.max(recap.width, recap.height))));
    const width = recap.width * cell;
    const height = recap.height * cell;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#080a0e';
    ctx.fillRect(0, 0, width, height);

    // Faint grid so the route reads as a maze path, not a blob.
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= recap.width; x++) {
      ctx.beginPath();
      ctx.moveTo(x * cell + 0.5, 0);
      ctx.lineTo(x * cell + 0.5, height);
      ctx.stroke();
    }
    for (let z = 0; z <= recap.height; z++) {
      ctx.beginPath();
      ctx.moveTo(0, z * cell + 0.5);
      ctx.lineTo(width, z * cell + 0.5);
      ctx.stroke();
    }

    for (const packed of recap.explored) {
      const x = Math.floor(packed / 1000);
      const z = packed % 1000;
      if (x < 0 || z < 0 || x >= recap.width || z >= recap.height) continue;
      ctx.fillStyle = '#d4a037';
      ctx.fillRect(x * cell + 1, z * cell + 1, Math.max(1, cell - 1), Math.max(1, cell - 1));
    }
  }, [recap]);

  return (
    <div className="mb-4 rounded-xl border border-white/10 bg-[#0e1015] p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold text-[#9ca3af]">Your Route</h2>
        <span className="text-[10px] text-[#6b7280]">Only the places you explored</span>
      </div>
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Map of the cells you explored during this run"
        className="mx-auto block h-auto max-h-52 w-auto max-w-full rounded-lg border border-white/10"
      />
    </div>
  );
}
