import { useState } from 'react';
import { ArrowLeft, ArrowRight, Award, Camera, Ghost, RotateCcw, Share2, Sparkles, Trophy, Users } from 'lucide-react';
import {
  evaluateMedal,
  formatSplitDelta,
  formatStopwatch,
} from '../../shared/mazeMechanics.ts';
import type {
  MazeSummary,
  MedalTier,
  PlayerState,
  RunRecap,
  SplitTelemetryItem,
} from '../../shared/types.ts';
import { PLAYER_COLORS } from '../game/GameConfig.ts';
import type { CampaignStats } from '../storage/CampaignStorage.ts';
import { VictoryParticles } from './VictoryParticles.tsx';
import { ResultCardModal } from './ResultCardModal.tsx';
import { RecapMap } from './RecapMap.tsx';
import { shareGameLink } from '../utils/invite.ts';

interface VictoryScreenProps {
  maze: MazeSummary;
  isSolo: boolean;
  elapsedMs: number;
  winnerName: string;
  players: PlayerState[];
  royale?: boolean;
  isNewBest: boolean;
  previousBestMs?: number;
  medal?: MedalTier;
  splits?: SplitTelemetryItem[];
  /** Explored route for the post-finish map (never unseen cells). */
  recap?: RunRecap;
  /** Renders the 3D scene and returns a PNG for Photo Mode. */
  onCapturePhoto?: () => string | null;
  /** First-ever completed run: nudge the player to bring a friend. */
  firstWin?: boolean;
  /** Squad action failure (Rematch / Back to Squad Room) shown on this screen. */
  actionError?: string | null;
  isNewGhostPb?: boolean;
  /** Solo Royale levels: where you finished against the three rival runners. */
  rivalStandings?: { name: string; timeMs: number; isPlayer?: boolean }[];
  campaignStats: CampaignStats;
  roomCode?: string;
  unlockedNextMazeName?: string;
  hasNextLevel: boolean;
  nextMazeName?: string;
  onNextLevel?: () => void;
  onPlayAgain: () => void;
  /** Host-only: start another run in the same squad room. */
  onRematch?: () => void;
  /** Squad only: put the whole party back in the waiting room, same code. */
  onReturnToSquadRoom?: () => void;
  onReturnToLobby: () => void;
}

const MEDAL_STYLES: Record<MedalTier, { label: string; border: string; text: string; bg: string }> = {
  gold: {
    label: 'Gold Medal',
    border: 'border-[#f4c55b]/60',
    text: 'text-[#f4c55b]',
    bg: 'bg-[#221a0b]',
  },
  silver: {
    label: 'Silver Medal',
    border: 'border-[#cbd5e1]/55',
    text: 'text-[#e2e8f0]',
    bg: 'bg-[#171c24]',
  },
  bronze: {
    label: 'Bronze Medal',
    border: 'border-[#d97706]/55',
    text: 'text-[#fb923c]',
    bg: 'bg-[#1f140d]',
  },
  none: {
    label: 'Completed',
    border: 'border-white/15',
    text: 'text-[#c6c1b8]',
    bg: 'bg-[#12151c]',
  },
};

