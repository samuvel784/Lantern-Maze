import { formatStopwatch } from '../../shared/mazeMechanics.ts';
import type { MedalTier } from '../../shared/types.ts';

export interface ResultCardInput {
  mazeName: string;
  timeMs: number;
  medal?: MedalTier;
  modeLabel: string;
  playerNames?: string[];
  roomCode?: string;
  isNewBest?: boolean;
}

const MEDAL_TEXT: Record<MedalTier, string> = {
  gold: 'GOLD',
  silver: 'SILVER',
  bronze: 'BRONZE',
  none: 'FINISHED',
};

const MEDAL_COLOR: Record<MedalTier, string> = {
  gold: '#f4c55b',
  silver: '#dbe3ee',
  bronze: '#e08a4a',
  none: '#c6c1b8',
};

/** One short line friends can paste anywhere; no hidden locations are included. */
export function buildChallengeText(input: ResultCardInput): string {
  const medal = input.medal && input.medal !== 'none' ? ` · ${MEDAL_TEXT[input.medal]}` : '';
  return `Lantern Maze · ${input.mazeName} · ${formatStopwatch(input.timeMs)}${medal}${input.roomCode ? ` · room ${input.roomCode}` : ''} — can you beat it?`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s+\S*$/, '')}…`;
  }
  return lines;
}

/**
 * Draws a shareable result card on a canvas (no network, no images).
 * Hidden maze information is never included: only the result.
 */
export function renderResultCard(input: ResultCardInput): HTMLCanvasElement {
  const W = 1200;
  const H = 630;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Warm dark background with a lantern glow.
  const bg = ctx.createRadialGradient(W * 0.78, H * 0.18, 40, W * 0.78, H * 0.18, W * 0.95);
  bg.addColorStop(0, '#2a2011');
  bg.addColorStop(0.45, '#14151c');
  bg.addColorStop(1, '#090b10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Faint maze-like line pattern in the corner.
  ctx.strokeStyle = 'rgba(212, 160, 55, 0.12)';
  ctx.lineWidth = 3;
  let px = 60;
  let py = H - 60;
  ctx.beginPath();
  ctx.moveTo(px, py);
  for (let i = 0; i < 9; i++) {
    const len = 40 + ((i * 37) % 70);
    if (i % 2 === 0) px += len;
    else py -= len;
    ctx.lineTo(px, py);
  }
  ctx.stroke();

  // Gold frame.
  ctx.strokeStyle = 'rgba(212, 160, 55, 0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#d4a037';
  ctx.font = '600 30px Georgia, "Times New Roman", serif';
  ctx.fillText('LANTERN MAZE', 72, 104);

  ctx.fillStyle = '#f2ece1';
  ctx.font = '700 62px Georgia, "Times New Roman", serif';
  const titleLines = wrapText(ctx, input.mazeName, W - 144, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, 72, 184 + i * 70));

  // Big time.
  ctx.fillStyle = '#f4c55b';
  ctx.font = '700 120px "Courier New", monospace';
  ctx.fillText(formatStopwatch(input.timeMs), 68, 400);

  // Mode + medal pill.
  const medal = input.medal ?? 'none';
  ctx.font = '600 28px system-ui, sans-serif';
  const modeLabel = `${input.modeLabel}${input.isNewBest ? ' · NEW BEST' : ''}`;
  ctx.fillStyle = '#c6c1b8';
  ctx.fillText(modeLabel, 74, 462);

  const pill = MEDAL_TEXT[medal];
  ctx.font = '700 26px system-ui, sans-serif';
  const pillWidth = ctx.measureText(pill).width + 44;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.strokeStyle = MEDAL_COLOR[medal];
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(72, 492, pillWidth, 48, 24);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = MEDAL_COLOR[medal];
  ctx.fillText(pill, 94, 526);

  // Squad names.
  if (input.playerNames && input.playerNames.length > 0) {
    ctx.fillStyle = '#9ca3af';
    ctx.font = '500 26px system-ui, sans-serif';
    const names = input.playerNames.slice(0, 4).join(' · ');
    ctx.fillText(names, 74 + pillWidth + 28, 526);
  }

  // Footer.
  ctx.fillStyle = '#9ca3af';
  ctx.font = '500 24px system-ui, sans-serif';
  ctx.fillText(
    input.roomCode ? `Free to play · room ${input.roomCode}` : 'Free to play with friends',
    72,
    H - 58,
  );

  // Small lantern mark.
  ctx.fillStyle = '#f4c55b';
  ctx.beginPath();
  ctx.arc(W - 96, H - 76, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d4a037';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W - 96, H - 108);
  ctx.lineTo(W - 96, H - 96);
  ctx.stroke();

  return canvas;
}

export function resultCardDataUrl(input: ResultCardInput): string | null {
  try {
    return renderResultCard(input).toDataURL('image/png');
  } catch {
    return null;
  }
}
