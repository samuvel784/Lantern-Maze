import { useState } from 'react';
import { ArrowLeft, ArrowRight, Award, Ghost, RotateCcw, Share2, Sparkles, Star, Trophy, Users } from 'lucide-react';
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
import { maxStarsForMaze, starCountForRun } from '../storage/StarStorage.ts';
import { VictoryParticles } from './VictoryParticles.tsx';
import { ResultCardModal } from './ResultCardModal.tsx';
import { RecapMap } from './RecapMap.tsx';
import { shareGameLink } from '../utils/invite.ts';
import { mazeRunLabel } from '../utils/mazeLabel.ts';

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
  /** Each squad member's own explored route, keyed by player id. */
  playerRecaps?: Record<string, RunRecap>;
  /** First-ever completed run: nudge the player to bring a friend. */
  firstWin?: boolean;
  /** Squad action failure (Rematch / Back to Squad Room) shown on this screen. */
  actionError?: string | null;
  isNewGhostPb?: boolean;
  /** Solo Royale levels: where you finished against the three rival runners. */
  rivalStandings?: { name: string; timeMs: number; isPlayer?: boolean }[];
  /** Relics active in this run (0 when the level has no relic rule). */
  relicTotal?: number;
  /** How many active relics were collected during this run. */
  relicCollected?: number;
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

const MEDAL_SHORT: Record<MedalTier, string> = {
  gold: 'Gold',
  silver: 'Silver',
  bronze: 'Bronze',
  none: 'Completed',
};

