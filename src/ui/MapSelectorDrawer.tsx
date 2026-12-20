import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CloudRain,
  Compass,
  Dices,
  Layers,
  Lock,
  Play,
  Star,

  X,
} from 'lucide-react';
import type { MazeDefinition, MazeDifficulty, WeatherType } from '../../shared/types.ts';
import { maxStarsForMazeDefinition, type StarMap } from '../storage/StarStorage.ts';
import {
  getCampaignStats,
  isCampaignMapUnlocked,
  type CampaignProgress,
} from '../storage/CampaignStorage.ts';
import { formatElapsedTime } from '../utils/format.ts';
import { isHeritageMaze, mazeOrderLabel } from '../utils/mazeLabel.ts';
import {
  MAP_COLLECTION_TABS,
  getMapCollection,
  type MapCollectionTab,
} from '../utils/mapCollections.ts';

interface MapSelectorDrawerProps {
  mazes: readonly MazeDefinition[];
  selectedMaze: MazeDefinition;
  campaign: CampaignProgress;
  /** Best star ratings keyed by maze id. */
  stars?: StarMap;
  /** Locally completed Daily / Weekly / Endless procedural maze ids. */
  completedProceduralIds?: readonly string[];
  /** Squad rooms: every map is free to pick, whatever the story progress. */
  allUnlocked?: boolean;
  canEdit: boolean;
  onSelectMaze: (maze: MazeDefinition) => void;
  onLaunchMaze?: (maze: MazeDefinition) => void;
  onOpenEndlessGenerator?: () => void;
  onClose: () => void;
}

const STYLE_LABELS: Record<string, string> = {
  handcrafted: 'Handcrafted',
  classic: 'Winding',
  bushy: 'Branching',
  braid: 'Looping',
  rings: 'Circular',
  rooms: 'Halls',
  cave: 'Caverns',
};
const OBJECTIVE_LABELS: Record<string, string> = {
  escape: 'End to end',
  center_out: 'Start in the middle',
  core_run: 'Find the marble, then out',
};

const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: 'Clear Torchlight',
  light_mist: 'Light Mist',
  heavy_fog: 'Dense Fog',
  rain: 'Steady Rain',
  snow: 'Falling Snow',
  dust: 'Desert Dust',
  ash: 'Volcanic Ash',
  storm: 'Tempest Storm',
};

const DIFFICULTY_COLORS: Record<MazeDifficulty, string> = {
  Easy: 'border-[#4ad295]/40 bg-[#0d1d16] text-[#4ad295]',
  Medium: 'border-[#60a5fa]/40 bg-[#101928] text-[#93c5fd]',
  Hard: 'border-[#d4a037]/45 bg-[#1d170c] text-[#f4c55b]',
  Expert: 'border-[#e86a28]/45 bg-[#20120c] text-[#f7b08a]',
  Nightmare: 'border-[#ef4444]/45 bg-[#220e12] text-[#fca5a5]',
};

function WorldEmblemBadge({ maze }: { maze: MazeDefinition }) {
  return (
    <div
      className="flex h-20 w-20 sm:h-24 sm:w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-[#090b10]"
      aria-hidden="true"
    >
      <Compass className="h-6 w-6 text-[#d4a037]" />
      <span className="font-mono-tabular text-[10px] font-bold uppercase text-[#f2ece1]">
        {mazeOrderLabel(maze)}
      </span>
    </div>
  );
}

