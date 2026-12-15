import { CHARACTERS, type CharacterId } from '../../shared/characters.ts';

const ICONS: Record<CharacterId, string> = {
  'fox-scout': '🦊',
  'brass-beetle': '🪲',
  'lantern-sprite': '🏮',
  'moss-golem': '🗿',
  'clockwork-pal': '🤖',
  'mushroom-wanderer': '🍄',
  explorer: '🧭',
};

interface CharacterPickerProps {
  value: CharacterId;
  onChange: (id: CharacterId) => void;
}

/** Choose which character you play as. Your profile colour tints its clothing. */
export function CharacterPicker({ value, onChange }: CharacterPickerProps) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-[#c6c1b8]">Character</p>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Character">
        {CHARACTERS.map((c) => {
          const active = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(c.id)}
              title={c.blurb}
              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors ${
                active
                  ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                  : 'border-white/10 bg-[#0d1016] text-[#c6c1b8] hover:border-white/25'
              }`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                {ICONS[c.id]}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{c.name}</span>
                <span className="block text-[10px] text-[#6b7280]">{c.mood}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