function placementFor(player: PlayerState, players: PlayerState[]): number | null {
  if (player.placement) return player.placement;
  if (!player.reachedExit) return null;
  const finishers = players
    .filter((p) => p.reachedExit && typeof p.exitTimeMs === 'number')
    .sort((a, b) => (a.exitTimeMs ?? 0) - (b.exitTimeMs ?? 0));
  const index = finishers.findIndex((p) => p.id === player.id);
  return index >= 0 ? index + 1 : null;
}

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
  playerRecaps,
  firstWin = false,
  actionError = null,
  isNewGhostPb = false,
  rivalStandings,
  relicTotal = 0,
  relicCollected = 0,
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
  const earnedStars = starCountForRun(elapsedMs, maze.parTimesMs, relicTotal, relicCollected);
  const maxStars = maxStarsForMaze(relicTotal);
  const [showResultCard, setShowResultCard] = useState(false);
  const [inviteStatus, setInviteStatus] = useState<'idle' | 'shared' | 'copied' | 'failed'>('idle');

  const orderedPlayers = royale
    ? [...players].sort((a, b) => {
        if (a.placement && b.placement) return a.placement - b.placement;
        if (a.placement) return -1;
        if (b.placement) return 1;
        return (a.exitTimeMs ?? Number.POSITIVE_INFINITY) - (b.exitTimeMs ?? Number.POSITIVE_INFINITY);
      })
    : [...players].sort((a, b) => {
        if (a.reachedExit !== b.reachedExit) return a.reachedExit ? -1 : 1;
        // Co-op finishers share the final squad time, so exit order decides rank.
        if (a.placement && b.placement) return a.placement - b.placement;
        if (a.placement) return -1;
        if (b.placement) return 1;
        return (a.exitTimeMs ?? 0) - (b.exitTimeMs ?? 0);
      });

  return (
    <div className="safe-area-hud absolute inset-0 z-30 flex items-center justify-center overflow-hidden bg-[#090b10]/86 p-2 sm:p-4">
      <VictoryParticles />
      <div className="relative z-10 flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-[#d4a037]/45 bg-[#14171f]/96 p-2.5 shadow-2xl sm:max-h-[min(96dvh,780px)] sm:p-4">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4a037]/40 bg-[#d4a037]/15 sm:h-10 sm:w-10">
              <Trophy className="h-4 w-4 text-[#f4c55b] sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-medium text-[#d4a037] sm:text-xs">
                Exit Reached · {mazeRunLabel(maze)} · {maze.name}
              </p>
              <h1 className="font-display text-lg font-bold leading-tight text-[#f2ece1] sm:text-2xl">
                Maze Conquered
              </h1>
            </div>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold sm:px-3 sm:text-xs ${medalStyle.border} ${medalStyle.bg} ${medalStyle.text}`}
          >
            <Award className="h-3.5 w-3.5" />
            <span>{medalStyle.label}</span>
          </div>
        </div>

        {/* Main content: two columns on landscape, tight stack on narrow portrait */}
        <div className="mt-2 grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto sm:mt-3 sm:gap-3 md:grid-cols-2 md:overflow-hidden">
          {/* Left: run summary */}
          <div className="flex min-h-0 min-w-0 flex-col gap-1.5 sm:gap-2 md:overflow-y-auto">
            <p className="line-clamp-2 text-[11px] leading-snug text-[#c6c1b8] sm:text-xs">
              {isSolo
                ? `You navigated ${maze.name} (${maze.region}) and stepped out through the exit door.`
                : royale
                  ? `${winnerName} escaped ${maze.name} first and wins Maze Royale.`
                  : `All squad members crossed the exit door in ${maze.name}, led by ${winnerName}.`}
            </p>

            <div className="grid shrink-0 grid-cols-2 gap-2 rounded-lg border border-white/10 bg-[#0e1015] p-2 sm:p-2.5">
              <div className="min-w-0">
                <div className="text-[10px] text-[#9ca3af]">Completion Time</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-tabular text-lg font-bold leading-tight text-[#f4c55b] sm:text-2xl">
                    {formatStopwatch(elapsedMs)}
                  </span>
                  {isNewBest && (
                    <span className="rounded border border-[#4ad295]/45 bg-[#0d1d16] px-1 py-0.5 text-[9px] font-semibold text-[#4ad295]">
                      New Best
                    </span>
                  )}
                </div>
                {previousBestMs !== undefined && !isNewBest && (
                  <div className="font-mono-tabular text-[10px] text-[#9ca3af]">
                    Personal Best: {formatStopwatch(previousBestMs)}
                  </div>
                )}
                {maze.parTimesMs && (
                  <>
                    <div className="font-mono-tabular text-[9px] leading-tight text-[#9ca3af]">
                      Gold {formatStopwatch(maze.parTimesMs.gold)} · Silver{' '}
                      {formatStopwatch(maze.parTimesMs.silver)}
                    </div>
                    {earnedStars > 0 && (
                      <div
                        className="mt-1 flex items-center gap-0.5"
                        aria-label={`${earnedStars} of ${maxStars} stars earned`}
                        title={`${earnedStars} of ${maxStars} stars earned`}
                      >
                        {Array.from({ length: maxStars }, (_, i) => i + 1).map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${
                              n <= earnedStars
                                ? 'fill-[#f4c55b] text-[#f4c55b]'
                                : 'text-[#4b5563]'
                            }`}
                            aria-hidden="true"
                          />
                        ))}
                        <span className="ml-1 text-[9px] font-semibold text-[#f4c55b]">
                          {earnedStars}/{maxStars} Stars
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] text-[#9ca3af]">Maze</div>
                <div className="truncate text-xs font-semibold text-[#f2ece1] sm:text-sm">{maze.name}</div>
                <div className="text-[10px] text-[#9ca3af]">
                  {maze.difficulty} · {maze.width}×{maze.height}
                </div>
              </div>
            </div>

            {/* Status notices */}
            {(firstWin || unlockedNextMazeName || (isNewGhostPb && isSolo)) && (
              <div className="flex min-h-0 shrink-0 flex-col gap-1">
                {firstWin && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-[#4ad295]/40 bg-[#0d1d16] px-2 py-1.5 text-[10px]">
                    <span className="text-[#c6c1b8]">
                      <span className="font-semibold text-[#4ad295]">First maze conquered!</span> Squad
                      rooms, Royale and Weekly Challenges are free — bring a friend.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void shareGameLink('I just finished a maze in Lantern Maze. Play with me!').then(
                          setInviteStatus,
                        );
                      }}
                      className="shrink-0 rounded-md bg-[#4ad295] px-2 py-1 text-[10px] font-bold text-[#0e1014] hover:bg-[#5fe0a5]"
                    >
                      {inviteStatus === 'shared'
                        ? 'Invite shared'
                        : inviteStatus === 'copied'
                          ? 'Link copied'
                          : inviteStatus === 'failed'
                            ? 'Clipboard blocked'
                            : 'Invite a Friend'}
                    </button>
                  </div>
                )}
                {unlockedNextMazeName && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-[#4ad295]/45 bg-[#0d1d16] px-2 py-1 text-[10px] font-medium text-[#4ad295]">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span>Unlocked Next Campaign Level: {unlockedNextMazeName}</span>
                  </div>
                )}
                {isNewGhostPb && isSolo && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-[#38bdf8]/45 bg-[#0d1822] px-2 py-1 text-[10px] font-medium text-[#7dd3fc]">
                    <Ghost className="h-3.5 w-3.5 shrink-0" />
                    <span>New Personal Best Ghost recorded for your next Solo run.</span>
                  </div>
                )}
              </div>
            )}

            {/* Solo Royale standings */}
            {isSolo && rivalStandings && rivalStandings.length > 0 && (
              <div className="shrink-0 rounded-lg border border-[#f97316]/30 bg-[#0e1015] p-2">
                <h2 className="mb-1 text-[10px] font-semibold text-[#fdba74]">
                  Race Result:{' '}
                  {(() => {
                    const index = rivalStandings.findIndex((r) => r.isPlayer);
                    if (index < 0) return 'Race complete';
                    return index === 0
                      ? 'You won the race!'
                      : `You finished #${index + 1} of ${rivalStandings.length}`;
                  })()}
                </h2>
                <ul className="grid grid-cols-2 gap-1">
                  {rivalStandings.map((r, idx) => (
                    <li
                      key={r.name + idx}
                      style={{ animationDelay: `${idx * 90}ms` }}
                      className={`royale-row-in flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-[10px] ${
                        r.isPlayer ? 'bg-[#1f1608] text-[#f4c55b]' : 'bg-[#080a0e] text-[#c6c1b8]'
                      }`}
                    >
                      <span className="truncate">
                        #{idx + 1} {r.isPlayer ? `${r.name} (You)` : r.name}
                      </span>
                      <span className="shrink-0 font-mono-tabular">{formatStopwatch(r.timeMs)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Speedrun splits */}
            {splits.length > 0 && (
              <div className="min-h-0 shrink-0 rounded-lg border border-white/10 bg-[#0e1015] p-2">
                <h2 className="mb-1 text-[10px] font-semibold text-[#9ca3af]">Split Breakdown</h2>
                <div className="grid grid-cols-1 gap-0.5 sm:grid-cols-2 sm:gap-x-3">
                  {splits.slice(0, 6).map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 border-b border-white/5 pb-0.5 text-[10px] last:border-none"
                    >
                      <span className="truncate text-[#e5dec9]">{s.label}</span>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono-tabular">
                        {s.deltaMs !== undefined && (
                          <span className={s.deltaMs <= 0 ? 'text-[#4ad295]' : 'text-[#f7b08a]'}>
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

            {/* Campaign progress compact */}
            <div className="shrink-0 rounded-lg border border-white/10 bg-[#0e1015] px-2 py-1.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="truncate text-[#c6c1b8]">{campaignStats.currentChapterName}</span>
                <span className="shrink-0 font-mono-tabular font-semibold text-[#f4c55b]">
                  {campaignStats.completedCount}/{campaignStats.totalCount} ({campaignStats.percentage}%)
                </span>
              </div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#b88628] to-[#f4c55b]"
                  style={{ width: `${campaignStats.percentage}%` }}
                />
              </div>
            </div>

            {actionError && (
              <p
                role="alert"
                className="shrink-0 rounded-lg border border-[#e86a28]/45 bg-[#1a1210] px-2 py-1 text-[10px] font-medium text-[#f7b08a]"
              >
                {actionError}
              </p>
            )}
          </div>

          {/* Right: explored route(s) and squad roster */}
          <div className="flex min-h-0 min-w-0 flex-col gap-2 md:overflow-y-auto">
            {isSolo ? (
              recap ? (
                <RecapMap recap={recap} className="min-h-0 flex-1" />
              ) : null
            ) : (
              <>
                <div className="shrink-0 text-[10px] font-medium text-[#9ca3af]">
                  {royale ? 'Final Standings & Routes' : 'Expedition Roster & Routes'} · Only each
                  player’s own explored cells are shown
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {orderedPlayers.map((p, rowIndex) => {
                    const c = PLAYER_COLORS[p.colorIndex % PLAYER_COLORS.length];
                    const placement = placementFor(p, players);
                    const playerMedal: MedalTier = p.reachedExit
                      ? evaluateMedal(p.exitTimeMs ?? elapsedMs, maze.parTimesMs)
                      : 'none';
                    const route = playerRecaps?.[p.id];
                    return (
                      <div
                        key={p.id}
                        style={royale ? { animationDelay: `${rowIndex * 90}ms` } : undefined}
                        className={`flex min-h-0 items-center gap-2 rounded-lg border border-white/10 bg-[#0e1015] p-1.5 ${royale ? 'royale-row-in' : ''}`}
                      >
                        {route ? (
                          <RecapMap
                            recap={route}
                            compact
                            title={p.displayName}
                            color={c.css}
                            className="w-16 shrink-0 sm:w-20"
                          />
                        ) : (
                          <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0a0c11] text-[9px] text-[#6b7280] sm:w-20">
                            No route
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {placement !== null && (
                              <span
                                className="shrink-0 font-mono-tabular text-[10px] font-bold"
                                style={{
                                  color:
                                    placement === 1
                                      ? '#f4c55b'
                                      : placement === 2
                                        ? '#cbd5e1'
                                        : placement === 3
                                          ? '#d98a4b'
                                          : '#6b7280',
                                }}
                              >
                                #{placement}
                              </span>
                            )}
                            <span
                              className="h-2 w-2 shrink-0 rounded-sm"
                              style={{ backgroundColor: c.css }}
                            />
                            <span className="truncate text-[11px] font-semibold text-[#f2ece1]">
                              {p.displayName}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[9px] leading-tight">
                            {p.reachedExit ? (
                              <>
                                <span className="font-mono-tabular text-[#4ad295]">
                                  {formatStopwatch(p.exitTimeMs ?? elapsedMs)}
                                </span>
                                <span
                                  className={
                                    playerMedal === 'gold'
                                      ? 'text-[#f4c55b]'
                                      : playerMedal === 'silver'
                                        ? 'text-[#e2e8f0]'
                                        : playerMedal === 'bronze'
                                          ? 'text-[#fb923c]'
                                          : 'text-[#c6c1b8]'
                                  }
                                >
                                  {MEDAL_SHORT[playerMedal]}
                                </span>
                              </>
                            ) : (
                              <span className="text-[#f7b08a]">
                                {p.connected ? 'Still exploring' : 'Left squad'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="mt-2 flex shrink-0 flex-wrap items-center justify-end gap-1.5 sm:mt-3 sm:gap-2">
          <button
            type="button"
            onClick={() => setShowResultCard(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[#38bdf8]/45 bg-[#0d1822] px-2.5 py-1.5 text-[11px] font-semibold text-[#7dd3fc] hover:bg-[#38bdf8]/15 sm:px-3.5 sm:py-2 sm:text-sm"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Share Result</span>
          </button>
          {!isSolo && onRematch && (
            <button
              type="button"
              onClick={onRematch}
              className="flex items-center gap-1.5 rounded-lg border border-[#4ad295]/45 bg-[#0d1d16] px-2.5 py-1.5 text-[11px] font-semibold text-[#4ad295] hover:bg-[#4ad295]/15 sm:px-3.5 sm:py-2 sm:text-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Rematch</span>
            </button>
          )}
          {!isSolo && onReturnToSquadRoom && (
            <button
              type="button"
              onClick={onReturnToSquadRoom}
              className="flex items-center gap-1.5 rounded-lg border border-[#f4c55b]/45 bg-[#221a0b] px-2.5 py-1.5 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#f4c55b]/15 sm:px-3.5 sm:py-2 sm:text-sm"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Back to Squad Room</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReturnToLobby}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-medium text-[#f2ece1] hover:border-[#d4a037]/60 sm:px-3.5 sm:py-2 sm:text-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{isSolo ? 'Return to Lobby' : 'Leave Squad'}</span>
          </button>
          {isSolo && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex items-center gap-1.5 rounded-lg border border-[#d4a037]/45 bg-[#19150d] px-2.5 py-1.5 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20 sm:px-3.5 sm:py-2 sm:text-sm"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Replay Maze</span>
            </button>
          )}
          {isSolo && hasNextLevel && onNextLevel && !maze.isProcedural && (
            <button
              type="button"
              onClick={onNextLevel}
              className="flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-3 py-1.5 text-[11px] font-semibold text-[#0e1014] hover:bg-[#e2b046] sm:px-4 sm:py-2 sm:text-sm"
            >
              <span>Next{nextMazeName ? `: ${nextMazeName}` : ' Level'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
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