export function VictoryScreen({
  maze,
  isSolo,
  elapsedMs,
  winnerName,
  players,
  royale = false,
  isNewBest,
  previousBestMs,
  medal: propMedal,
  splits = [],
  recap,
  onCapturePhoto,
  firstWin = false,
  actionError = null,
  isNewGhostPb = false,
  rivalStandings,
  campaignStats,
  roomCode,
  unlockedNextMazeName,
  hasNextLevel,
  nextMazeName,
  onNextLevel,
  onPlayAgain,
  onRematch,
  onReturnToSquadRoom,
  onReturnToLobby,
}: VictoryScreenProps) {
  const medal = propMedal ?? evaluateMedal(elapsedMs, maze.parTimesMs);
  const medalStyle = MEDAL_STYLES[medal];
  const [showResultCard, setShowResultCard] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [inviteStatus, setInviteStatus] = useState<'idle' | 'shared' | 'copied' | 'failed'>('idle');

  if (photoMode) {
    return (
      <div className="pointer-events-none absolute inset-0 z-40">
        <div className="pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-white/15 bg-[#0e1014]/92 p-2 shadow-2xl">
          <button
            type="button"
            onClick={() => {
              const data = onCapturePhoto?.();
              if (!data) return;
              const link = document.createElement('a');
              link.href = data;
              link.download = `lantern-maze-${maze.id}-photo.png`;
              document.body.appendChild(link);
              link.click();
              link.remove();
            }}
            className="rounded-lg bg-[#d4a037] px-4 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
          >
            Save Photo
          </button>
          <button
            type="button"
            onClick={() => setPhotoMode(false)}
            className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
          >
            Exit Photo Mode
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="safe-area-hud absolute inset-0 z-30 flex items-center justify-center bg-[#090b10]/86 overflow-y-auto">
      <VictoryParticles />
      <div className="relative z-10 max-h-full w-full max-w-lg overflow-y-auto rounded-xl border border-[#d4a037]/45 bg-[#14171f]/96 p-5 sm:p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#d4a037]/40 bg-[#d4a037]/15">
              <Trophy className="h-6 w-6 text-[#f4c55b]" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#d4a037]">
                Exit Reached · Level {String(maze.order).padStart(2, '0')}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#f2ece1]">
                Maze Conquered
              </h1>
            </div>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold ${medalStyle.border} ${medalStyle.bg} ${medalStyle.text}`}
          >
            <Award className="h-4 w-4" />
            <span>{medalStyle.label}</span>
          </div>
        </div>

        <p className="mb-4 text-sm leading-relaxed text-[#c6c1b8]">
          {isSolo
            ? `You navigated ${maze.name} (${maze.region}) and stepped out through the exit door onto the finish plaza.`
            : royale
              ? `${winnerName} escaped ${maze.name} first and wins Maze Royale.`
              : `All squad members crossed the exit door in ${maze.name}, led by ${winnerName}.`}
        </p>

        {firstWin && (
          <div className="mb-3 rounded-lg border border-[#4ad295]/40 bg-[#0d1d16] px-3.5 py-2.5">
            <p className="text-xs font-semibold text-[#4ad295]">First maze conquered!</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#c6c1b8]">
              Squad rooms, Royale and Weekly Challenges are all free. Bring a friend along.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void shareGameLink('I just finished a maze in Lantern Maze. Play with me!').then(
                    setInviteStatus,
                  );
                }}
                className="rounded-lg bg-[#4ad295] px-3 py-1.5 text-[11px] font-bold text-[#0e1014] hover:bg-[#5fe0a5]"
              >
                Invite a Friend
              </button>
              <span className="text-[10px] text-[#9ca3af]">
                {inviteStatus === 'shared'
                  ? 'Invite shared.'
                  : inviteStatus === 'copied'
                    ? 'Game link copied.'
                    : inviteStatus === 'failed'
                      ? 'Clipboard blocked.'
                      : 'Or install the app from Settings.'}
              </span>
            </div>
          </div>
        )}

        {unlockedNextMazeName && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#4ad295]/45 bg-[#0d1d16] px-3.5 py-2 text-xs font-medium text-[#4ad295]">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>Unlocked Next Campaign Level: {unlockedNextMazeName}</span>
          </div>
        )}

        {isNewGhostPb && isSolo && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#38bdf8]/45 bg-[#0d1822] px-3.5 py-2 text-xs font-medium text-[#7dd3fc]">
            <Ghost className="h-4 w-4 shrink-0" />
            <span>New Personal Best Ghost recorded for your next Solo run.</span>
          </div>
        )}

        <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#0e1015] p-4">
          <div>
            <div className="text-xs text-[#9ca3af]">Completion Time</div>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-2xl font-bold text-[#f4c55b]">
                {formatStopwatch(elapsedMs)}
              </span>
              {isNewBest && (
                <span className="rounded border border-[#4ad295]/45 bg-[#0d1d16] px-1.5 py-0.5 text-[10px] font-semibold text-[#4ad295]">
                  New Best
                </span>
              )}
            </div>
            {previousBestMs !== undefined && !isNewBest && (
              <div className="mt-0.5 font-mono-tabular text-[11px] text-[#9ca3af]">
                Personal Best: {formatStopwatch(previousBestMs)}
              </div>
            )}
            {maze.parTimesMs && (
              <div className="mt-1 font-mono-tabular text-[10px] text-[#9ca3af]">
                Gold {formatStopwatch(maze.parTimesMs.gold)} · Silver{' '}
                {formatStopwatch(maze.parTimesMs.silver)}
              </div>
            )}
          </div>
          <div>
            <div className="text-xs text-[#9ca3af]">Maze</div>
            <div className="text-sm font-semibold text-[#f2ece1] truncate">{maze.name}</div>
            <div className="text-xs text-[#9ca3af]">
              {maze.difficulty} · {maze.width}×{maze.height}
            </div>
          </div>
        </div>

        {/* Solo Royale: standings against the rival runners */}
        {isSolo && rivalStandings && rivalStandings.length > 0 && (
          <div className="mb-4 rounded-xl border border-[#f97316]/30 bg-[#0e1015] p-3">
            <h2 className="mb-2 text-xs font-semibold text-[#fdba74]">
              Race Result:{' '}
              {(() => {
                const index = rivalStandings.findIndex((r) => r.isPlayer);
                if (index < 0) return 'Race complete';
                return index === 0
                  ? 'You won the race!'
                  : `You finished #${index + 1} of ${rivalStandings.length}`;
              })()}
            </h2>
            <ul className="space-y-1">
              {rivalStandings.map((r, idx) => (
                <li
                  key={r.name + idx}
                  style={{ animationDelay: `${idx * 90}ms` }}
                  className={`royale-row-in flex items-center justify-between rounded-md px-2.5 py-1.5 text-xs ${
                    r.isPlayer ? 'bg-[#1f1608] text-[#f4c55b]' : 'bg-[#080a0e] text-[#c6c1b8]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-right font-mono-tabular font-bold">#{idx + 1}</span>
                    <span>{r.isPlayer ? `${r.name} (You)` : r.name}</span>
                  </span>
                  <span className="font-mono-tabular">{formatStopwatch(r.timeMs)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {recap && <RecapMap recap={recap} />}

        {/* Speedrun Splits Breakdown */}
        {splits.length > 0 && (          <div className="mb-4 rounded-xl border border-white/10 bg-[#0e1015] p-3">
            <h2 className="mb-2 text-xs font-semibold text-[#9ca3af]">Split Breakdown</h2>
            <div className="space-y-1">
              {splits.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between text-xs border-b border-white/5 pb-1 last:border-none last:pb-0"
                >
                  <span className="text-[#e5dec9]">{s.label}</span>
                  <div className="flex items-center gap-2.5 font-mono-tabular">
                    {s.deltaMs !== undefined && (
                      <span
                        className={s.deltaMs <= 0 ? 'text-[#4ad295]' : 'text-[#f7b08a]'}
                      >
                        {formatSplitDelta(s.deltaMs)}
                      </span>
                    )}
                    <span className="font-semibold text-[#f4c55b]">
                      {formatStopwatch(s.timeMs)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mb-5 rounded-xl border border-white/10 bg-[#0e1015] px-4 py-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#c6c1b8]">{campaignStats.currentChapterName}</span>
            <span className="font-mono-tabular font-semibold text-[#f4c55b]">
              {campaignStats.completedCount}/{campaignStats.totalCount} ({campaignStats.percentage}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#b88628] to-[#f4c55b]"
              style={{ width: `${campaignStats.percentage}%` }}
            />
          </div>
        </div>

        {!isSolo && players.length > 0 && (
          <div className="mb-5">
            <h2 className="mb-2 text-xs font-medium text-[#9ca3af]">
              {royale ? 'Final Standings' : 'Expedition Roster'}
            </h2>
            <ul className="space-y-2">
              {(royale
                ? [...players].sort((a, b) => {
                    if (a.placement && b.placement) return a.placement - b.placement;
                    if (a.placement) return -1;
                    if (b.placement) return 1;
                    return 0;
                  })
                : players
              ).map((p, rowIndex) => {
                const c = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
                return (
                  <li
                    key={p.id}
                    style={royale ? { animationDelay: `${rowIndex * 90}ms` } : undefined}
                    className={`flex items-center justify-between rounded-lg border border-white/10 bg-[#0e1015] px-3.5 py-2.5 text-sm ${royale ? 'royale-row-in' : ''}`}
                  >
                    <span className="flex items-center gap-2 text-[#f2ece1]">
                      {royale && (
                        <span
                          className="w-6 text-right font-mono-tabular text-xs font-bold"
                          style={{
                            color:
                              p.placement === 1
                                ? '#f4c55b'
                                : p.placement === 2
                                  ? '#cbd5e1'
                                  : p.placement === 3
                                    ? '#d98a4b'
                                    : '#6b7280',
                          }}
                        >
                          {p.placement ? `#${p.placement}` : 'DNF'}
                        </span>
                      )}
                      <span
                        className="h-2.5 w-2.5 rounded-xs"
                        style={{ backgroundColor: c.css }}
                      />
                      <span>{p.displayName}</span>
                    </span>
                    <span
                      className={`font-mono-tabular text-xs ${
                        p.reachedExit ? 'text-[#4ad295]' : 'text-[#d4a037]'
                      }`}
                    >
                      {p.reachedExit
                        ? `Reached Exit (${formatStopwatch(p.exitTimeMs ?? elapsedMs)})`
                        : 'Still exploring'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {actionError && (
          <p
            role="alert"
            className="mb-3 rounded-lg border border-[#e86a28]/45 bg-[#1a1210] px-3.5 py-2 text-xs font-medium text-[#f7b08a]"
          >
            {actionError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setPhotoMode(true)}
            className="flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
          >
            <Camera className="h-4 w-4" />
            <span>Photo Mode</span>
          </button>
          <button
            type="button"
            onClick={() => setShowResultCard(true)}
            className="flex items-center gap-2 rounded-lg border border-[#38bdf8]/45 bg-[#0d1822] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#7dd3fc] hover:bg-[#38bdf8]/15"
          >
            <Share2 className="h-4 w-4" />
            <span>Share Result</span>
          </button>
          {!isSolo && onRematch && (
            <button
              type="button"
              onClick={onRematch}
              className="flex items-center gap-2 rounded-lg border border-[#4ad295]/45 bg-[#0d1d16] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#4ad295] hover:bg-[#4ad295]/15"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Rematch</span>
            </button>
          )}
          {!isSolo && onReturnToSquadRoom && (
            <button
              type="button"
              onClick={onReturnToSquadRoom}
              className="flex items-center gap-2 rounded-lg border border-[#f4c55b]/45 bg-[#221a0b] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#f4c55b] hover:bg-[#f4c55b]/15"
            >
              <Users className="h-4 w-4" />
              <span>Back to Squad Room</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToLobby}
            className="flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isSolo ? 'Return to Lobby' : 'Leave Squad'}</span>
          </button>
          {isSolo && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex items-center gap-2 rounded-lg border border-[#d4a037]/45 bg-[#19150d] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Race Ghost / Replay</span>
            </button>
          )}
          {isSolo && hasNextLevel && onNextLevel && !maze.isProcedural && (
            <button
              type="button"
              onClick={onNextLevel}
              className="flex items-center gap-2 rounded-lg bg-[#d4a037] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#0e1014] hover:bg-[#e2b046]"
            >
              <span>Next{nextMazeName ? `: ${nextMazeName}` : ' Level'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      {showResultCard && (
        <ResultCardModal
          input={{
            mazeName: maze.name,
            timeMs: elapsedMs,
            medal,
            modeLabel: isSolo ? 'Solo' : royale ? 'Royale' : 'Squad',
            playerNames: players.map((p) => p.displayName),
            roomCode,
            isNewBest,
          }}
          onClose={() => setShowResultCard(false)}
        />
      )}
    </div>
  );
}
