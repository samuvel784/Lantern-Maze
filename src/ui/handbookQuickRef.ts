export interface QuickRefControlItem {
  id: string;
  label: string;
  keyLabel: string;
  accent?: 'gold' | 'ember' | 'default';
  keywords: string;
}

export interface QuickRefControlGroup {
  id: 'movement' | 'equipment' | 'comms';
  title: string;
  items: readonly QuickRefControlItem[];
}

export const QUICK_REF_CONTROL_GROUPS: readonly QuickRefControlGroup[] = [
  {
    id: 'movement',
    title: 'Movement & Camera',
    items: [
      {
        id: 'walk-strafe',
        label: 'Walk / Strafe',
        keyLabel: 'W A S D',
        keywords: 'move forward backward left right corridor',
      },
      {
        id: 'run-sprint',
        label: 'Run / Sprint (7.1 m/s)',
        keyLabel: 'R / Shift',
        accent: 'gold',
        keywords: 'sprint dash speed fast toggle hold',
      },
      {
        id: 'mouse-look',
        label: '360° Camera Look',
        keyLabel: 'Mouse / Drag',
        keywords: 'camera view turn look rotate pointer',
      },
      {
        id: 'arrow-look',
        label: 'Keyboard Turn & Look',
        keyLabel: '← ↑ ↓ →',
        keywords: 'arrow keys camera turn pitch look',
      },
      {
        id: 'escape-cursor',
        label: 'Free Cursor (UI / Bag)',
        keyLabel: 'ESC',
        accent: 'ember',
        keywords: 'escape unlock pointer mouse bag handbook settings audio',
      },
    ],
  },
  {
    id: 'equipment',
    title: 'Equipment & Interactions',
    items: [
      {
        id: 'flashlight-toggle',
        label: 'Flashlight ON / OFF (16m)',
        keyLabel: 'F',
        accent: 'gold',
        keywords: 'torch light lantern dark visibility 16 meters',
      },
      {
        id: 'beam-mode',
        label: 'Beam Mode (16m / 30m)',
        keyLabel: 'G',
        keywords: 'wide flood spot narrow beam lantern',
      },
      {
        id: 'chalk-flare',
        label: 'Drop Chalk / Flare Marker',
        keyLabel: 'Q',
        keywords: 'trail marker wall chalk flare glow',
      },
      {
        id: 'spatial-ping',
        label: '3D Spatial Echo Ping',
        keyLabel: 'V / Mid-Click',
        keywords: 'middle mouse button ping alert point interest',
      },
      {
        id: 'lever-plate',
        label: 'Pull Lever / Pressure Plate',
        keyLabel: 'E / Step On',
        keywords: 'switch gate door interact latch timer relic',
      },
    ],
  },
  {
    id: 'comms',
    title: 'Team Comms & Interface',
    items: [
      {
        id: 'callout-wheel',
        label: 'Callout Wheel (1-6)',
        keyLabel: 'C',
        keywords: 'quick callouts wheel radial phrase squad',
      },
      {
        id: 'squad-chat',
        label: 'Squad Text Chat',
        keyLabel: 'T',
        keywords: 'message chat type talk team enter',
      },
      {
        id: 'handbook-bag',
        label: 'Field Bag / Book',
        keyLabel: 'Book Icon',
        accent: 'gold',
        keywords: 'survival handbook inventory guide controls settings compass',
      },
    ],
  },
];

export function matchesQuickRefQuery(
  query: string,
  ...fields: Array<string | undefined>
): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = fields
    .filter((f): f is string => typeof f === 'string' && f.length > 0)
    .join(' ')
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export function pushPageHistory(
  history: readonly number[],
  fromPage: number,
  toPage: number,
  maxEntries = 20,
): number[] {
  if (fromPage === toPage) return [...history];
  const next = history[history.length - 1] === fromPage ? [...history] : [...history, fromPage];
  return next.slice(-maxEntries);
}

export function popPageHistory(history: readonly number[]): {
  targetPage: number | null;
  nextHistory: number[];
} {
  if (history.length === 0) {
    return { targetPage: null, nextHistory: [] };
  }
  return {
    targetPage: history[history.length - 1],
    nextHistory: history.slice(0, -1),
  };
}

export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

export function splitTextBySearchTokens(text: string, query: string): HighlightSegment[] {
  const tokens = Array.from(
    new Set(
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    ),
  );
  if (!text || tokens.length === 0) {
    return [{ text, highlighted: false }];
  }

  const escaped = tokens
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  const tokenSet = new Set(tokens);
  const segments: HighlightSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    segments.push({
      text: part,
      highlighted: tokenSet.has(part.toLowerCase()),
    });
  }

  return segments.length > 0 ? segments : [{ text, highlighted: false }];
}
