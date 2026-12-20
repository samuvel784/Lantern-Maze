import { CharacterPicker } from './CharacterPicker.tsx';
import type { CharacterId } from '../../shared/characters.ts';
import { useState, type FormEvent } from 'react';
import { Award, RotateCcw, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import { MAZES, getMazeById } from '../../shared/mazeData/index.ts';
import { sanitizeDisplayName } from '../../shared/validation.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import type { CampaignProgress } from '../storage/CampaignStorage.ts';
import type { LocalProfile } from '../storage/ProfileStorage.ts';
import { computeUnlocksFromStorage, getTopBadge } from '../storage/UnlockStorage.ts';
import { formatElapsedTime } from '../utils/format.ts';
import { mazeOrderLabel } from '../utils/mazeLabel.ts';

interface PlayerIdentityModalProps {
  profile: LocalProfile;
  campaign: CampaignProgress;
  canCancel: boolean;
  onSave: (name: string, colorIndex: number, characterId: CharacterId) => void;
  onResetStats: () => void;
  onCancel?: () => void;
}

export function PlayerIdentityModal({
  profile,
  campaign,
  canCancel,
  onSave,
  onResetStats,
  onCancel,
}: PlayerIdentityModalProps) {
  const [name, setName] = useState(profile.displayName);
  const [colorIndex, setColorIndex] = useState(profile.colorIndex);
  const [characterId, setCharacterId] = useState<CharacterId>(profile.characterId);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const unlockBadges = computeUnlocksFromStorage(profile, campaign);
  const topBadge = getTopBadge(unlockBadges);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const check = sanitizeDisplayName(name);
    if (!check.valid) {
      setError(check.error || 'Please enter a valid explorer name.');
      return;
    }
    setError(null);
    onSave(check.value, colorIndex, characterId);
  };

  const bestEntries = Object.entries(profile.personalBests)
    .map(([mazeId, ms]) => ({
      maze: getMazeById(mazeId),
      ms,
    }))
    .filter((entry): entry is { maze: NonNullable<typeof entry.maze>; ms: number } =>
      Boolean(entry.maze),
    )
    .sort((a, b) => a.maze.order - b.maze.order);

  const selectedColor = PLAYER_COLORS[colorIndex % PLAYER_COLORS.length];

  return (
    <div className="safe-area-hud absolute inset-0 z-40 flex items-center justify-center bg-[#090b10]/88 p-3 sm:p-5 overflow-y-auto">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-xl border border-[#d4a037]/35 bg-[#12151c] shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15"
              style={{ backgroundColor: `${selectedColor.css}26` }}
            >
              <UserCheck className="h-4 w-4" style={{ color: selectedColor.css }} />
            </span>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#f2ece1]">
                Explorer Profile
              </h2>
              <p className="font-mono-tabular text-[11px] text-[#9ca3af]">
                Local ID: {profile.playerId}
              </p>
            </div>
          </div>
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close profile modal"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Left Column: Identity Form */}
            <form id="profile-identity-form" onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="explorer-name-input"
                  className="mb-1.5 block text-xs font-medium text-[#c6c1b8]"
                >
                  Explorer Callsign (2–18 characters)
                </label>
                <input
                  id="explorer-name-input"
                  type="text"
                  maxLength={18}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Ariadne"
                  autoFocus
                  className="w-full rounded-lg border border-white/15 bg-[#0c0e13] px-3.5 py-2.5 text-sm text-[#f2ece1] placeholder-[#6b7280] focus:border-[#d4a037] focus:outline-none"
                />
                {error && (
                  <p role="alert" className="mt-1.5 text-xs text-[#e86a28]">
                    {error}
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs text-[#c6c1b8]">
                  <span>Suit Tie &amp; Accent Color</span>
                  <span className="font-medium text-[#f2ece1]">{selectedColor.label}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {PLAYER_COLORS.map((swatch, idx) => {
                    const active = colorIndex === idx;
                    return (
                      <button
                        key={swatch.label}
                        type="button"
                        onClick={() => setColorIndex(idx)}
                        aria-label={`Select ${swatch.label} accent color`}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium transition-colors ${
                          active
                            ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                            : 'border-white/10 bg-[#0d1016] text-[#c6c1b8] hover:border-white/25'
                        }`}
                      >
                        <span
                          className="h-3 w-3 shrink-0 rounded-xs"
                          style={{ backgroundColor: swatch.css }}
                        />
                        <span className="min-w-0 leading-tight break-words">{swatch.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <CharacterPicker value={characterId} onChange={setCharacterId} />

              <div className="flex items-start gap-2 rounded-lg border border-white/10 bg-[#0d1016] p-3 text-[11px] leading-relaxed text-[#9ca3af]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#4ad295]" />
                <span>
                  Your profile, campaign unlocks, and personal bests are stored locally on this
                  device. No account, login, or external server database is required.
                </span>
              </div>
            </form>

            {/* Right Column: Stats & Personal Bests */}
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-lg border border-white/10 bg-[#0d1016] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">
                    Escapes
                  </div>
                  <div className="font-mono-tabular mt-0.5 text-lg font-bold text-[#f4c55b]">
                    {profile.matchesCompleted}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0d1016] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">
                    Mazes
                  </div>
                  <div className="font-mono-tabular mt-0.5 text-lg font-bold text-[#4ad295]">
                    {profile.mapsCompleted.filter((id) => !id.startsWith('tamil_')).length}/{MAZES.length}
                  </div>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#0d1016] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-[#9ca3af]">
                    Campaign
                  </div>
                  <div className="font-mono-tabular mt-0.5 text-lg font-bold text-[#f2ece1]">
                    {campaign.completedMapIds.length}/{MAZES.length}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0d1016] p-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-[#d4a037]">
                  <span className="flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5" />
                    <span>Trophy Cabinet</span>
                  </span>
                  <span className="text-[10px] font-normal text-[#9ca3af]">
                    {unlockBadges.filter((b) => b.unlocked).length}/{unlockBadges.length} earned
                  </span>
                </div>
                {topBadge && (
                  <p className="mb-2 text-[11px] text-[#f4c55b]">
                    Current title: <strong>{topBadge.label}</strong>
                  </p>
                )}
                <div className="grid grid-cols-2 gap-1.5">
                  {unlockBadges.map((badge) => (
                    <div
                      key={badge.id}
                      title={badge.description}
                      className={`rounded border px-2 py-1.5 text-[10px] ${
                        badge.unlocked
                          ? 'border-[#d4a037]/45 bg-[#1a1509] text-[#f4c55b]'
                          : 'border-white/5 bg-[#12151c] text-[#6b7280]'
                      }`}
                    >
                      <span className="block truncate font-semibold">
                        {badge.unlocked ? badge.label : 'Locked'}
                      </span>
                      <span className="block truncate text-[9px] opacity-80">
                        {badge.description}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#0d1016] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#d4a037]">
                  <Award className="h-3.5 w-3.5" />
                  <span>Personal Best Escape Times</span>
                </div>
                {bestEntries.length === 0 ? (
                  <p className="text-xs text-[#6b7280]">
                    Complete any maze in Solo or Co-op to record your personal best times here.
                  </p>
                ) : (
                  <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {bestEntries.map(({ maze, ms }) => (
                      <li
                        key={maze.id}
                        className="flex items-center justify-between rounded border border-white/5 bg-[#12151c] px-2.5 py-1.5"
                      >
                        <span className="truncate text-[#e6dfd3]">
                          {mazeOrderLabel(maze)} {maze.name}
                        </span>
                        <span className="font-mono-tabular font-semibold text-[#f4c55b] shrink-0">
                          {formatElapsedTime(ms)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Reset Stats with Confirmation */}
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex items-center gap-1.5 text-xs text-[#9ca3af] hover:text-[#e86a28]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Reset Local Progress &amp; Stats</span>
                </button>
              ) : (
                <div className="rounded-lg border border-[#e86a28]/45 bg-[#1a1210] p-3 text-xs">
                  <p className="font-medium text-[#f7b08a]">
                    Reset all completed maps, personal bests, and campaign unlocks?
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onResetStats();
                        setConfirmReset(false);
                      }}
                      className="flex items-center gap-1 rounded bg-[#e86a28] px-3 py-1.5 font-semibold text-[#0e1014] hover:bg-[#f07b3c]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Confirm Reset</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded border border-white/15 px-3 py-1.5 text-[#f2ece1] hover:bg-white/5"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/10 px-5 py-3.5">
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-[#c6c1b8] hover:bg-white/5"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            form="profile-identity-form"
            className="flex items-center gap-2 rounded-lg bg-[#d4a037] px-5 py-2 text-sm font-semibold text-[#0e1014] hover:bg-[#e2b046]"
          >
            <UserCheck className="h-4 w-4" />
            <span>Save Profile</span>
          </button>
        </div>
      </div>
    </div>
  );
}
