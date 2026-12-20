import { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Copy,
  Cpu,
  Download,
  Languages,
  Lock,
  MessageSquare,
  Move,
  RotateCcw,
  ShieldCheck,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { GraphicsQuality, LanternMode } from '../../shared/types.ts';
import { GRAPHICS_PRESETS } from '../game/GameConfig.ts';
import {
  AUDIO_DEFAULT_VALUES,
  DEFAULT_SETTINGS,
  LANTERN_COLOR_PRESETS,
  QUICK_CHAT_PHRASE_OPTIONS,
  SOUND_PRESETS,
  cloneDefaultHudLayout,
  cloneDefaultQuickChatMacros,
  detectRecommendedDeviceSettings,
  formatMacroKeyLabel,
  isReservedGameKeyCode,
  isSupportedMacroKeyCode,
  type AudioPresetDefinition,
  type PlayerSettings,
  type ResolutionScale,
  type ShadowDistanceMode,
  type SprintMode,
  type TargetFps,
  type TorchFlickerMode,
  type TouchControlsMode,
} from '../storage/SettingsStorage.ts';
import { buildPerformanceReport } from '../utils/deviceProfile.ts';
import { copyText } from '../utils/clipboard.ts';
import {
  COPYRIGHT_YEAR,
  DEVELOPER_NAME,
  GAME_NAME,
  GAME_VERSION,
  INITIAL_RELEASE_DATE,
  LEGAL_DOCS,
  RELEASE_DATE,
  type LegalDocId,
} from '../legal/legalContent.ts';
import { LegalCenter, openContactPage } from './LegalCenter.tsx';
import { enterLandscapeFullscreen, exitLandscapeFullscreen, isFullscreenActive } from '../utils/orientationLock.ts';
import { isNativeApp } from '../utils/platform.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import {
  MAX_BACKUP_CHARS,
  createBackup,
  encodeBackupCode,
  importBackup,
  serializeBackup,
} from '../storage/BackupStorage.ts';
import type { LocalProfile } from '../storage/ProfileStorage.ts';
import { blockedEntryKey, type BlockedPlayerEntry } from '../storage/BlockStorage.ts';
import type { CampaignProgress } from '../storage/CampaignStorage.ts';
import type { WeeklyChallengeRecord } from '../storage/ChallengeStorage.ts';
import type { StarMap } from '../storage/StarStorage.ts';
import {
  getLanternColorRequirement,
  isLanternColorUnlocked,
  type UnlockBadge,
} from '../storage/UnlockStorage.ts';
import { HapticsController, isVibrationSupported } from '../utils/haptics.ts';
import { isWakeLockSupported } from '../utils/wakeLock.ts';
import { SUPPORTED_LANGUAGES, t, type Language } from '../i18n/index.ts';

interface SettingsScreenProps {
  settings: PlayerSettings;
  /** Whether a run is actively in progress (used for wake lock status). */
  isPlaying?: boolean;
  onUpdate: (next: PlayerSettings) => void;
  onTestMasterVolume?: () => void;
  onOpenHudEditor?: () => void;
  onReplayTutorial?: () => void;
  onClose: () => void;
  backupProfile?: LocalProfile;
  backupCampaign?: CampaignProgress;
  backupStars?: StarMap;
  unlockBadges?: readonly UnlockBadge[];
  onRestoreBackup?: (restored: {
    profile: LocalProfile;
    campaign: CampaignProgress;
    settings: PlayerSettings;
    stars: StarMap;
    hadStars: boolean;
    weeklyChallenge?: WeeklyChallengeRecord;
  }) => void;
  /** Players blocked on this device; their chat, callouts and voice are hidden. */
  blockedPlayers?: BlockedPlayerEntry[];
  onUnblockPlayer?: (key: string) => void;
  onClearBlockedPlayers?: () => void;
}

const METER_BAR_COUNT = 12;
const METER_HEIGHT_PATTERN = [0.42, 0.58, 0.72, 0.88, 1.0, 0.86, 0.94, 0.78, 0.64, 0.82, 0.56, 0.44];

