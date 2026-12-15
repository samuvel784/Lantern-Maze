import type { QuickCalloutId } from './types.ts';

export type QuickCalloutTone = 'guide' | 'alert' | 'exit' | 'support';

export interface QuickCalloutPreset {
  id: QuickCalloutId;
  label: string;
  shortLabel: string;
  tone: QuickCalloutTone;
  hotkey: string;
}

export const QUICK_CALLOUT_PRESETS: readonly QuickCalloutPreset[] = [
  {
    id: 'follow_me',
    label: 'Follow me',
    shortLabel: 'Follow',
    tone: 'guide',
    hotkey: '1',
  },
  {
    id: 'found_exit',
    label: 'Found the exit!',
    shortLabel: 'Found Exit',
    tone: 'exit',
    hotkey: '2',
  },
  {
    id: 'look_here',
    label: 'Look here!',
    shortLabel: 'Look Here',
    tone: 'guide',
    hotkey: '3',
  },
  {
    id: 'dead_end',
    label: 'Dead end',
    shortLabel: 'Dead End',
    tone: 'alert',
    hotkey: '4',
  },
  {
    id: 'need_help',
    label: 'Need help',
    shortLabel: 'Need Help',
    tone: 'alert',
    hotkey: '5',
  },
  {
    id: 'wait_up',
    label: 'Wait up',
    shortLabel: 'Wait Up',
    tone: 'support',
    hotkey: '6',
  },
] as const;

export const QUICK_CALLOUT_MAP: Record<QuickCalloutId, QuickCalloutPreset> = {
  follow_me: QUICK_CALLOUT_PRESETS[0],
  found_exit: QUICK_CALLOUT_PRESETS[1],
  look_here: QUICK_CALLOUT_PRESETS[2],
  dead_end: QUICK_CALLOUT_PRESETS[3],
  need_help: QUICK_CALLOUT_PRESETS[4],
  wait_up: QUICK_CALLOUT_PRESETS[5],
};

export function isValidQuickCalloutId(value: unknown): value is QuickCalloutId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(QUICK_CALLOUT_MAP, value);
}
