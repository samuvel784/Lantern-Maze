import { useState } from 'react';
import { Calendar, Dices, Play, Sparkles, X } from 'lucide-react';
import { createRandomSeedCode, getDailyMazeParams } from '../../shared/proceduralMaze.ts';
import type {
  MaterialThemeId,
  MazeDifficulty,
  ProceduralMazeParams,
  ProceduralSizePreset,
} from '../../shared/types.ts';

interface EndlessGeneratorModalProps {
  initialParams?: ProceduralMazeParams | null;
  canLaunchSolo: boolean;
  onSelectProcedural: (params: ProceduralMazeParams, launchImmediately: boolean) => void;
  onClose: () => void;
}

const THEMES: { id: MaterialThemeId; label: string }[] = [
  { id: 'limestone', label: 'Limestone Ruins' },
  { id: 'sandstone', label: 'Desert Sandstone' },
  { id: 'basalt', label: 'Basalt Citadel' },
  { id: 'obsidian', label: 'Obsidian Spire' },
  { id: 'hedge_foliage', label: 'Royal Hedge' },
  { id: 'wood', label: 'Timber Palisade' },
  { id: 'ice', label: 'Glacial Ice' },
  { id: 'wet_stone', label: 'Sunken Stone' },
  { id: 'steel', label: 'Foundry Steel' },
  { id: 'futuristic_metal', label: 'Chrono Array' },
];

const DIFFICULTIES: MazeDifficulty[] = ['Easy', 'Medium', 'Hard', 'Expert', 'Nightmare'];
const SIZES: { id: ProceduralSizePreset; label: string; dim: string }[] = [
  { id: 'compact', label: 'Compact', dim: '15×15' },
  { id: 'standard', label: 'Standard', dim: '19×19' },
  { id: 'grand', label: 'Grand', dim: '25×25' },
];

export function EndlessGeneratorModal({
  initialParams,
  canLaunchSolo,
  onSelectProcedural,
  onClose,
}: EndlessGeneratorModalProps) {
  const daily = getDailyMazeParams();
  const [seed, setSeed] = useState(
    initialParams && !initialParams.isDaily ? initialParams.seed : createRandomSeedCode(),
  );
  const [difficulty, setDifficulty] = useState<MazeDifficulty>(
    initialParams?.difficulty ?? 'Medium',
  );
  const [size, setSize] = useState<ProceduralSizePreset>(initialParams?.size ?? 'standard');
  const [materialTheme, setMaterialTheme] = useState<MaterialThemeId>(
    initialParams?.materialTheme ?? 'limestone',
  );
  const buildParams = (): ProceduralMazeParams => ({
    seed: seed.trim().toUpperCase() || createRandomSeedCode(),
    difficulty,
    size,
    materialTheme,
    isDaily: false,
  });

  return (
    <div className="safe-area-hud absolute inset-0 z-30 flex items-center justify-center bg-[#07090d]/88 p-3 sm:p-5">
      <div className="w-full max-w-xl rounded-2xl border border-[#d4a037]/40 bg-[#12151c] p-5 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[#d4a037]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#f2ece1]">
                Daily Trial & Endless Generator
              </h2>
              <p className="text-[11px] text-[#9ca3af]">
                Deterministic seeded labyrinths playable in Solo or Co-op
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close generator"
            className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Daily Seeded Trial Banner */}
        <div className="mb-4 rounded-xl border border-[#d4a037]/45 bg-[#18140d] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f4c55b]">
                <Calendar className="h-3.5 w-3.5" />
                <span>Today’s Daily Challenge · {daily.dailyDateKey}</span>
              </div>
              <p className="mt-0.5 font-mono-tabular text-[11px] text-[#c6c1b8]">
                Seed: {daily.seed} · {daily.difficulty} · {daily.materialTheme.replace(/_/g, ' ')} ·{' '}
                {daily.weather?.replace(/_/g, ' ')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectProcedural(daily, canLaunchSolo)}
              className="flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-3.5 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{canLaunchSolo ? 'Play Daily' : 'Set Squad Daily'}</span>
            </button>
          </div>
        </div>

        {/* Custom Procedural Seed Form */}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#c6c1b8]">
              Maze Seed
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={24}
                value={seed}
                onChange={(e) => setSeed(e.target.value.toUpperCase())}
                placeholder="EXP-8492A"
                className="h-9 flex-1 rounded-lg border border-white/15 bg-[#0b0d12] px-3 font-mono-tabular text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSeed(createRandomSeedCode())}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-[#171b24] px-3 text-xs font-semibold text-[#f4c55b] hover:border-[#d4a037]"
              >
                <Dices className="h-3.5 w-3.5" />
                <span>Random</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#c6c1b8]">
                Difficulty
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as MazeDifficulty)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0b0d12] px-2.5 text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#c6c1b8]">
                Labyrinth Size
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {SIZES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSize(s.id)}
                    className={`rounded-lg border py-1.5 text-center text-[11px] font-semibold transition-colors ${
                      size === s.id
                        ? 'border-[#d4a037] bg-[#1a160d] text-[#f4c55b]'
                        : 'border-white/10 bg-[#0b0d12] text-[#c6c1b8] hover:border-white/25'
                    }`}
                  >
                    <div>{s.label}</div>
                    <div className="font-mono-tabular text-[9px] text-[#9ca3af]">{s.dim}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#c6c1b8]">
                Architecture Theme
              </label>
              <select
                value={materialTheme}
                onChange={(e) => setMaterialTheme(e.target.value as MaterialThemeId)}
                className="h-9 w-full rounded-lg border border-white/15 bg-[#0b0d12] px-2.5 text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
              >
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3.5">
          <button
            type="button"
            onClick={() => onSelectProcedural(buildParams(), false)}
            className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-[#f2ece1] hover:border-[#d4a037]/60"
          >
            Select for Courtyard
          </button>
          {canLaunchSolo && (
            <button
              type="button"
              onClick={() => onSelectProcedural(buildParams(), true)}
              className="flex items-center gap-1.5 rounded-lg bg-[#d4a037] px-5 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Generate & Enter</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