export function SettingsScreen({
  settings,
  isPlaying = false,
  onUpdate,
  onTestMasterVolume,
  onOpenHudEditor,
  onReplayTutorial,
  onClose,
  backupProfile,
  backupCampaign,
  backupStars,
  unlockBadges,
  onRestoreBackup,
  blockedPlayers = [],
  onUnblockPlayer,
  onClearBlockedPlayers,
}: SettingsScreenProps) {
  const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null);
  const [reportCopied, setReportCopied] = useState<'idle' | 'copied' | 'failed'>('idle');
  const reportCopiedTimerRef = useRef<number | null>(null);
  const [backupStatus, setBackupStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(
    null,
  );
  const [restoreText, setRestoreText] = useState('');
  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const backupStatusTimerRef = useRef<number | null>(null);
  const [pulseCount, setPulseCount] = useState(0);
  const [isPulsing, setIsPulsing] = useState(false);
  const [listeningMacroId, setListeningMacroId] = useState<string | null>(null);
  const [macroKeyWarning, setMacroKeyWarning] = useState<string | null>(null);
  const [hapticStatus, setHapticStatus] = useState<string | null>(null);
  const hapticsSupported = isVibrationSupported();
  const wakeLockSupported = isWakeLockSupported();
  const pulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (reportCopiedTimerRef.current !== null) window.clearTimeout(reportCopiedTimerRef.current);
      if (backupStatusTimerRef.current !== null) window.clearTimeout(backupStatusTimerRef.current);
    };
  }, []);

  const showBackupStatus = (tone: 'ok' | 'error', text: string) => {
    setBackupStatus({ tone, text });
    if (backupStatusTimerRef.current !== null) window.clearTimeout(backupStatusTimerRef.current);
    backupStatusTimerRef.current = window.setTimeout(() => {
      setBackupStatus(null);
      backupStatusTimerRef.current = null;
    }, tone === 'error' ? 6000 : 3000);
  };

  const buildLocalBackup = () => {
    if (!backupProfile || !backupCampaign) {
      throw new Error('Your progress is not available to back up yet.');
    }
    return createBackup(backupProfile, backupCampaign, settings, backupStars);
  };

  const handleDownloadBackup = () => {
    try {
      const backup = buildLocalBackup();
      const blob = new Blob([serializeBackup(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `lantern-maze-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      // Safari can abort a download when the object URL is revoked in the same
      // tick as the click, so release it on the next task.
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      showBackupStatus('ok', 'Backup file downloaded.');
    } catch (err) {
      showBackupStatus('error', err instanceof Error ? err.message : 'Could not create the backup.');
    }
  };

  const handleCopyBackupCode = async () => {
    let code: string;
    try {
      code = encodeBackupCode(buildLocalBackup());
    } catch (err) {
      showBackupStatus(
        'error',
        err instanceof Error ? err.message : 'Could not copy the backup code.',
      );
      return;
    }

    if (await copyText(code)) {
      showBackupStatus('ok', 'Backup code copied.');
    } else {
      showBackupStatus('error', 'Clipboard blocked — select the code and copy it manually.');
    }
  };

  const handleBackupFile = async (file?: File) => {
    if (!file) return;
    if (file.size > MAX_BACKUP_CHARS) {
      showBackupStatus('error', 'That file is too large to be a Lantern Maze backup.');
      return;
    }
    try {
      setRestoreText(await file.text());
      showBackupStatus('ok', 'File loaded. Press Restore to apply it.');
    } catch {
      showBackupStatus('error', 'Could not read that file.');
    }
  };

  const handleRestoreBackup = () => {
    try {
      const restored = importBackup(restoreText);
      onRestoreBackup?.(restored);
      setRestoreText('');
      showBackupStatus('ok', 'Progress restored from the backup.');
    } catch (err) {
      showBackupStatus(
        'error',
        err instanceof Error ? err.message : 'Could not restore that backup.',
      );
    }
  };

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!listeningMacroId) return;
    const onCaptureKey = (e: KeyboardEvent) => {
      if (
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
        e.code === 'AltLeft' ||
        e.code === 'AltRight' ||
        e.code === 'MetaLeft' ||
        e.code === 'MetaRight'
      ) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape') {
        setListeningMacroId(null);
        setMacroKeyWarning(null);
        return;
      }

      if (e.code === 'Backspace' || e.code === 'Delete') {
        const nextMacros = settings.quickChatMacros.map((m) =>
          m.id === listeningMacroId ? { ...m, keyCode: '' } : m,
        );
        onUpdate({ ...settings, quickChatMacros: nextMacros });
        setListeningMacroId(null);
        setMacroKeyWarning(null);
        return;
      }

      if (isReservedGameKeyCode(e.code)) {
        setMacroKeyWarning(
          `Key "${formatMacroKeyLabel(e.code)}" is reserved for movement or core maze actions.`,
        );
        return;
      }

      if (!isSupportedMacroKeyCode(e.code)) {
        setMacroKeyWarning('Use 0–9, an unused letter, bracket, or F1–F12.');
        return;
      }

      const nextMacros = settings.quickChatMacros.map((m) => {
        if (m.id === listeningMacroId) {
          return { ...m, keyCode: e.code };
        }
        return m.keyCode === e.code ? { ...m, keyCode: '' } : m;
      });
      onUpdate({ ...settings, quickChatMacros: nextMacros });
      setListeningMacroId(null);
      setMacroKeyWarning(null);
    };

    window.addEventListener('keydown', onCaptureKey, true);
    return () => window.removeEventListener('keydown', onCaptureKey, true);
  }, [listeningMacroId, onUpdate, settings]);

  const triggerMasterPulse = (playTone = false) => {
    setIsPulsing(true);
    setPulseCount((c) => c + 1);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setIsPulsing(false);
      pulseTimerRef.current = null;
    }, 320);
    if (playTone) {
      onTestMasterVolume?.();
    }
  };

  const updateField = <K extends keyof PlayerSettings>(key: K, value: PlayerSettings[K]) => {
    onUpdate({ ...settings, [key]: value });
  };

  const handleMasterVolumeChange = (v: number) => {
    updateField('masterVolume', v);
    triggerMasterPulse(true);
  };

  const handleApplySoundPreset = (preset: AudioPresetDefinition) => {
    onUpdate({
      ...settings,
      muted: false,
      masterVolume: preset.masterVolume,
      musicVolume: preset.musicVolume,
      sfxVolume: preset.sfxVolume,
      ambientVolume: preset.ambientVolume,
      torchCrackleVolume: preset.torchCrackleVolume,
    });
    triggerMasterPulse(true);
  };

  const handleResetAudioDefaults = () => {
    onUpdate({
      ...settings,
      ...AUDIO_DEFAULT_VALUES,
    });
    triggerMasterPulse(true);
  };

  const isPresetActive = (preset: AudioPresetDefinition) =>
    !settings.muted &&
    Math.abs(settings.masterVolume - preset.masterVolume) < 0.015 &&
    Math.abs(settings.musicVolume - preset.musicVolume) < 0.015 &&
    Math.abs(settings.sfxVolume - preset.sfxVolume) < 0.015 &&
    Math.abs(settings.ambientVolume - preset.ambientVolume) < 0.015 &&
    Math.abs(settings.torchCrackleVolume - preset.torchCrackleVolume) < 0.015;

  const isAudioAtDefaults =
    settings.muted === AUDIO_DEFAULT_VALUES.muted &&
    Math.abs(settings.masterVolume - AUDIO_DEFAULT_VALUES.masterVolume) < 0.015 &&
    Math.abs(settings.musicVolume - AUDIO_DEFAULT_VALUES.musicVolume) < 0.015 &&
    Math.abs(settings.sfxVolume - AUDIO_DEFAULT_VALUES.sfxVolume) < 0.015 &&
    Math.abs(settings.ambientVolume - AUDIO_DEFAULT_VALUES.ambientVolume) < 0.015 &&
    Math.abs(settings.torchCrackleVolume - AUDIO_DEFAULT_VALUES.torchCrackleVolume) < 0.015;

  const effectiveLevel = settings.muted ? 0 : settings.masterVolume;
  const activeBars = Math.round(effectiveLevel * METER_BAR_COUNT);

  return (
    <div className="safe-area-hud absolute inset-0 z-40 flex items-center justify-center bg-[#090b10]/90 p-2 sm:p-4">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-xl border border-[#d4a037]/30 bg-[#14171f] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3 sm:px-6 sm:py-4">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#f2ece1]">{t('settings.title')}</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setListeningMacroId(null);
                setMacroKeyWarning(null);
                onUpdate({
                  ...DEFAULT_SETTINGS,
                  // Safety/identity choices are not preferences: a reset must never
                  // silently lift Under-13 restrictions or rename the player.
                  ageGroup: settings.ageGroup,
                  displayName: settings.displayName,
                  hudLayout: cloneDefaultHudLayout(),
                  quickChatMacros: cloneDefaultQuickChatMacros(),
                });
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0e1015] px-2.5 py-1.5 sm:px-3 text-xs font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f2ece1]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Layout & Device Mode (top of the settings page) */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
              Layout &amp; Device Mode
            </h3>
            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">Device Mode</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'mobile', label: 'Mobile Mode', sub: 'On-screen controllers shown' },
                    { id: 'pc', label: 'PC / Laptop Mode', sub: 'Keyboard & mouse only' },
                  ] as { id: TouchControlsMode; label: string; sub: string }[]
                ).map((item) => {
                  const active = settings.touchControls === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateField('touchControls', item.id)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{item.label}</span>
                      <span className="block text-[10px] text-[#9ca3af]">{item.sub}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#9ca3af]">
                Mobile Mode is the default and shows all touch controllers on every device. Choose
                PC / Laptop Mode to hide them and play with keyboard and mouse.
              </p>
            </div>
            {onOpenHudEditor && (
              <div className="rounded-xl border border-white/10 bg-[#0e1015] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#f2ece1]">
                      On-Screen Controller Placement
                    </div>
                    <div className="text-[11px] text-[#9ca3af]">
                      {settings.hudLayout.customized
                        ? 'Custom layout active across lobby and maze.'
                        : 'Drag and resize joystick, sprint lock, actions, and comms.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {settings.hudLayout.customized && (
                      <button
                        type="button"
                        onClick={() => updateField('hudLayout', cloneDefaultHudLayout())}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#151821] px-2.5 py-1.5 text-xs font-medium text-[#c6c1b8] hover:text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenHudEditor}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4a037]/20 border border-[#d4a037]/50 px-3 py-1.5 text-xs font-semibold text-[#f4c55b] hover:bg-[#d4a037]/30"
                    >
                      <Move className="h-3.5 w-3.5" />
                      <span>Edit Layout</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Graphics & Device Performance */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                Graphics &amp; Device Performance
              </h3>
              <button
                type="button"
                onClick={() =>
                  onUpdate({
                    ...settings,
                    ...detectRecommendedDeviceSettings(),
                  })
                }
                className="flex items-center gap-1.5 rounded-md border border-[#d4a037]/45 bg-[#1a160d] px-2.5 py-1 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20 whitespace-nowrap shrink-0"
              >
                <Cpu className="h-3.5 w-3.5" />
                <span>Auto-Tune for Device</span>
              </button>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 text-[11px] text-[#9ca3af]">
              <p>
                Detected: <span className="text-[#c6c1b8]">{detectRecommendedDeviceSettings().reason}</span>
              </p>
              <button
                type="button"
                onClick={async () => {
                  const text = buildPerformanceReport({
                    'Graphics tier': settings.graphicsQuality,
                    'Resolution scale': settings.resolutionScale,
                    'Target FPS': settings.targetFps === 0 ? 'native' : settings.targetFps,
                    'Adaptive scaling': settings.autoTuneEnabled,
                    'Shadow range': settings.shadowDistance,
                    'Detected advice': detectRecommendedDeviceSettings().reason,
                  });
                  setReportCopied((await copyText(text)) ? 'copied' : 'failed');
                  if (reportCopiedTimerRef.current !== null) {
                    window.clearTimeout(reportCopiedTimerRef.current);
                  }
                  reportCopiedTimerRef.current = window.setTimeout(() => {
                    setReportCopied('idle');
                    reportCopiedTimerRef.current = null;
                  }, 2500);
                }}
                className="mt-1.5 rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50"
              >
                {reportCopied === 'copied'
                  ? 'Report copied!'
                  : reportCopied === 'failed'
                    ? 'Copy blocked by browser'
                    : 'Copy performance report'}
              </button>
            </div>

            <div>
              <div className="grid grid-cols-3 gap-2">
                {(['low', 'medium', 'high'] as GraphicsQuality[]).map((tier) => {
                  const active = settings.graphicsQuality === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => updateField('graphicsQuality', tier)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium capitalize transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      {tier}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-xs text-[#9ca3af]">
                {GRAPHICS_PRESETS[settings.graphicsQuality].label}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs text-[#c6c1b8]">Render Resolution Scale</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {([0.65, 0.8, 1.0, 1.25] as ResolutionScale[]).map((scale) => {
                    const active = settings.resolutionScale === scale;
                    return (
                      <button
                        key={scale}
                        type="button"
                        onClick={() => updateField('resolutionScale', scale)}
                        className={`rounded-lg border py-1.5 font-mono-tabular text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                            : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                        }`}
                      >
                        {scale}×
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs text-[#c6c1b8]">Target Frame Rate</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 30, label: '30 FPS' },
                      { id: 60, label: '60 FPS' },
                      { id: 0, label: 'Native' },
                    ] as { id: TargetFps; label: string }[]
                  ).map((item) => {
                    const active = settings.targetFps === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updateField('targetFps', item.id)}
                        className={`rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                            : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <ToggleRow
              label="Adaptive Performance Scaling"
              checked={settings.autoTuneEnabled}
              onChange={(v) => updateField('autoTuneEnabled', v)}
            />

            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">Dynamic Lantern Shadow Range</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'off', label: 'Off (Fastest)' },
                    { id: 'near', label: 'Local 5×5' },
                    { id: 'wide', label: 'Wide 7×7' },
                  ] as { id: ShadowDistanceMode; label: string }[]
                ).map((item) => {
                  const active = settings.shadowDistance === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateField('shadowDistance', item.id)}
                      className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <SliderRow
              label="Field of View (FOV)"
              value={settings.fov}
              min={60}
              max={90}
              step={2}
              display={`${settings.fov}°`}
              onChange={(v) => updateField('fov', v)}
            />

            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">
                {settings.touchControls === 'mobile' ? 'Lantern Beam When ON (HUD button toggles ON and OFF)' : 'Lantern Beam When ON (G / HUD button toggles ON and OFF)'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'wide', label: 'Wide Flood (16m)' },
                    { id: 'spot', label: 'Focused Spot (30m)' },
                  ] as { id: LanternMode; label: string }[]
                ).map((item) => {
                  const active = settings.defaultLanternMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateField('defaultLanternMode', item.id)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-[#9ca3af]">
                {settings.touchControls === 'mobile' ? 'Every run starts with the lantern off. Tap the HUD light button to switch it on with the beam chosen here.' : 'Every run starts with the lantern off. Press G (or the HUD light button) to switch it on with the beam chosen here.'}
              </p>
            </div>

            <SliderRow
              label="Lantern Brightness"
              value={settings.torchBrightness}
              min={0.5}
              max={1.6}
              step={0.1}
              display={`${Math.round(settings.torchBrightness * 100)}%`}
              onChange={(v) => updateField('torchBrightness', v)}
            />

            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">Player Lantern Flicker</div>
              <div className="grid grid-cols-3 gap-2">
                {(['off', 'subtle', 'natural'] as TorchFlickerMode[]).map((mode) => {
                  const active = settings.torchFlicker === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => updateField('torchFlicker', mode)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium capitalize transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Audio Controls */}
          <section className="space-y-3.5 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                Audio
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetAudioDefaults}
                  disabled={isAudioAtDefaults}
                  className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0e1015] px-2.5 py-1 text-xs font-medium text-[#c6c1b8] transition-colors hover:border-[#d4a037]/55 hover:text-[#f4c55b] disabled:opacity-45"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset to Defaults</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateField('muted', !settings.muted);
                    triggerMasterPulse(false);
                  }}
                  className={`rounded-md border px-3 py-1 text-xs font-medium ${
                    settings.muted
                      ? 'border-[#e86a28]/50 bg-[#e86a28]/15 text-[#f7b08a]'
                      : 'border-white/15 bg-[#0e1015] text-[#f2ece1]'
                  }`}
                >
                  {settings.muted ? 'Muted' : 'Sound Enabled'}
                </button>
              </div>
            </div>

            {/* Sound Presets */}
            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">Sound Presets</div>
              <div className="grid grid-cols-3 gap-2">
                {SOUND_PRESETS.map((preset) => {
                  const active = isPresetActive(preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplySoundPreset(preset)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/18 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold">{preset.label}</div>
                      <div className="mt-0.5 text-[10px] opacity-80">{preset.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Master Volume with Real-Time Pulsing Icon & Level Feedback Bar */}
            <div className="rounded-lg border border-white/10 bg-[#0e1015]/85 p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-md border transition-transform duration-150 ${
                      settings.muted || settings.masterVolume <= 0.001
                        ? 'border-white/10 bg-[#14171f] text-[#6b7280]'
                        : isPulsing
                          ? 'scale-115 border-[#f4c55b] bg-[#d4a037]/25 text-[#f4c55b] shadow-[0_0_12px_rgba(244,197,91,0.45)]'
                          : 'scale-100 border-[#d4a037]/35 bg-[#18150f] text-[#d4a037]'
                    }`}
                    aria-hidden="true"
                  >
                    {settings.muted || settings.masterVolume <= 0.001 ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <span className="text-xs font-medium text-[#f2ece1]">Master Volume</span>
                </div>

                <div className="flex items-center gap-2.5">
                  {/* Live Pulsing Equalizer Feedback Bar */}
                  <div
                    className="flex h-5 items-end gap-0.5 px-1"
                    role="meter"
                    aria-label="Master volume output preview"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(effectiveLevel * 100)}
                  >
                    {METER_HEIGHT_PATTERN.map((hRatio, idx) => {
                      const lit = idx < activeBars;
                      const waveShift = isPulsing ? ((idx + pulseCount) % 2 === 0 ? 1 : 0.72) : 0.85;
                      const barPct = lit ? Math.max(24, Math.round(hRatio * waveShift * 100)) : 20;
                      const isPeak = idx >= METER_BAR_COUNT - 2;
                      return (
                        <span
                          key={idx}
                          className={`w-1 rounded-full transition-all duration-150 ${
                            !lit
                              ? 'bg-white/12'
                              : isPeak
                                ? isPulsing
                                  ? 'bg-[#f59e0b]'
                                  : 'bg-[#e86a28]'
                                : isPulsing
                                  ? 'bg-[#f4c55b]'
                                  : 'bg-[#d4a037]'
                          }`}
                          style={{ height: `${barPct}%` }}
                        />
                      );
                    })}
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-[#f4c55b]">
                    {settings.muted
                      ? `${Math.round(settings.masterVolume * 100)}% (Muted)`
                      : `${Math.round(settings.masterVolume * 100)}%`}
                  </span>
                </div>
              </div>

              <input
                type="range"
                aria-label="Master Volume"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => handleMasterVolumeChange(parseFloat(e.target.value))}
                className="w-full accent-[#d4a037]"
              />
            </div>

            <SliderRow
              label="Music Volume"
              value={settings.musicVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.musicVolume * 100)}%`}
              onChange={(v) => updateField('musicVolume', v)}
            />
            <SliderRow
              label="Sound Effects Volume"
              value={settings.sfxVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.sfxVolume * 100)}%`}
              onChange={(v) => updateField('sfxVolume', v)}
            />
            <SliderRow
              label="Voice Chat Volume"
              value={settings.voiceVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.voiceVolume * 100)}%`}
              onChange={(v) => updateField('voiceVolume', v)}
            />
            <SliderRow
              label="Weather & Wind Ambience"
              value={settings.ambientVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.ambientVolume * 100)}%`}
              onChange={(v) => updateField('ambientVolume', v)}
            />
            <SliderRow
              label="Lantern Flame Warmth"
              value={settings.torchCrackleVolume}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(settings.torchCrackleVolume * 100)}%`}
              onChange={(v) => updateField('torchCrackleVolume', v)}
            />
            <ToggleRow
              label="Menu & Button Click Sounds"
              checked={settings.uiSounds}
              onChange={(v) => updateField('uiSounds', v)}
            />
            <ToggleRow
              label="3D Proximity Voice Attenuation"
              checked={settings.proximityVoice}
              onChange={(v) => updateField('proximityVoice', v)}
            />
          </section>

          {/* Movement, Camera & Mobile Controls */}
          <section className="space-y-3 border-t border-white/10 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
              Movement, Look &amp; HUD
            </h3>

            <SliderRow
              label="Look Sensitivity (Mouse & Touch)"
              value={settings.mouseSensitivity}
              min={0.3}
              max={2.5}
              step={0.1}
              display={`${settings.mouseSensitivity.toFixed(1)}×`}
              onChange={(v) => updateField('mouseSensitivity', v)}
            />

            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">Sprint Activation (Keyboard)</div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'hold', label: 'Hold Shift' },
                    { id: 'toggle', label: 'Toggle Shift' },
                  ] as { id: SprintMode; label: string }[]
                ).map((item) => {
                  const active = settings.sprintMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateField('sprintMode', item.id)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ToggleRow
                label="Smooth Camera Look"
                checked={settings.lookSmoothing}
                onChange={(v) => updateField('lookSmoothing', v)}
              />
              <ToggleRow
                label="Invert Vertical Look"
                checked={settings.invertY}
                onChange={(v) => updateField('invertY', v)}
              />
              <ToggleRow
                label="Walking Head-Bob"
                checked={settings.headBob}
                onChange={(v) => updateField('headBob', v)}
              />
              <ToggleRow
                label="Brass Compass HUD"
                checked={settings.showCompass}
                onChange={(v) => updateField('showCompass', v)}
              />
              <ToggleRow
                label="Show FPS Counter"
                checked={settings.showFps}
                onChange={(v) => updateField('showFps', v)}
              />
              <ToggleRow
                label="Auto Fullscreen when starting a game"
                checked={settings.autoFullscreen}
                onChange={(v) => updateField('autoFullscreen', v)}
              />
              <ToggleRow
                label="Reduce Motion (fewer animations)"
                checked={settings.reducedMotion}
                onChange={(v) => updateField('reducedMotion', v)}
              />
              <ToggleRow
                label="Tutorial & Coach Hints"
                checked={settings.tutorialEnabled}
                onChange={(v) => updateField('tutorialEnabled', v)}
              />
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 sm:col-span-2">
                <span className="text-[11px] leading-snug text-[#c6c1b8]">
                  Guided spotlight tour (map, lantern, movement, look, fullscreen, tools). Turn off to hide every tutorial step and coach hint.
                </span>
                {onReplayTutorial && (
                  <button
                    type="button"
                    onClick={onReplayTutorial}
                    className="shrink-0 rounded-md border border-[#d4a037]/45 bg-[#1a160d] px-2.5 py-1 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20"
                  >
                    Replay tutorial
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 sm:col-span-2">
                <span className="text-xs text-[#c6c1b8]">{settings.touchControls === 'mobile' ? 'Use the Fullscreen button to toggle fullscreen.' : 'F Fullscreen ON/OFF · P Mouse Look · Esc Exit Fullscreen · Double-click viewport also toggles Mouse Look'}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (isFullscreenActive()) void exitLandscapeFullscreen();
                    else void enterLandscapeFullscreen();
                  }}
                  className="shrink-0 rounded-md border border-[#d4a037]/45 bg-[#1a160d] px-2.5 py-1 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20"
                >
                  Toggle Fullscreen
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0e1015] p-3.5">
              {!isNativeApp() && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-[#f2ece1]">
                      Install as a Device App
                    </div>
                    <div className="text-[11px] text-[#9ca3af]">
                      Install the game on your device to play fullscreen, like a normal app.
                    </div>
                  </div>
                  <PWAInstallButton variant="settings" />
                </div>
              )}
            </div>
          </section>

          {/* Accessibility, Haptics, Wake Lock & Language */}
          <section className="space-y-4 border-t border-white/10 pt-5">
            <div className="flex items-center gap-1.5">
              <Languages className="h-3.5 w-3.5 text-[#d4a037]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                {t('settings.accessibility')}
              </h3>
            </div>

            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">{t('settings.language')}</div>
              <div className="grid grid-cols-2 gap-2">
                {SUPPORTED_LANGUAGES.map((lang) => {
                  const active = settings.language === lang.id;
                  return (
                    <button
                      key={lang.id}
                      type="button"
                      lang={lang.id}
                      aria-pressed={active}
                      onClick={() => updateField('language', lang.id as Language)}
                      className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#d4a037]/20 text-[#f4c55b]'
                          : 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-white/25'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{lang.nativeLabel}</span>
                      <span className="block text-[10px] text-[#9ca3af]">{lang.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#9ca3af]">
                {t('settings.languageNote')}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <ToggleRow
                  label={t('settings.haptics')}
                  checked={settings.vibration}
                  onChange={(v) => updateField('vibration', v)}
                />
                <p className="text-[10px] leading-relaxed text-[#9ca3af]">{t('settings.hapticsNote')}</p>
                <button
                  type="button"
                  disabled={!hapticsSupported}
                  onClick={() => {
                    const sent = new HapticsController().trigger('success', true);
                    setHapticStatus(sent ? null : t('settings.hapticsUnsupported'));
                  }}
                  className="rounded-md border border-[#d4a037]/45 bg-[#1a160d] px-2.5 py-1 text-[11px] font-semibold text-[#f4c55b] hover:bg-[#d4a037]/20 disabled:opacity-45"
                >
                  {t('settings.hapticsTest')}
                </button>
                {!hapticsSupported && (
                  <p className="text-[10px] text-[#9ca3af]">{t('settings.hapticsUnsupported')}</p>
                )}
                {hapticStatus && (
                  <p role="status" className="text-[10px] text-[#f7b08a]">{hapticStatus}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <ToggleRow
                  label={t('settings.wakeLock')}
                  checked={settings.keepScreenAwake}
                  onChange={(v) => updateField('keepScreenAwake', v)}
                />
                <p className="text-[10px] leading-relaxed text-[#9ca3af]">{t('settings.wakeLockNote')}</p>
                {wakeLockSupported ? (
                  settings.keepScreenAwake &&
                  isPlaying && (
                    <p className="text-[10px] text-[#4ad295]">{t('settings.wakeLockActive')}</p>
                  )
                ) : (
                  <p className="text-[10px] text-[#9ca3af]">{t('settings.wakeLockUnsupported')}</p>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs text-[#c6c1b8]">{t('settings.lanternTint')}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {LANTERN_COLOR_PRESETS.map((preset) => {
                  const unlocked = !unlockBadges || isLanternColorUnlocked(preset.id, unlockBadges);
                  const requirement = unlockBadges
                    ? getLanternColorRequirement(preset.id, unlockBadges)
                    : null;
                  const active = settings.lanternColor === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!unlocked}
                      aria-pressed={active}
                      title={
                        unlocked
                          ? `${preset.label} (${preset.tone})`
                          : t('settings.lanternLocked', { requirement: requirement ?? 'Earn the matching badge' })
                      }
                      onClick={() => updateField('lanternColor', preset.id)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        active
                          ? 'border-[#d4a037] bg-[#2f2214] text-[#f4c55b]'
                          : unlocked
                            ? 'border-white/10 bg-[#0e1015] text-[#c6c1b8] hover:border-[#d4a037]/50'
                            : 'cursor-not-allowed border-white/5 bg-[#0b0d11] text-[#786b58] opacity-55'
                      }`}
                    >
                      <span
                        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/30"
                        style={{ backgroundColor: preset.hex }}
                      >
                        {!unlocked && <Lock className="h-2.5 w-2.5 text-[#0e1014]" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[11px] font-semibold">{preset.label}</span>
                        <span className="block truncate text-[9px] text-[#9ca3af]">
                          {unlocked
                            ? preset.tone
                            : t('settings.lanternLocked', {
                                requirement: requirement ?? 'Earn the matching badge',
                              })}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Progress backup */}
          <section className="space-y-3 border-t border-white/10 pt-5">
            <div className="flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5 text-[#d4a037]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                Back up progress
              </h3>
            </div>
            <p className="text-xs text-[#9ca3af]">
              Save your campaign progress, star ratings, best times, profile, settings and earned
              badge-derived lantern tints, then restore them on any device.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1.5 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
              >
                <Download className="h-3 w-3" />
                <span>Download backup file</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyBackupCode()}
                className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1.5 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
              >
                <Copy className="h-3 w-3" />
                <span>Copy backup code</span>
              </button>
            </div>

            <div className="space-y-2 rounded-xl border border-white/10 bg-[#0e1015] p-3">
              <div className="text-xs font-medium text-[#f2ece1]">Restore from backup</div>
              <input
                ref={backupFileRef}
                type="file"
                accept="application/json,.json,.txt"
                className="hidden"
                onChange={(e) => {
                  void handleBackupFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => backupFileRef.current?.click()}
                className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1.5 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
              >
                <Upload className="h-3 w-3" />
                <span>Choose backup file</span>
              </button>
              <textarea
                value={restoreText}
                onChange={(e) => setRestoreText(e.target.value)}
                maxLength={MAX_BACKUP_CHARS}
                rows={3}
                placeholder="…or paste a backup code here"
                className="w-full resize-y rounded-lg border border-white/10 bg-[#0a0c10] px-2.5 py-2 font-mono text-[10px] text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
              />
              <button
                type="button"
                disabled={restoreText.trim().length === 0 || !onRestoreBackup}
                onClick={handleRestoreBackup}
                className="rounded-md bg-[#d4a037] px-3 py-1.5 text-[11px] font-bold text-[#0e1014] hover:bg-[#e2b046] disabled:opacity-45"
              >
                Restore
              </button>
            </div>

            {backupStatus && (
              <p
                role="status"
                className={`rounded-lg border px-3 py-2 text-[11px] ${
                  backupStatus.tone === 'ok'
                    ? 'border-[#4ad295]/40 bg-[#0d1c16] text-[#7ee7bf]'
                    : 'border-[#e86a28]/45 bg-[#1c110e] text-[#f7b08a]'
                }`}
              >
                {backupStatus.text}
              </p>
            )}
          </section>

          {/* Blocked players (stored on this device) */}
          <section className="space-y-3 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Ban className="h-3.5 w-3.5 text-[#d4a037]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                  Blocked players
                </h3>
              </div>
              {blockedPlayers.length > 0 && onClearBlockedPlayers && (
                <button
                  type="button"
                  onClick={onClearBlockedPlayers}
                  className="rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
                >
                  Unblock all
                </button>
              )}
            </div>
            <p className="text-xs text-[#9ca3af]">
              Blocked players&apos; text chat, quick callouts, emotes and voice are hidden on this
              device, including in future rooms. The list is saved only in this browser or app.
            </p>
            {blockedPlayers.length === 0 ? (
              <p className="rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2 text-[11px] text-[#9ca3af]">
                You have not blocked anyone. Use the block button next to a player in a squad room.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {blockedPlayers.map((entry) => {
                  const key = blockedEntryKey(entry);
                  return (
                    <li
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2"
                    >
                      <span className="min-w-0 flex-1 truncate text-xs text-[#f2ece1]">
                        {entry.displayName}
                      </span>
                      {onUnblockPlayer && (
                        <button
                          type="button"
                          onClick={() => onUnblockPlayer(key)}
                          aria-label={`Unblock ${entry.displayName}`}
                          className="rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
                        >
                          Unblock
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Legal, Safety & Contact */}
          <section className="space-y-3 border-t border-white/10 pt-5">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#d4a037]" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                Legal, Safety &amp; Contact
              </h3>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LEGAL_DOCS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => (d.id === 'contact' ? openContactPage() : setLegalDoc(d.id))}
                  className="rounded-md border border-white/15 bg-[#14171f] px-2.5 py-1.5 text-[11px] font-medium text-[#c6c1b8] hover:border-[#d4a037]/50 hover:text-[#f4c55b]"
                >
                  {d.id === 'contact' ? 'Contact the Developer' : d.title}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-[#6b7280]">
              {GAME_NAME} · Version {GAME_VERSION} · Released {RELEASE_DATE}
            </p>
            <p className="text-[11px] text-[#6b7280]">
              First released {INITIAL_RELEASE_DATE} · Developed by {DEVELOPER_NAME} · © {COPYRIGHT_YEAR}{' '}
              {DEVELOPER_NAME}. All rights reserved.
            </p>
          </section>

          {/* Quick-Chat Macros */}
          <section className="space-y-3 border-t border-white/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5 text-[#d4a037]" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a037]">
                  Quick-Chat Macros
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListeningMacroId(null);
                  setMacroKeyWarning(null);
                  updateField('quickChatMacros', cloneDefaultQuickChatMacros());
                }}
                className="flex items-center gap-1.5 rounded-md border border-white/15 bg-[#0e1015] px-2.5 py-1 text-xs font-medium text-[#c6c1b8] transition-colors hover:border-[#d4a037]/55 hover:text-[#f4c55b]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Macros</span>
              </button>
            </div>

            <p className="text-xs text-[#9ca3af]">
              Bind predefined team phrases to keyboard shortcuts for instant in-game team chat. Press a shortcut slot to rebind, or Backspace to clear.
            </p>

            {macroKeyWarning && (
              <p role="alert" className="rounded-lg border border-[#e86a28]/45 bg-[#1c110e] px-3 py-2 text-xs text-[#f7b08a]">
                {macroKeyWarning}
              </p>
            )}

            <div className="space-y-2">
              {settings.quickChatMacros.map((macro, idx) => {
                const isListening = listeningMacroId === macro.id;
                const phraseOptions = QUICK_CHAT_PHRASE_OPTIONS.includes(macro.phrase)
                  ? QUICK_CHAT_PHRASE_OPTIONS
                  : [macro.phrase, ...QUICK_CHAT_PHRASE_OPTIONS];
                return (
                  <div
                    key={macro.id}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-lg border border-white/10 bg-[#0e1015] px-3 py-2"
                  >
                    <span className="font-mono-tabular w-7 shrink-0 text-[11px] font-semibold text-[#d4a037]">
                      M{idx + 1}
                    </span>

                    <select
                      aria-label={`Macro ${idx + 1} team phrase`}
                      value={macro.phrase}
                      onChange={(e) => {
                        const nextMacros = settings.quickChatMacros.map((m) =>
                          m.id === macro.id ? { ...m, phrase: e.target.value } : m,
                        );
                        updateField('quickChatMacros', nextMacros);
                      }}
                      className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#14171f] px-2.5 py-1.5 text-xs text-[#f2ece1] focus:border-[#d4a037] focus:outline-none"
                    >
                      {phraseOptions.map((phrase) => (
                        <option key={phrase} value={phrase} className="bg-[#14171f]">
                          {phrase}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setMacroKeyWarning(null);
                          setListeningMacroId(isListening ? null : macro.id);
                        }}
                        aria-label={`Bind shortcut for macro ${idx + 1}`}
                        className={`min-w-[88px] rounded-md border px-2.5 py-1.5 font-mono-tabular text-xs font-semibold transition-colors whitespace-nowrap ${
                          isListening
                            ? 'border-[#f4c55b] bg-[#241c0d] text-[#f4c55b]'
                            : macro.keyCode
                              ? 'border-[#d4a037]/45 bg-[#161922] text-[#f2ece1] hover:border-[#d4a037]'
                              : 'border-white/15 bg-[#12141b] text-[#9ca3af] hover:border-white/30'
                        }`}
                      >
                        {isListening ? 'Press key...' : formatMacroKeyLabel(macro.keyCode)}
                      </button>

                      {macro.keyCode && !isListening && (
                        <button
                          type="button"
                          onClick={() => {
                            setMacroKeyWarning(null);
                            const nextMacros = settings.quickChatMacros.map((m) =>
                              m.id === macro.id ? { ...m, keyCode: '' } : m,
                            );
                            updateField('quickChatMacros', nextMacros);
                          }}
                          aria-label={`Clear shortcut for macro ${idx + 1}`}
                          title="Clear shortcut"
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 bg-[#14171f] text-[#9ca3af] hover:border-[#e86a28]/50 hover:text-[#f7b08a]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <div className="flex shrink-0 justify-end border-t border-white/10 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#d4a037] px-5 py-2.5 text-sm font-semibold text-[#0e1014] hover:bg-[#e2b046]"
          >
            Done
          </button>
        </div>
      </div>
      {legalDoc && <LegalCenter initialDoc={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
}

function SliderRow({ label, value, min, max, step, display, onChange }: SliderRowProps) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-[#c6c1b8]">
        <span>{label}</span>
        <span className="font-mono-tabular text-[#f2ece1]">{display}</span>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#d4a037]"
      />
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}

function ToggleRow({ label, checked, onChange }: ToggleRowProps) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#0e1015] px-3.5 py-2.5 text-xs sm:text-sm text-[#f2ece1] hover:border-white/20">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[#d4a037]"
      />
    </label>
  );
}