export function MapSelectorDrawer({
  mazes,
  selectedMaze,
  campaign,
  stars = {},
  completedProceduralIds = [],
  canEdit,
  allUnlocked = false,
  onSelectMaze,
  onLaunchMaze,
  onOpenEndlessGenerator,
  onClose,
}: MapSelectorDrawerProps) {
  const [collectionTab, setCollectionTab] = useState<MapCollectionTab>('All');
  const campaignStats = useMemo(() => getCampaignStats(campaign), [campaign]);
  const challengeCount = useMemo(() => mazes.filter((m) => m.isProcedural).length, [mazes]);

  const filteredMazes = useMemo(
    () => getMapCollection(mazes, collectionTab),
    [mazes, collectionTab],
  );

  return (
    <div className="safe-area-hud absolute inset-0 z-30 flex items-center justify-center bg-[#07090d]/90 p-2 sm:p-5">
      <div className="flex h-full max-h-[680px] w-full max-w-5xl flex-col rounded-xl border border-[#d4a037]/35 bg-[#12151c] shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-white/10 px-3.5 py-2.5 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-[#d4a037]" />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#f2ece1]">
                Lantern Maze Atlas · {campaignStats.totalCount} Worlds
                {challengeCount > 0 ? ` · ${challengeCount} Challenges` : ''}
              </h2>
              <p className="text-[11px] text-[#9ca3af]">
                Collection · {campaignStats.currentChapterName} · {campaignStats.percentage}% Completed
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenEndlessGenerator && canEdit && (
              <button
                type="button"
                onClick={onOpenEndlessGenerator}
                className="flex items-center gap-1.5 rounded-lg border border-[#d4a037]/45 bg-[#1a160d] px-3 py-1.5 text-xs font-semibold text-[#f4c55b] hover:border-[#d4a037]"
              >
                <Dices className="h-3.5 w-3.5" />
                <span>Endless Generator</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close map selection"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Progress bar + collection tabs (difficulty, Heritage, Daily, Weekly) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0e1016] px-3.5 py-2 sm:px-5">
          <div className="flex min-w-[150px] flex-1 items-center gap-2">
            <span className="text-[10px] sm:text-xs font-semibold text-[#f4c55b] whitespace-nowrap">
              Progress: {campaignStats.completedCount}/{campaignStats.totalCount}
            </span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-white/10 bg-[#14171f]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#b88628] to-[#4ad295]"
                style={{ width: `${campaignStats.percentage}%` }}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Map collections">
            {MAP_COLLECTION_TABS.map((tab) => {
              const active = collectionTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCollectionTab(tab)}
                  className={`rounded-md border px-2 py-1 text-[10px] sm:text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                      : 'border-white/10 bg-[#14171f] text-[#c6c1b8] hover:border-white/25'
                  }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {!canEdit && (
            <div className="rounded-md border border-[#d4a037]/30 bg-[#1a160d] px-3 py-1 text-xs text-[#f4c55b]">
              Only the squad leader can change the active map in an online room.
            </div>
          )}
        </div>

        {/* 2-Column Landscape Map Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredMazes.map((maze) => {
              const unlocked =
                allUnlocked ||
                maze.isProcedural ||
                isHeritageMaze(maze) ||
                isCampaignMapUnlocked(campaign, maze.id);
              const bestTime = campaign.bestTimesMs[maze.id];
              const starCount = stars[maze.id] ?? 0;
              const completed =
                campaign.completedMapIds.includes(maze.id) ||
                (maze.isProcedural && completedProceduralIds.includes(maze.id)) ||
                (isHeritageMaze(maze) && starCount > 0);
              const isDaily = Boolean(maze.isDaily) || /^daily_/.test(maze.id);
              const isWeekly = /^weekly_/.test(maze.id);
              const maxStars = maxStarsForMazeDefinition(maze);
              const active = selectedMaze.id === maze.id;
              const disabled = !canEdit || !unlocked;

              return (
                <div
                  key={maze.id}
                  onClick={() => {
                    if (!disabled) onSelectMaze(maze);
                  }}
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  onKeyDown={(e) => {
                    if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      onSelectMaze(maze);
                    }
                  }}
                  aria-disabled={disabled}
                  className={`flex items-center gap-3.5 rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-[#d4a037] bg-[#1a160d]'
                      : unlocked
                        ? 'border-white/10 bg-[#0d1016] hover:border-white/25 cursor-pointer'
                        : 'border-white/5 bg-[#0a0c10] opacity-60 cursor-not-allowed'
                  }`}
                >
                  <div className="relative shrink-0">
                    <WorldEmblemBadge maze={maze} />
                    {!unlocked && (
                      <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-[#090b10]/75">
                        <Lock className="h-5 w-5 text-[#9ca3af]" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular text-[11px] font-bold text-[#d4a037]">
                          {mazeOrderLabel(maze)}
                        </span>
                        <span className="truncate text-sm font-bold text-[#f2ece1]">
                          {maze.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {maze.parTimesMs && (
                          <span
                            className="mr-1 inline-flex items-center gap-0.5"
                            aria-label={`${starCount} of ${maxStars} stars earned`}
                            title={`${starCount} of ${maxStars} stars earned`}
                          >
                            {Array.from({ length: maxStars }, (_, i) => i + 1).map((n) => (
                              <Star
                                key={n}
                                className={`h-3 w-3 ${
                                  n <= starCount
                                    ? 'fill-[#f4c55b] text-[#f4c55b]'
                                    : 'text-[#4b5563]'
                                }`}
                                aria-hidden="true"
                              />
                            ))}
                          </span>
                        )}
                        {completed && (
                          <CheckCircle2
                            className="h-4 w-4 text-[#4ad295]"
                            aria-label="Completed"
                          />
                        )}
                        {active && <Check className="h-4 w-4 text-[#f4c55b]" />}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-semibold ${DIFFICULTY_COLORS[maze.difficulty]}`}
                      >
                        {maze.difficulty}
                      </span>
                      {isDaily && (
                        <span className="rounded border border-[#60a5fa]/45 px-1.5 py-0.5 font-semibold text-[#93c5fd]">
                          Daily
                        </span>
                      )}
                      {isWeekly && (
                        <span className="rounded border border-[#d4a037]/50 px-1.5 py-0.5 font-semibold text-[#f4c55b]">
                          Weekly
                        </span>
                      )}
                      {completed && (
                        <span className="rounded border border-[#4ad295]/45 px-1.5 py-0.5 font-semibold text-[#4ad295]">
                          Completed
                        </span>
                      )}
                      <span className="text-[#c6c1b8]">{maze.region}</span>
                      <span className="text-[#6b7280]">·</span>
                      <span className="inline-flex items-center gap-1 text-[#9ca3af]">
                        <CloudRain className="h-3 w-3 text-[#60a5fa]" />
                        {WEATHER_LABELS[maze.weather]}
                      </span>
                    </div>

                    {maze.story && (
                      <div className="flex flex-wrap items-center gap-1 text-[10px]">
                        <span className="rounded border border-white/15 px-1.5 py-0.5 text-[#c6c1b8]">
                          {STYLE_LABELS[maze.story.style] ?? maze.story.style}
                        </span>
                        <span className="rounded border border-white/15 px-1.5 py-0.5 text-[#c6c1b8]">
                          {OBJECTIVE_LABELS[maze.story.objective]}
                        </span>
                        {maze.story.rules.ghost && (
                          <span className="rounded border border-[#60a5fa]/40 px-1.5 py-0.5 text-[#93c5fd]">Ghost</span>
                        )}
                        {maze.story.rules.marble && (
                          <span className="rounded border border-[#fbbf24]/40 px-1.5 py-0.5 text-[#fcd34d]">Marbles</span>
                        )}
                        {maze.story.rules.royale && (
                          <span className="rounded border border-[#f97316]/40 px-1.5 py-0.5 text-[#fdba74]">Rivals</span>
                        )}
                      </div>
                    )}

                    <p className="line-clamp-2 text-[11px] leading-snug text-[#9ca3af]">
                      {maze.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px] text-[#c6c1b8]">
                      <span className="font-mono-tabular">
                        {maze.width}×{maze.height}
                        {maze.metrics
                          ? ` · Path ${maze.metrics.shortestPathSteps} · Forks ${maze.metrics.intersections} · Loops ${maze.metrics.alternateRoutes}`
                          : ''}
                      </span>
                      {bestTime !== undefined && (
                        <span className="font-mono-tabular font-semibold text-[#4ad295]">
                          PB {formatElapsedTime(bestTime)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3">
          <div className="text-xs text-[#c6c1b8]">
            Selected:{' '}
            <span className="font-semibold text-[#f4c55b]">
              {mazeOrderLabel(selectedMaze)} {selectedMaze.name}
            </span>{' '}
            ({selectedMaze.difficulty})
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-[#f2ece1] hover:border-[#d4a037]/60"
            >
              Confirm Map
            </button>
            {onLaunchMaze && canEdit && (
              <button
                type="button"
                onClick={() => onLaunchMaze(selectedMaze)}
                className="flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-5 py-2 text-sm font-bold text-[#0e1014] hover:bg-[#e2b046]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Enter Selected Maze</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
