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
        id: 'jump',
        label: 'Jump (local hop)',
        keyLabel: 'Space / RB',
        keywords: 'jump hop leap vertical spacebar space gamepad rb bumper bounce',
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
        id: 'toggle-mouse-look',
        label: 'Toggle Mouse Look (or double-click viewport)',
        keyLabel: 'P',
        accent: 'ember',
        keywords: 'pointer lock unlock toggle cursor free mouse look double click dblclick bag handbook settings audio',
      },
      {
        id: 'toggle-fullscreen',
        label: 'Fullscreen ON / OFF',
        keyLabel: 'F',
        keywords: 'fullscreen window enter exit toggle',
      },
      {
        id: 'exit-fullscreen',
        label: 'Exit Fullscreen',
        keyLabel: 'Esc',
        keywords: 'escape fullscreen window browser exit',
      },
    ],
  },
  {
    id: 'equipment',
    title: 'Equipment & Interactions',
    items: [
      {
        id: 'lantern-toggle',
        label: 'Lantern Light: starts OFF, toggle ON / OFF',
        keyLabel: 'G',
        accent: 'gold',
        keywords: 'torch light lantern dark visibility beam mode 16 30 meters wide flood spot off on toggle',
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
        keywords: 'switch gate door interact use lever latch timer relic',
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
