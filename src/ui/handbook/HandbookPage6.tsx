import { Compass, Flashlight, Keyboard, Radio, Search, X } from 'lucide-react';
import {
  formatMacroKeyLabel,
  type QuickChatMacro,
} from '../../storage/SettingsStorage.ts';
import type { QuickRefControlItem } from '../handbookQuickRef.ts';
import {
  quickRefBadgeClass,
  renderQuickRefHighlightedText,
} from './handbookRender.tsx';

interface HandbookPage6Props {
  quickRefQuery: string;
  onQuickRefQueryChange: (query: string) => void;
  filteredMovementItems: readonly QuickRefControlItem[];
  filteredEquipmentItems: readonly QuickRefControlItem[];
  filteredCommsItems: readonly QuickRefControlItem[];
  filteredMacros: readonly QuickChatMacro[];
  totalQuickRefMatches: number;
}

export default function HandbookPage6({
  quickRefQuery,
  onQuickRefQueryChange,
  filteredMovementItems,
  filteredEquipmentItems,
  filteredCommsItems,
  filteredMacros,
  totalQuickRefMatches,
}: HandbookPage6Props) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d4a037]/25 pb-2">
        <div>
          <h3 className="text-base font-bold text-[#f4c55b]">
            Quick-Reference Control Sheet
          </h3>
          <p className="text-xs text-[#b8a88a]">
            At-a-glance cheat sheet of movement, interaction keys, comms, and macro bindings.
          </p>
        </div>
        <span className="rounded-md border border-[#d4a037]/35 bg-[#251a10] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f4c55b]">
          {quickRefQuery.trim()
            ? `${totalQuickRefMatches} ${totalQuickRefMatches === 1 ? 'Match' : 'Matches'}`
            : 'In-Game Cheat Sheet'}
        </span>
      </div>

      {/* Keyword Search Bar */}
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#d4a037]"
        />
        <input
          type="text"
          value={quickRefQuery}
          onChange={(e) => onQuickRefQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && quickRefQuery) {
              e.stopPropagation();
              onQuickRefQueryChange('');
            }
          }}
          placeholder="Filter controls by keyword (e.g. sprint, G, lantern, ping, macro)..."
          aria-label="Filter controls by keyword"
          className="w-full rounded-xl border border-[#d4a037]/35 bg-[#1b140d] py-2 pl-8 pr-8 text-xs text-[#f2ece1] placeholder:text-[#786b58] focus:border-[#f4c55b] focus:outline-none focus:ring-1 focus:ring-[#f4c55b]/40 transition-colors"
        />
        {quickRefQuery.length > 0 && (
          <button
            type="button"
            onClick={() => onQuickRefQueryChange('')}
            aria-label="Clear control search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#a39480] hover:bg-[#2b1f13] hover:text-[#f4c55b] transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {totalQuickRefMatches === 0 ? (
        <div className="rounded-xl border border-[#d4a037]/30 bg-[#1f170f] p-6 text-center space-y-2">
          <p className="text-xs font-semibold text-[#f2ece1]">
            No controls matched &ldquo;{quickRefQuery.trim()}&rdquo;
          </p>
          <p className="text-[11px] text-[#a39480]">
            Try searching for a key name (W, R, G, P, Q, V, E, C, T, ESC) or an action like
            sprint, lantern, relic, or chat.
          </p>
          <button
            type="button"
            onClick={() => onQuickRefQueryChange('')}
            className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/45 bg-[#291e12] px-3 py-1 text-[11px] font-semibold text-[#f4c55b] hover:border-[#f4c55b]"
          >
            Clear Search
          </button>
        </div>
      ) : (
        <>
          {(filteredMovementItems.length > 0 || filteredEquipmentItems.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {/* Movement & Camera */}
              {filteredMovementItems.length > 0 && (
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                    <Compass className="h-3.5 w-3.5" />
                    <span>Movement &amp; Camera</span>
                  </div>
                  <div className="divide-y divide-white/5 text-[11px]">
                    {filteredMovementItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-1.5"
                      >
                        <span
                          className={
                            item.accent === 'ember' ? 'text-[#f7b08a]' : 'text-[#dcd6cb]'
                          }
                        >
                          {renderQuickRefHighlightedText(item.label, quickRefQuery)}
                        </span>
                        <kbd
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${quickRefBadgeClass(item.accent)}`}
                        >
                          {renderQuickRefHighlightedText(item.keyLabel, quickRefQuery)}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Equipment & Interactions */}
              {filteredEquipmentItems.length > 0 && (
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                    <Flashlight className="h-3.5 w-3.5" />
                    <span>Equipment &amp; Interactions</span>
                  </div>
                  <div className="divide-y divide-white/5 text-[11px]">
                    {filteredEquipmentItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 py-1.5"
                      >
                        <span className="text-[#dcd6cb]">
                          {renderQuickRefHighlightedText(item.label, quickRefQuery)}
                        </span>
                        <kbd
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${quickRefBadgeClass(item.accent)}`}
                        >
                          {renderQuickRefHighlightedText(item.keyLabel, quickRefQuery)}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Team Comms & HUD */}
          {filteredCommsItems.length > 0 && (
            <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                <Radio className="h-3.5 w-3.5" />
                <span>Team Comms &amp; Interface</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                {filteredCommsItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#15100a] px-2.5 py-1.5"
                  >
                    <span className="text-[#dcd6cb]">
                      {renderQuickRefHighlightedText(item.label, quickRefQuery)}
                    </span>
                    <kbd
                      className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${quickRefBadgeClass(item.accent)}`}
                    >
                      {renderQuickRefHighlightedText(item.keyLabel, quickRefQuery)}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Quick-Chat Macro Shortcuts */}
          {filteredMacros.length > 0 && (
            <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                  <Keyboard className="h-3.5 w-3.5" />
                  <span>Quick-Chat Macro Shortcuts</span>
                </div>
                <span className="text-[10px] text-[#a39480]">
                  Instant squad phrases · Customize in Settings
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {filteredMacros.map((macro) => {
                  const bound = Boolean(macro.keyCode);
                  return (
                    <div
                      key={macro.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#15100a] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-[#dcd6cb]">
                        {renderQuickRefHighlightedText(macro.phrase, quickRefQuery)}
                      </span>
                      <kbd
                        className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          bound
                            ? 'border-[#d4a037]/45 bg-[#2b1f13] text-[#f4c55b]'
                            : 'border-white/15 bg-[#19140e] text-[#786b58]'
                        }`}
                      >
                        {renderQuickRefHighlightedText(formatMacroKeyLabel(macro.keyCode), quickRefQuery)}
                      </kbd>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
