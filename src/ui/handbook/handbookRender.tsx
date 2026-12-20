import type { ReactNode } from 'react';
import {
  splitTextBySearchTokens,
  type QuickRefControlItem,
} from '../handbookQuickRef.ts';

export function quickRefBadgeClass(accent?: QuickRefControlItem['accent']): string {
  if (accent === 'gold') {
    return 'border-[#d4a037]/50 bg-[#2b1f13] font-bold text-[#f4c55b]';
  }
  if (accent === 'ember') {
    return 'border-[#e86a28]/60 bg-[#2b1710] font-bold text-[#f7b08a]';
  }
  return 'border-white/20 bg-[#16120d] text-[#f2ece1]';
}

export function renderQuickRefHighlightedText(text: string, query: string): ReactNode {
  if (!query.trim()) return text;
  return splitTextBySearchTokens(text, query).map((segment, index) =>
    segment.highlighted ? (
      <mark
        key={`${index}-${segment.text}`}
        className="rounded-sm bg-[#f4c55b]/30 px-0.5 font-semibold text-[#ffe699] ring-1 ring-[#f4c55b]/45"
      >
        {segment.text}
      </mark>
    ) : (
      <span key={`${index}-${segment.text}`}>{segment.text}</span>
    ),
  );
}
