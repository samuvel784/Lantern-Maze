import {
  formatMacroKeyLabel,
  type QuickChatMacro,
} from '../../storage/SettingsStorage.ts';

interface HandbookPage1Props {
  highlightedSectionId: string | null;
  quickChatMacros: readonly QuickChatMacro[];
}

export default function HandbookPage1({
  highlightedSectionId,
  quickChatMacros,
}: HandbookPage1Props) {
  return (
    <div
      id="handbook-section-controls"
      className={`space-y-4 rounded-xl transition-all duration-300 ${
        highlightedSectionId === 'handbook-section-controls'
          ? 'ring-2 ring-[#f4c55b]/75 bg-[#241b11]/55 p-2 -m-2'
          : ''
      }`}
    >
      <div className="border-b border-[#d4a037]/25 pb-2">
        <h3 className="text-base font-bold text-[#f4c55b]">
          Field Manual: Movement & Key Controls
        </h3>
        <p className="text-xs text-[#b8a88a]">
          Master all keyboard shortcuts and pointer lock mechanics to escape at record pace.
        </p>
      </div>

      <div className="space-y-2">
        <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] divide-y divide-white/5">
          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <kbd className="rounded border border-[#d4a037]/50 bg-[#2b1f13] px-2 py-0.5 font-mono font-bold text-[#f4c55b]">
                R
              </kbd>
              <span className="text-[#a39480]">or</span>
              <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
                Shift
              </kbd>
            </div>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Run / Sprint Speed</span>
              <p className="text-[10px] text-[#4ad295]">Increases move speed to 7.1 m/s</p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-mono">
              <kbd className="rounded border border-white/20 bg-[#16120d] px-1.5 py-0.5 text-[#f2ece1]">
                W
              </kbd>
              <kbd className="rounded border border-white/20 bg-[#16120d] px-1.5 py-0.5 text-[#f2ece1]">
                A
              </kbd>
              <kbd className="rounded border border-white/20 bg-[#16120d] px-1.5 py-0.5 text-[#f2ece1]">
                S
              </kbd>
              <kbd className="rounded border border-white/20 bg-[#16120d] px-1.5 py-0.5 text-[#f2ece1]">
                D
              </kbd>
            </div>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Walk / Strafe</span>
              <p className="text-[10px] text-[#b8a88a]">Smooth collision around corners</p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <kbd className="rounded border border-[#d4a037]/50 bg-[#2b1f13] px-2 py-0.5 font-mono font-bold text-[#f4c55b]">
              G
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Toggle Lantern Light</span>
              <p className="text-[10px] text-[#4ad295]">
                Starts OFF - toggle ON / OFF using the Wide or Spot beam from Settings
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
              P
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Toggle Mouse Look</span>
              <p className="text-[10px] text-[#b8a88a]">
                Locks or releases the cursor · F toggles fullscreen
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
              Q
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Drop Chalk / Flare</span>
              <p className="text-[10px] text-[#b8a88a]">Leaves navigational trail markers</p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
              V
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Send Spatial Ping</span>
              <p className="text-[10px] text-[#b8a88a]">Highlights points of interest</p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
              Space
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Jump</span>
              <p className="text-[10px] text-[#b8a88a]">
                Local hop in the lobby or maze - never bypasses walls, gates or timers
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
              E
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Pull Switch Lever</span>
              <p className="text-[10px] text-[#b8a88a]">Opens linked stone gates</p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs">
            <div className="flex items-center gap-2">
              <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
                C
              </kbd>
              <span className="text-[#a39480]">/</span>
              <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
                T
              </kbd>
            </div>
            <div className="text-right">
              <span className="font-semibold text-[#f2ece1]">Callouts / Team Chat</span>
              <p className="text-[10px] text-[#b8a88a]">Opens callout wheel or squad chat</p>
            </div>
          </div>

          <div className="flex items-center justify-between px-3.5 py-2 text-xs bg-[#241a10]/50">
            <kbd className="rounded border border-[#e86a28]/60 bg-[#2b1710] px-2 py-0.5 font-mono font-bold text-[#f7b08a]">
              ESC
            </kbd>
            <div className="text-right">
              <span className="font-semibold text-[#f7b08a]">Release Pointer Lock</span>
              <p className="text-[10px] text-[#c7b99c]">
                Frees mouse cursor to click bag, handbook, or audio without pause popups!
              </p>
            </div>
          </div>
        </div>

        {quickChatMacros.length > 0 && (
          <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#f4c55b]">
                Quick-Chat Macro Shortcuts
              </span>
              <span className="text-[10px] text-[#a39480]">Customizable in Settings</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {quickChatMacros.map((macro) => (
                <div
                  key={macro.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#15100a] px-2.5 py-1.5 text-[11px]"
                >
                  <span className="truncate text-[#dcd6cb]">{macro.phrase}</span>
                  <kbd className="shrink-0 rounded border border-[#d4a037]/45 bg-[#2b1f13] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#f4c55b]">
                    {formatMacroKeyLabel(macro.keyCode)}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
