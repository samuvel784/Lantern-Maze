import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Eye,
  Flame,
  Flashlight,
  Footprints,
  Ghost,
  KeyRound,
  Keyboard,
  Layers,
  LayoutGrid,
  MapPin,
  Mic,
  MicOff,
  Palette,
  Radio,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { LanternMode, MazeRuleConfig } from '../../shared/types.ts';
import {
  DEFAULT_QUICK_CHAT_MACROS,
  FOOTSTEP_SOUND_OPTIONS,
  LANTERN_COLOR_PRESETS,
  formatMacroKeyLabel,
  getFootstepSoundOption,
  getLanternColorPreset,
  type FootstepSoundStyle,
  type LanternColorId,
  type QuickChatMacro,
} from '../storage/SettingsStorage.ts';
import {
  QUICK_REF_CONTROL_GROUPS,
  matchesQuickRefQuery,
  popPageHistory,
  pushPageHistory,
  splitTextBySearchTokens,
  type QuickRefControlItem,
} from './handbookQuickRef.ts';

interface SurvivalHandbookModalProps {
  torchEnabled: boolean;
  lanternMode: LanternMode;
  lanternColor?: LanternColorId;
  ambientVolume?: number;
  footstepSound?: FootstepSoundStyle;
  showCompass?: boolean;
  rules: MazeRuleConfig;
  micActive: boolean;
  speakerEnabled: boolean;
  quickChatMacros?: readonly QuickChatMacro[];
  onToggleTorch: () => void;
  onToggleLanternMode?: () => void;
  onSelectLanternColor?: (color: LanternColorId) => void;
  onChangeAmbientVolume?: (volume: number) => void;
  onSelectFootstepSound?: (style: FootstepSoundStyle) => void;
  onToggleShowCompass?: () => void;
  onChangeRules?: (rules: MazeRuleConfig) => void;
  onToggleMic?: () => void;
  onToggleSpeaker?: () => void;
  onResetLanternSettings?: () => void;
  onResetAudioSettings?: () => void;
  onPlayPageTurn?: () => void;
  onClose: () => void;
}

const TOTAL_PAGES = 7;

const CHAPTER_TABS = [
  { page: 0, label: 'Field Bag', short: 'Bag', icon: Flashlight },
  { page: 1, label: 'Controls', short: 'Keys', icon: KeyRound },
  { page: 2, label: 'Core Modes', short: 'Modes', icon: Trophy },
  { page: 3, label: 'Challenges', short: 'Trials', icon: Sparkles },
  { page: 4, label: 'Secrets', short: 'Lore', icon: Compass },
  { page: 5, label: 'Feature Toggles', short: 'Settings', icon: Sliders },
  { page: 6, label: 'Quick-Ref', short: 'Quick-Ref', icon: Keyboard },
];

interface HandbookBookmark {
  id: string;
  label: string;
  page: number;
  sectionId?: string;
  icon: typeof Flashlight;
}

const HANDBOOK_BOOKMARKS: readonly HandbookBookmark[] = [
  {
    id: 'lantern-controls',
    label: 'Lantern Controls',
    page: 5,
    sectionId: 'handbook-section-lantern',
    icon: Flashlight,
  },
  {
    id: 'audio-settings',
    label: 'Audio Settings',
    page: 5,
    sectionId: 'handbook-section-audio',
    icon: Volume2,
  },
  {
    id: 'hud-compass',
    label: 'HUD & Compass',
    page: 5,
    sectionId: 'handbook-section-hud',
    icon: Compass,
  },
  {
    id: 'key-shortcuts',
    label: 'Key Shortcuts',
    page: 1,
    sectionId: 'handbook-section-controls',
    icon: KeyRound,
  },
];

export function SurvivalHandbookModal({
  torchEnabled,
  lanternMode,
  lanternColor = 'warm',
  ambientVolume = 0.55,
  footstepSound = 'soft_leather',
  showCompass = true,
  rules,
  micActive,
  speakerEnabled,
  quickChatMacros = DEFAULT_QUICK_CHAT_MACROS,
  onToggleTorch,
  onToggleLanternMode,
  onSelectLanternColor,
  onChangeAmbientVolume,
  onSelectFootstepSound,
  onToggleShowCompass,
  onChangeRules,
  onToggleMic,
  onToggleSpeaker,
  onResetLanternSettings,
  onResetAudioSettings,
  onPlayPageTurn,
  onClose,
}: SurvivalHandbookModalProps) {
  const activeColorPreset = getLanternColorPreset(lanternColor);
  const activeFootstepOption = getFootstepSoundOption(footstepSound);
  const resolvedMacros = quickChatMacros.length > 0 ? quickChatMacros : DEFAULT_QUICK_CHAT_MACROS;
  const [currentPage, setCurrentPage] = useState(0);
  const [showThumbnails, setShowThumbnails] = useState(true);
  const [pageHistory, setPageHistory] = useState<number[]>([]);
  const [quickRefQuery, setQuickRefQuery] = useState('');
  const [activeBookmarkId, setActiveBookmarkId] = useState<string | null>(null);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);
  const [justResetSection, setJustResetSection] = useState<'lantern' | 'audio' | null>(null);
  const [scrollRequestTick, setScrollRequestTick] = useState(0);
  const [turningDirection, setTurningDirection] = useState<'next' | 'prev' | null>(null);
  const [turnAnimTick, setTurnAnimTick] = useState(0);
  const touchStartXRef = useRef<number | null>(null);
  const scrollSurfaceRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollSectionRef = useRef<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const resetFeedbackTimerRef = useRef<number | null>(null);
  const turnTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (resetFeedbackTimerRef.current !== null) {
        window.clearTimeout(resetFeedbackTimerRef.current);
      }
      if (turnTimerRef.current !== null) {
        window.clearTimeout(turnTimerRef.current);
      }
    };
  }, []);

  const triggerSectionResetFeedback = (section: 'lantern' | 'audio') => {
    setJustResetSection(section);
    if (resetFeedbackTimerRef.current !== null) {
      window.clearTimeout(resetFeedbackTimerRef.current);
    }
    resetFeedbackTimerRef.current = window.setTimeout(() => {
      setJustResetSection(null);
      resetFeedbackTimerRef.current = null;
    }, 1500);
  };

  useEffect(() => {
    const sectionId = pendingScrollSectionRef.current;
    if (!sectionId) return;
    pendingScrollSectionRef.current = null;

    const raf = window.requestAnimationFrame(() => {
      const targetEl = scrollSurfaceRef.current?.querySelector<HTMLElement>(`#${sectionId}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        scrollSurfaceRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [currentPage, scrollRequestTick]);

  const goToPage = (target: number, preserveBookmark = false, recordHistory = true) => {
    if (target < 0 || target >= TOTAL_PAGES) return;
    if (!preserveBookmark) {
      setActiveBookmarkId(null);
      setHighlightedSectionId(null);
    }
    if (target === currentPage) {
      if (!preserveBookmark) {
        scrollSurfaceRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    if (recordHistory) {
      setPageHistory((prev) => pushPageHistory(prev, currentPage, target));
    }
    setTurningDirection(target > currentPage ? 'next' : 'prev');
    setTurnAnimTick((n) => n + 1);
    onPlayPageTurn?.();
    setCurrentPage(target);
    if (!preserveBookmark) {
      scrollSurfaceRef.current?.scrollTo({ top: 0 });
    }
    if (turnTimerRef.current !== null) {
      window.clearTimeout(turnTimerRef.current);
    }
    turnTimerRef.current = window.setTimeout(() => {
      setTurningDirection(null);
      turnTimerRef.current = null;
    }, 390);
  };

  const goBack = () => {
    const { targetPage, nextHistory } = popPageHistory(pageHistory);
    if (targetPage === null) return;
    setPageHistory(nextHistory);
    goToPage(targetPage, false, false);
  };

  const jumpToBreadcrumb = (historyIndex: number) => {
    const targetPage = pageHistory[historyIndex];
    if (targetPage === undefined) return;
    setPageHistory((prev) => prev.slice(0, historyIndex));
    goToPage(targetPage, false, false);
  };

  const jumpToBookmark = (bookmark: HandbookBookmark) => {
    setActiveBookmarkId(bookmark.id);
    if (bookmark.sectionId) {
      pendingScrollSectionRef.current = bookmark.sectionId;
      setHighlightedSectionId(bookmark.sectionId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedSectionId(null);
        highlightTimerRef.current = null;
      }, 1500);
    } else {
      pendingScrollSectionRef.current = null;
    }

    if (bookmark.page !== currentPage) {
      goToPage(bookmark.page, true);
    } else {
      onPlayPageTurn?.();
    }
    setScrollRequestTick((n) => n + 1);
  };

  const handlePointerDown = (e: ReactPointerEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, select, textarea, button')) {
      touchStartXRef.current = null;
      return;
    }
    touchStartXRef.current = e.clientX;
  };

  const handlePointerCancel = () => {
    touchStartXRef.current = null;
  };

  const handlePointerUp = (e: ReactPointerEvent) => {
    if (touchStartXRef.current === null) return;
    const diff = e.clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (diff < -45 && currentPage < TOTAL_PAGES - 1) {
      goToPage(currentPage + 1);
    } else if (diff > 45 && currentPage > 0) {
      goToPage(currentPage - 1);
    }
  };

  const previousPage = pageHistory.length > 0 ? pageHistory[pageHistory.length - 1] : null;
  const previousChapter = previousPage !== null ? CHAPTER_TABS[previousPage] : null;
  const currentChapter = CHAPTER_TABS[currentPage] ?? CHAPTER_TABS[0];
  const activeBookmarkObj = activeBookmarkId
    ? HANDBOOK_BOOKMARKS.find((b) => b.id === activeBookmarkId && b.page === currentPage) ?? null
    : null;
  const visibleHistoryTrail = pageHistory
    .map((page, index) => ({ page, index, label: CHAPTER_TABS[page]?.label ?? `Page ${page + 1}` }))
    .slice(-3);

  const filteredQuickRefGroups = QUICK_REF_CONTROL_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) =>
      matchesQuickRefQuery(quickRefQuery, group.title, item.label, item.keyLabel, item.keywords),
    ),
  }));
  const filteredMovementItems = filteredQuickRefGroups[0]?.items ?? [];
  const filteredEquipmentItems = filteredQuickRefGroups[1]?.items ?? [];
  const filteredCommsItems = filteredQuickRefGroups[2]?.items ?? [];
  const filteredMacros = resolvedMacros.filter((macro) =>
    matchesQuickRefQuery(
      quickRefQuery,
      'Quick-Chat Macro Shortcuts',
      macro.phrase,
      formatMacroKeyLabel(macro.keyCode),
    ),
  );
  const totalQuickRefMatches =
    filteredMovementItems.length +
    filteredEquipmentItems.length +
    filteredCommsItems.length +
    filteredMacros.length;

  const renderQuickRefBadgeClass = (accent?: QuickRefControlItem['accent']) => {
    if (accent === 'gold') {
      return 'border-[#d4a037]/50 bg-[#2b1f13] font-bold text-[#f4c55b]';
    }
    if (accent === 'ember') {
      return 'border-[#e86a28]/60 bg-[#2b1710] font-bold text-[#f7b08a]';
    }
    return 'border-white/20 bg-[#16120d] text-[#f2ece1]';
  };

  const renderHighlightedText = (text: string) => {
    if (!quickRefQuery.trim()) return text;
    return splitTextBySearchTokens(text, quickRefQuery).map((segment, index) =>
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
  };

  const renderPageThumbnailPreview = (page: number, isActive: boolean) => {
    const barColor = isActive ? 'bg-[#f4c55b]/65' : 'bg-[#d4a037]/30';
    const cardBg = isActive ? 'bg-[#3c2b17] border-[#f4c55b]/40' : 'bg-[#16100a] border-white/10';
    switch (page) {
      case 0: // Field Bag: 2x2 gear cards
        return (
          <div className="grid grid-cols-2 gap-0.5 w-full h-full">
            <div className={`rounded-[3px] border ${cardBg} p-0.5 flex items-start justify-between`}>
              <span className="h-1 w-2 rounded-full bg-[#d4a037]/60" />
              <span className="h-1 w-1 rounded-full bg-[#4ad295]" />
            </div>
            <div className={`rounded-[3px] border ${cardBg}`} />
            <div className={`rounded-[3px] border ${cardBg}`} />
            <div className={`rounded-[3px] border ${cardBg}`} />
          </div>
        );
      case 1: // Controls: keybind list rows
        return (
          <div className="flex flex-col justify-center gap-0.5 w-full h-full">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center justify-between gap-1">
                <span className="h-1 w-2.5 rounded-[2px] bg-[#f4c55b]/60" />
                <span className={`h-0.5 flex-1 rounded-full ${barColor}`} />
              </div>
            ))}
          </div>
        );
      case 2: // Core Modes: stacked banner strips
        return (
          <div className="flex flex-col justify-center gap-0.5 w-full h-full">
            <div className={`h-1.5 w-full rounded-[2px] border-l-2 border-l-[#f4c55b] ${cardBg}`} />
            <div className={`h-1.5 w-full rounded-[2px] border-l-2 border-l-[#4ad295] ${cardBg}`} />
            <div className={`h-1.5 w-full rounded-[2px] border-l-2 border-l-[#f7b08a] ${cardBg}`} />
          </div>
        );
      case 3: // Challenges: 2x2 trial tiles
        return (
          <div className="grid grid-cols-2 gap-0.5 w-full h-full">
            <div className={`rounded-[3px] border ${cardBg} flex items-center justify-center`}>
              <span className="h-1 w-1 rounded-full bg-[#f4c55b]" />
            </div>
            <div className={`rounded-[3px] border ${cardBg} flex items-center justify-center`}>
              <span className="h-1 w-1 rounded-full bg-[#4ad295]" />
            </div>
            <div className={`rounded-[3px] border ${cardBg} flex items-center justify-center`}>
              <span className="h-1 w-1 rounded-full bg-[#f7b08a]" />
            </div>
            <div className={`rounded-[3px] border ${cardBg} flex items-center justify-center`}>
              <span className="h-1 w-1 rounded-full bg-[#d4a037]" />
            </div>
          </div>
        );
      case 4: // Secrets: mechanisms & audio waves
        return (
          <div className="flex flex-col justify-center gap-1 w-full h-full">
            <div className="flex items-center gap-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f4c55b]/80" />
              <span className={`h-0.5 flex-1 rounded-full ${barColor}`} />
            </div>
            <div className="flex items-center gap-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4ad295]/80" />
              <span className={`h-0.5 flex-1 rounded-full ${barColor}`} />
            </div>
          </div>
        );
      case 5: // Feature Toggles: lantern swatches & slider
        return (
          <div className="flex flex-col justify-between w-full h-full py-0.5">
            <div className="flex items-center justify-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#ffaa4c]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#fff1d6]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#9ad0ff]" />
            </div>
            <div className="flex items-center gap-0.5 px-0.5">
              <span className={`h-0.5 flex-1 rounded-full ${barColor}`} />
              <span className="h-1.5 w-1.5 rounded-full bg-[#f4c55b]" />
            </div>
          </div>
        );
      default: // Quick-Ref: search bar + 2-col cheat grid
        return (
          <div className="flex flex-col gap-0.5 w-full h-full">
            <div className={`h-1.5 w-full rounded-[2px] border ${cardBg}`} />
            <div className="grid grid-cols-2 gap-0.5 flex-1">
              <div className={`rounded-[2px] border ${cardBg}`} />
              <div className={`rounded-[2px] border ${cardBg}`} />
            </div>
          </div>
        );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Explorer's Survival Handbook and Field Bag"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-5"
    >
      {/* Antique leather book outer wrapper */}
      <div
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className="relative flex flex-col w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] rounded-2xl border-2 border-[#d4a037]/60 bg-[#16120c] shadow-[0_20px_60px_rgba(0,0,0,0.9)] overflow-hidden text-[#f2ece1]"
      >
        {/* Leather spine & book top header */}
        <div className="flex items-center justify-between border-b border-[#d4a037]/35 bg-[#201810] px-4 py-2.5 select-none">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#d4a037]/50 bg-[#2d1e12] text-[#f4c55b]">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold tracking-tight text-[#f4c55b]">
                Explorer's Survival Handbook
              </h2>
              <span className="text-[10px] text-[#c7b99c]">
                Field Bag Equipment, Controls & Labyrinth Lore
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#f4c55b]/80 bg-[#140e08] border border-[#d4a037]/30 px-2 py-0.5 rounded-md">
              Page {currentPage + 1} of {TOTAL_PAGES}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Survival Handbook"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#2d1e12] text-[#c7b99c] hover:border-[#d4a037] hover:text-[#f4c55b] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Bookmarks Quick-Jump Ribbon (visible across all viewports) */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#d4a037]/20 bg-[#1a130c] px-3 py-1.5 scrollbar-none select-none">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#d4a037] pr-1 shrink-0">
            <Bookmark className="h-3 w-3" />
            <span>Bookmarks</span>
          </span>
          {HANDBOOK_BOOKMARKS.map((bm) => {
            const Icon = bm.icon;
            const isBmActive = activeBookmarkId === bm.id && currentPage === bm.page;
            return (
              <button
                key={bm.id}
                type="button"
                onClick={() => jumpToBookmark(bm)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-all duration-200 ${
                  isBmActive
                    ? 'border-[#f4c55b]/80 bg-[#322313] text-[#f4c55b] shadow-[0_0_10px_rgba(244,197,91,0.2)]'
                    : 'border-[#d4a037]/25 bg-[#221910]/80 text-[#cbbda4] hover:border-[#d4a037]/60 hover:text-[#f4c55b] hover:bg-[#2b2014]'
                }`}
              >
                <Icon className="h-3 w-3 shrink-0" />
                <span>{bm.label}</span>
              </button>
            );
          })}
        </div>

        {/* Back & Breadcrumb Navigation Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-[#d4a037]/20 bg-[#16100a] px-3 py-1.5 select-none">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={goBack}
              disabled={previousPage === null}
              aria-label={
                previousChapter ? `Back to ${previousChapter.label}` : 'Back to previous page'
              }
              className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/35 bg-[#241a10] px-2 py-0.5 text-[11px] font-semibold text-[#f4c55b] hover:border-[#f4c55b] hover:bg-[#2f2214] disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
            >
              <ArrowLeft className="h-3 w-3 shrink-0" />
              <span>Back</span>
              {previousChapter && (
                <span className="hidden sm:inline text-[#c7b99c] font-normal">
                  to {previousChapter.short}
                </span>
              )}
            </button>

            <nav
              aria-label="Handbook breadcrumb"
              className="flex items-center gap-1 overflow-x-auto scrollbar-none text-[11px] min-w-0"
            >
              <span className="text-[#786b58] shrink-0">Handbook</span>
              {visibleHistoryTrail.map((entry) => (
                <span key={`${entry.index}-${entry.page}`} className="inline-flex items-center gap-1 shrink-0">
                  <ChevronRight className="h-3 w-3 text-[#786b58]" />
                  <button
                    type="button"
                    onClick={() => jumpToBreadcrumb(entry.index)}
                    className="rounded px-1 py-0.5 text-[#b8a88a] hover:bg-[#261c11] hover:text-[#f4c55b] transition-colors"
                  >
                    {entry.label}
                  </button>
                </span>
              ))}
              <ChevronRight className="h-3 w-3 text-[#786b58] shrink-0" />
              <span className="font-semibold text-[#f4c55b] truncate">{currentChapter.label}</span>
              {activeBookmarkObj && (
                <>
                  <ChevronRight className="h-3 w-3 text-[#786b58] shrink-0" />
                  <span className="text-[#4ad295] font-medium truncate">
                    {activeBookmarkObj.label}
                  </span>
                </>
              )}
            </nav>
          </div>
        </div>

        {/* Split Body: Clickable Side-Tabs + Paginated Parchment Surface */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Clickable Category Side-Tabs Rail */}
          <nav
            aria-label="Handbook categories"
            className="flex flex-col w-16 sm:w-44 shrink-0 border-r border-[#d4a037]/25 bg-[#18120b] p-1.5 sm:p-2 gap-1 overflow-y-auto select-none"
          >
            <span className="hidden sm:block px-2 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#9c8d76]">
              Chapters
            </span>
            {CHAPTER_TABS.map((tab, idx) => {
              const Icon = tab.icon;
              const isActive = currentPage === tab.page;
              return (
                <button
                  key={tab.page}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => goToPage(tab.page)}
                  className={`group relative flex flex-col sm:flex-row items-center sm:justify-start gap-1 sm:gap-2.5 rounded-lg border px-1.5 py-2 sm:px-2.5 sm:py-2 text-left transition-all duration-200 ease-out ${
                    isActive
                      ? 'border-[#d4a037]/80 bg-[#2f2214] text-[#f4c55b] shadow-[0_4px_14px_rgba(0,0,0,0.45)] translate-x-0.5'
                      : 'border-transparent bg-transparent text-[#a39480] hover:border-[#d4a037]/25 hover:bg-[#23190f] hover:text-[#f2ece1]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full transition-all duration-200 ${
                      isActive ? 'bg-[#f4c55b] opacity-100 scale-y-100' : 'bg-[#d4a037] opacity-0 scale-y-50'
                    }`}
                  />
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                      isActive ? 'scale-110 text-[#f4c55b]' : 'group-hover:scale-105'
                    }`}
                  />
                  <span className="sm:hidden text-[9px] font-semibold leading-none text-center truncate w-full">
                    {tab.short}
                  </span>
                  <span className="hidden sm:flex flex-col min-w-0">
                    <span className="truncate text-xs font-bold leading-tight">{tab.label}</span>
                    <span
                      className={`text-[9px] font-mono transition-colors duration-200 ${
                        isActive ? 'text-[#d4a037]' : 'text-[#786b58]'
                      }`}
                    >
                      Ch. 0{idx + 1}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Paginated Parchment Surface with tactile 3D page flip transition */}
          <div
            ref={scrollSurfaceRef}
            className="handbook-perspective relative flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6"
            style={{
              backgroundImage:
                'radial-gradient(ellipse at top right, rgba(212,160,55,0.08), transparent 70%), linear-gradient(to bottom, #19140e, #130f0a)',
            }}
          >
            {turningDirection && (
              <div
                key={`sheen-${turnAnimTick}`}
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-10 bg-gradient-to-r from-transparent via-[#f4c55b]/12 to-transparent ${
                  turningDirection === 'next' ? 'handbook-sheen-next' : 'handbook-sheen-prev'
                }`}
              />
            )}
            <div
              key={`page-${currentPage}-${turnAnimTick}`}
              className={
                turningDirection === 'next'
                  ? 'handbook-page-flip-next'
                  : turningDirection === 'prev'
                    ? 'handbook-page-flip-prev'
                    : ''
              }
            >
          {/* PAGE 1: FIELD BAG EQUIPMENT */}
          {currentPage === 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#d4a037]/25 pb-2">
                <div>
                  <h3 className="text-base font-bold text-[#f4c55b]">
                    Expedition Pack & Gear Slots
                  </h3>
                  <p className="text-xs text-[#b8a88a]">
                    The explorer carries a leather rucksack equipped for survival in dark labyrinths.
                  </p>
                </div>
                <div className="rounded-lg border border-[#d4a037]/40 bg-[#251a10] px-2.5 py-1 text-center">
                  <span className="text-[10px] uppercase font-bold text-[#f4c55b]">Pack Weight</span>
                  <p className="text-xs font-mono font-bold text-[#f2ece1]">Light (Full Sprint)</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Flashlight item card */}
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                        <Flashlight className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-[#f2ece1]">Expedition Flashlight</h4>
                        <span className="text-[10px] text-[#4ad295] font-semibold">
                          16-Meter Visible Area
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleTorch}
                      className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
                        torchEnabled
                          ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                          : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                      }`}
                    >
                      {torchEnabled ? 'ON (16m Active)' : 'OFF'}
                    </button>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    When switched ON, the flashlight pierces dark corridors with a clear 16-meter
                    visibility radius. Switch off to navigate stealthily with natural ambient sight.
                  </p>
                  {onToggleLanternMode && (
                    <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[11px]">
                      <span className="text-[#a39480]">Beam Mode:</span>
                      <button
                        type="button"
                        onClick={onToggleLanternMode}
                        className="font-semibold text-[#f4c55b] hover:underline"
                      >
                        {lanternMode === 'wide' ? 'Wide Flood (16m)' : 'Focused Spot (30m)'} [G]
                      </button>
                    </div>
                  )}
                  {onSelectLanternColor && (
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/5 text-[11px]">
                      <span className="text-[#a39480]">Beam Tint:</span>
                      <div className="flex items-center gap-1.5">
                        {LANTERN_COLOR_PRESETS.map((preset) => {
                          const selected = lanternColor === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => onSelectLanternColor(preset.id)}
                              title={`${preset.label} (${preset.tone})`}
                              aria-label={`Set lantern color to ${preset.label} (${preset.tone})`}
                              aria-pressed={selected}
                              className={`h-4 w-4 rounded-full border transition-transform ${
                                selected
                                  ? 'scale-110 border-[#f4c55b] ring-2 ring-[#f4c55b]/45'
                                  : 'border-white/25 hover:scale-105'
                              }`}
                              style={{ backgroundColor: preset.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Trail Markers card */}
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                      <Flame className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-[#f2ece1]">Trail Markers & Flares</h4>
                      <span className="text-[10px] text-[#f4c55b]">4 Charges (Recharges Over Time)</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    Press [Q] while facing a wall to scribe chalk marks, or aim ahead in corridors to
                    drop a glowing flare visible through fog.
                  </p>
                  <div className="flex gap-2 text-[10px] font-mono text-[#c7b99c] pt-1 border-t border-white/5">
                    <span>[Q] Chalk / Flare</span>
                    <span>·</span>
                    <span>[V] 3D Ping</span>
                  </div>
                </div>

                {/* Spatial Radar & Pings */}
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-[#f2ece1]">Spatial Echo Pings</h4>
                      <span className="text-[10px] text-[#4ad295]">Wall & Gate Highlighting</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    Press [V] or Middle Mouse Click while looking at walls, gates, pressure plates, or
                    relics. Sends a 3D acoustic ping that alerts all squadmates with precise distance.
                  </p>
                </div>

                {/* Field Radio & Comms */}
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                        <Radio className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-[#f2ece1]">Field Voice Radio</h4>
                        <span className="text-[10px] text-[#c7b99c]">Spatial WebRTC Audio</span>
                      </div>
                    </div>
                    {onToggleMic && (
                      <button
                        type="button"
                        onClick={onToggleMic}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all ${
                          micActive
                            ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                            : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                        }`}
                      >
                        {micActive ? 'Mic ON' : 'Mic Muted'}
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    Hands-free peer-to-peer voice channel with realistic 3D acoustic falloff. Teammates
                    sound closer as you approach and muffled behind thick labyrinth walls.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 2: CONTROLS & KEYBOARD SHORTCUTS */}
          {currentPage === 1 && (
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
                      F
                    </kbd>
                    <div className="text-right">
                      <span className="font-semibold text-[#f2ece1]">Flashlight ON / OFF</span>
                      <p className="text-[10px] text-[#4ad295]">Toggles 16-meter visible illumination</p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-3.5 py-2 text-xs">
                    <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
                      G
                    </kbd>
                    <div className="text-right">
                      <span className="font-semibold text-[#f2ece1]">Switch Beam Type</span>
                      <p className="text-[10px] text-[#b8a88a]">Wide 16m flood vs. 30m spot beam</p>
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
                    <div className="flex items-center gap-2">
                      <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
                        E
                      </kbd>
                      <span className="text-[#a39480]">/</span>
                      <kbd className="rounded border border-white/20 bg-[#16120d] px-2 py-0.5 font-mono text-[#f2ece1]">
                        Space
                      </kbd>
                    </div>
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
          )}

          {/* PAGE 3: CORE GAME MODES */}
          {currentPage === 2 && (
            <div className="space-y-4">
              <div className="border-b border-[#d4a037]/25 pb-2">
                <h3 className="text-base font-bold text-[#f4c55b]">
                  Core Game Modes & Labyrinth Progression
                </h3>
                <p className="text-xs text-[#b8a88a]">
                  Explore solo or in squads across ancient architectures and procedural ruins.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-[#f4c55b]" />
                    <h4 className="font-bold text-[#f2ece1]">1. Campaign Mode (30 Mazes)</h4>
                  </div>
                  <p className="text-[#b8a88a] leading-relaxed text-[11px]">
                    Progress through 30 hand-designed ancient labyrinths: The Sunken Vestibule,
                    Desert Relics, Ashen Depths, Obsidian Core, Concrete Bunker, and Steel Labyrinth.
                    Escape each level to unlock the next. Earn Gold, Silver, or Bronze medals against
                    strict par times.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#4ad295]" />
                    <h4 className="font-bold text-[#f2ece1]">2. Free Play Mode</h4>
                  </div>
                  <p className="text-[#b8a88a] leading-relaxed text-[11px]">
                    Replay any unlocked labyrinth solo at your own pace. Perfect for practicing turns,
                    memorizing shortest paths, or setting blistering time trials.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Layers className="h-4 w-4 text-[#f4c55b]" />
                    <h4 className="font-bold text-[#f2ece1]">3. Squad Rooms (Co-op)</h4>
                  </div>
                  <p className="text-[#b8a88a] leading-relaxed text-[11px]">
                    Create a private room, share its 6-letter code with friends and explore together
                    (up to 4 players). Teammates can stand on timed pressure plates to open shortcut
                    gates for one another. Anyone who finishes first can walk back in to guide the rest.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-[#f7b08a]" />
                    <h4 className="font-bold text-[#f2ece1]">4. Maze Royale (up to 7 players)</h4>
                  </div>
                  <p className="text-[#b8a88a] leading-relaxed text-[11px]">
                    The host turns on Royale in the lobby. Everyone starts together and races to the
                    hidden exit. The first player out wins, then everyone else has 60 seconds to
                    escape before the standings are shown.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 4: SPECIAL CHALLENGES */}
          {currentPage === 3 && (
            <div className="space-y-4">
              <div className="border-b border-[#d4a037]/25 pb-2">
                <h3 className="text-base font-bold text-[#f4c55b]">
                  Special Challenges & Secret Trials
                </h3>
                <p className="text-xs text-[#b8a88a]">
                  Push your spatial navigation skills with daily challenges and dynamic rules.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-[#f2ece1]">Daily Trial</h4>
                      <span className="text-[10px] text-[#4ad295]">Shared Global Seed</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    A deterministic procedural maze updated every midnight (UTC). All players
                    worldwide face the exact same layout, weather, and par time for that date.
                    Compete for the day's record! It does not change campaign progress.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                      <Layers className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-[#f2ece1]">Endless Generator</h4>
                      <span className="text-[10px] text-[#f4c55b]">Infinite Variations</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    Generate infinite labyrinths by picking your preferred size (Compact, Standard,
                    Grand), difficulty tier, material theme and weather. The seed code is
                    shareable: the same seed always builds the same maze, and each seed keeps its
                    own best time and ghost.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f7b08a]">
                      <Ghost className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-[#f2ece1]">Ghost Racing (PB)</h4>
                      <span className="text-[10px] text-[#c7b99c]">Race Your Own Shadow</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    Your personal best run is recorded as a path (about ten samples per second).
                    When replaying a maze, your translucent ghost runs beside you so you can shave
                    seconds off your record. It is a pace guide only and never blocks you.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#332213] text-[#f4c55b]">
                      <Eye className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="font-bold text-[#f2ece1]">Relic Hunt Mode</h4>
                      <span className="text-[10px] text-[#4ad295]">Sealed Exit Portals</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-[#b8a88a] leading-relaxed">
                    Ancient glowing relics are scattered throughout the corridors. The exit archway
                    remains sealed by heavy stone runes until every relic has been collected!
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 5: LABYRINTH MECHANISMS & SECRETS */}
          {currentPage === 4 && (
            <div className="space-y-4">
              <div className="border-b border-[#d4a037]/25 pb-2">
                <h3 className="text-base font-bold text-[#f4c55b]">
                  Labyrinth Mechanisms & Navigation Secrets
                </h3>
                <p className="text-xs text-[#b8a88a]">
                  Ancient devices engineered into the floor and walls of each ruin.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <h4 className="font-bold text-[#f4c55b]">Pressure Plates (Golden Glyphs)</h4>
                  <p className="text-[#b8a88a] text-[11px] leading-relaxed">
                    Stepping on a golden pressure plate lowers heavy stone shortcut gates. Once you
                    step off, an 18-second latch countdown begins before the gate slides closed again.
                    In co-op, teammates can hold plates for each other.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <h4 className="font-bold text-[#f4c55b]">Lever Switches</h4>
                  <p className="text-[#b8a88a] text-[11px] leading-relaxed">
                    Mounted on stone pillars. Approach within 3 meters and press [Space] to throw the
                    lever. Activates a 24-second gate mechanism.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <h4 className="font-bold text-[#f4c55b]">Celestial Exit Proximity Chime</h4>
                  <p className="text-[#b8a88a] text-[11px] leading-relaxed">
                    Listen to the ambient audio! A celestial harmonic chime rings with increasing
                    frequency and pitch whenever you are within 9.5 meters of the exit gateway. Follow
                    the melody when lost.
                  </p>
                </div>

                <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] p-3 space-y-1.5">
                  <h4 className="font-bold text-[#f4c55b]">Wall Collisions & Sound Cues</h4>
                  <p className="text-[#b8a88a] text-[11px] leading-relaxed">
                    Bumping into walls at sprint speed dampens momentum with a soft stone thud. Footstep
                    audio reflects ground materials: wet stone splashes, limestone echoes, and metallic
                    grates.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 6: INTERACTIVE FEATURE TOGGLES */}
          {currentPage === 5 && (
            <div className="space-y-5">
              <div className="border-b border-[#d4a037]/25 pb-2">
                <h3 className="text-base font-bold text-[#f4c55b]">
                  Interactive Feature Toggles
                </h3>
                <p className="text-xs text-[#b8a88a]">
                  Directly toggle game mechanisms, equipment, and accessibility preferences.
                </p>
              </div>

              {/* Lantern Controls Section */}
              <div
                id="handbook-section-lantern"
                className={`space-y-2.5 rounded-xl transition-all duration-300 ${
                  highlightedSectionId === 'handbook-section-lantern'
                    ? 'ring-2 ring-[#f4c55b]/80 bg-[#261c11]/65 p-2.5 -m-2.5'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                    <Flashlight className="h-3.5 w-3.5" />
                    <span>Lantern Controls</span>
                  </div>
                  {onResetLanternSettings && (
                    <div className="flex items-center gap-2">
                      {justResetSection === 'lantern' && (
                        <span className="text-[10px] font-semibold text-[#4ad295]">
                          Defaults restored
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onResetLanternSettings();
                          triggerSectionResetFeedback('lantern');
                        }}
                        aria-label="Reset Lantern Controls page to defaults"
                        className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/40 bg-[#251a10] px-2 py-1 text-[11px] font-semibold text-[#f4c55b] hover:border-[#f4c55b] hover:bg-[#322313] transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset Page</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Flashlight toggle */}
                <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <Flashlight className="h-4 w-4 text-[#f4c55b]" />
                    <div>
                      <span className="text-xs font-bold text-[#f2ece1]">Field Flashlight</span>
                      <p className="text-[10px] text-[#4ad295]">16-Meter Visible Corridor Radius</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTorch}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                      torchEnabled
                        ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                        : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                    }`}
                  >
                    {torchEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Lantern beam mode toggle */}
                {onToggleLanternMode && (
                  <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                    <div className="flex items-center gap-2">
                      <Layers className="h-4 w-4 text-[#f4c55b]" />
                      <div>
                        <span className="text-xs font-bold text-[#f2ece1]">Lantern Beam Mode</span>
                        <p className="text-[10px] text-[#b8a88a]">
                          {lanternMode === 'wide' ? 'Wide 16m Floodlight' : 'Focused 30m Spot Beam'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleLanternMode}
                      className="px-3 py-1 rounded-lg text-xs font-bold border border-[#d4a037]/50 bg-[#291e12] text-[#f4c55b]"
                    >
                      {lanternMode === 'wide' ? 'Wide (16m)' : 'Spot (30m)'}
                    </button>
                  </div>
                )}

                {/* Lantern Color tint palette */}
                {onSelectLanternColor && (
                  <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Palette className="h-4 w-4 text-[#f4c55b]" />
                        <div>
                          <span className="text-xs font-bold text-[#f2ece1]">Lantern Color</span>
                          <p className="text-[10px] text-[#b8a88a]">
                            Tint applied to your wide floodlight and focused spot beam
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-[#d4a037]/35 bg-[#16100a] px-2 py-0.5 text-[11px] font-semibold text-[#f4c55b]">
                        <span
                          className="h-2.5 w-2.5 rounded-full border border-white/30"
                          style={{ backgroundColor: activeColorPreset.hex }}
                        />
                        {activeColorPreset.label} · {activeColorPreset.tone}
                      </span>
                    </div>

                    <div
                      role="radiogroup"
                      aria-label="Lantern Color"
                      className="grid grid-cols-2 sm:grid-cols-5 gap-2"
                    >
                      {LANTERN_COLOR_PRESETS.map((preset) => {
                        const active = lanternColor === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => onSelectLanternColor(preset.id)}
                            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${
                              active
                                ? 'border-[#d4a037] bg-[#2f2214] text-[#f4c55b] shadow-sm'
                                : 'border-white/10 bg-[#15100a] text-[#dcd6cb] hover:border-[#d4a037]/50 hover:bg-[#221910]'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 rounded-full border border-white/30 shadow-inner"
                              style={{
                                backgroundColor: preset.hex,
                                boxShadow: active ? `0 0 8px ${preset.hex}80` : undefined,
                              }}
                            />
                            <span className="min-w-0 leading-tight">
                              <span className="block truncate text-[11px] font-bold">
                                {preset.label}
                              </span>
                              <span className="block text-[9px] uppercase tracking-wide text-[#a39480]">
                                {preset.tone}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Audio Settings Section */}
              {(onToggleMic ||
                onToggleSpeaker ||
                onChangeAmbientVolume ||
                onSelectFootstepSound ||
                onResetAudioSettings) && (
                <div
                  id="handbook-section-audio"
                  className={`space-y-2.5 rounded-xl transition-all duration-300 ${
                    highlightedSectionId === 'handbook-section-audio'
                      ? 'ring-2 ring-[#f4c55b]/80 bg-[#261c11]/65 p-2.5 -m-2.5'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>Audio Settings</span>
                    </div>
                    {onResetAudioSettings && (
                      <div className="flex items-center gap-2">
                        {justResetSection === 'audio' && (
                          <span className="text-[10px] font-semibold text-[#4ad295]">
                            Defaults restored
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onResetAudioSettings();
                            triggerSectionResetFeedback('audio');
                          }}
                          aria-label="Reset Audio Settings page to defaults"
                          className="inline-flex items-center gap-1 rounded-md border border-[#d4a037]/40 bg-[#251a10] px-2 py-1 text-[11px] font-semibold text-[#f4c55b] hover:border-[#f4c55b] hover:bg-[#322313] transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Reset Page</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Microphone toggle */}
                  {onToggleMic && (
                    <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        {micActive ? (
                          <Mic className="h-4 w-4 text-[#4ad295]" />
                        ) : (
                          <MicOff className="h-4 w-4 text-[#9ca3af]" />
                        )}
                        <div>
                          <span className="text-xs font-bold text-[#f2ece1]">Team Voice Microphone</span>
                          <p className="text-[10px] text-[#b8a88a]">Spatial voice channel</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleMic}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          micActive
                            ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                            : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                        }`}
                      >
                        {micActive ? 'Mic Active' : 'Mic Muted'}
                      </button>
                    </div>
                  )}

                  {/* Speaker audio toggle */}
                  {onToggleSpeaker && (
                    <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        {speakerEnabled ? (
                          <Volume2 className="h-4 w-4 text-[#4ad295]" />
                        ) : (
                          <VolumeX className="h-4 w-4 text-[#9ca3af]" />
                        )}
                        <div>
                          <span className="text-xs font-bold text-[#f2ece1]">Master Speaker Sound</span>
                          <p className="text-[10px] text-[#b8a88a]">Game atmosphere & teammates</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleSpeaker}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          speakerEnabled
                            ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                            : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                        }`}
                      >
                        {speakerEnabled ? 'Sound ON' : 'Muted'}
                      </button>
                    </div>
                  )}

                  {/* Ambient Maze Soundscape Volume Slider */}
                  {onChangeAmbientVolume && (
                    <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Wind className="h-4 w-4 text-[#f4c55b]" />
                          <div>
                            <span className="text-xs font-bold text-[#f2ece1]">
                              Ambient Maze Soundscape
                            </span>
                            <p className="text-[10px] text-[#b8a88a]">
                              Balance wind &amp; weather ambience separately from footsteps and voice chat
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#f4c55b] bg-[#16100a] border border-[#d4a037]/35 px-2 py-0.5 rounded-md">
                          {Math.round(ambientVolume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={ambientVolume}
                        aria-label="Ambient Maze Soundscape Volume"
                        onChange={(e) => onChangeAmbientVolume(Number(e.target.value))}
                        className="w-full accent-[#d4a037] cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Footstep Sound Selector */}
                  {onSelectFootstepSound && (
                    <div className="rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Footprints className="h-4 w-4 text-[#f4c55b]" />
                          <div>
                            <span className="text-xs font-bold text-[#f2ece1]">
                              Footstep Sound
                            </span>
                            <p className="text-[10px] text-[#b8a88a]">
                              Choose stride weight for stealth or corridor atmosphere
                            </p>
                          </div>
                        </div>
                        <span className="rounded-md border border-[#d4a037]/35 bg-[#16100a] px-2 py-0.5 text-[11px] font-semibold text-[#f4c55b]">
                          {activeFootstepOption.label}
                        </span>
                      </div>

                      <div
                        role="radiogroup"
                        aria-label="Footstep Sound"
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                      >
                        {FOOTSTEP_SOUND_OPTIONS.map((option) => {
                          const selected = footstepSound === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => onSelectFootstepSound(option.id)}
                              className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-all ${
                                selected
                                  ? 'border-[#d4a037] bg-[#2f2214] text-[#f4c55b] shadow-sm'
                                  : 'border-white/10 bg-[#15100a] text-[#dcd6cb] hover:border-[#d4a037]/50 hover:bg-[#221910]'
                              }`}
                            >
                              <span className="text-[11px] font-bold leading-tight">
                                {option.label}
                              </span>
                              <span className="mt-0.5 text-[10px] leading-snug text-[#a39480]">
                                {option.description}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* HUD & Gameplay Rules Section */}
              {(onToggleShowCompass || onChangeRules) && (
                <div
                  id="handbook-section-hud"
                  className={`space-y-2.5 rounded-xl transition-all duration-300 ${
                    highlightedSectionId === 'handbook-section-hud'
                      ? 'ring-2 ring-[#f4c55b]/80 bg-[#261c11]/65 p-2.5 -m-2.5'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#d4a037]">
                    <Compass className="h-3.5 w-3.5" />
                    <span>HUD &amp; Gameplay Rules</span>
                  </div>

                  {/* Persistent HUD Compass Bar Toggle */}
                  {onToggleShowCompass && (
                    <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <Compass className="h-4 w-4 text-[#f4c55b]" />
                        <div>
                          <span className="text-xs font-bold text-[#f2ece1]">Show Compass</span>
                          <p className="text-[10px] text-[#b8a88a]">
                            Persistent top HUD directional compass bar during exploration
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-pressed={showCompass}
                        onClick={onToggleShowCompass}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          showCompass
                            ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                            : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                        }`}
                      >
                        {showCompass ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  )}

                  {/* Ghost PB Racer */}
                  {onChangeRules && (
                    <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <Ghost className="h-4 w-4 text-[#f7b08a]" />
                        <div>
                          <span className="text-xs font-bold text-[#f2ece1]">Personal Best Ghost</span>
                          <p className="text-[10px] text-[#b8a88a]">Translucent runner shadow</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeRules({ ...rules, ghostEnabled: !rules.ghostEnabled })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          rules.ghostEnabled
                            ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                            : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                        }`}
                      >
                        {rules.ghostEnabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  )}

                  {/* Relic Hunt Mode rule */}
                  {onChangeRules && (
                    <div className="flex items-center justify-between rounded-xl border border-[#d4a037]/35 bg-[#1f170f] px-3.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <Eye className="h-4 w-4 text-[#f4c55b]" />
                        <div>
                          <span className="text-xs font-bold text-[#f2ece1]">Relic Collection Rule</span>
                          <p className="text-[10px] text-[#b8a88a]">Exit locked until all relics gathered</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeRules({ ...rules, relicHunt: !rules.relicHunt })
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                          rules.relicHunt
                            ? 'border border-[#4ad295]/60 bg-[#0d2117] text-[#4ad295]'
                            : 'border border-white/20 bg-[#16120d] text-[#9ca3af]'
                        }`}
                      >
                        {rules.relicHunt ? 'Relic Hunt' : 'Standard'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PAGE 7: QUICK-REF CONTROL CHEAT SHEET */}
          {currentPage === 6 && (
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
                  onChange={(e) => setQuickRefQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && quickRefQuery) {
                      e.stopPropagation();
                      setQuickRefQuery('');
                    }
                  }}
                  placeholder="Filter controls by keyword (e.g. sprint, F, lantern, ping, macro)..."
                  aria-label="Filter controls by keyword"
                  className="w-full rounded-xl border border-[#d4a037]/35 bg-[#1b140d] py-2 pl-8 pr-8 text-xs text-[#f2ece1] placeholder:text-[#786b58] focus:border-[#f4c55b] focus:outline-none focus:ring-1 focus:ring-[#f4c55b]/40 transition-colors"
                />
                {quickRefQuery.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickRefQuery('')}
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
                    Try searching for a key name (W, R, F, Q, V, E, C, T, ESC) or an action like
                    sprint, torch, relic, or chat.
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuickRefQuery('')}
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
                                  {renderHighlightedText(item.label)}
                                </span>
                                <kbd
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${renderQuickRefBadgeClass(item.accent)}`}
                                >
                                  {renderHighlightedText(item.keyLabel)}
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
                                  {renderHighlightedText(item.label)}
                                </span>
                                <kbd
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${renderQuickRefBadgeClass(item.accent)}`}
                                >
                                  {renderHighlightedText(item.keyLabel)}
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
                              {renderHighlightedText(item.label)}
                            </span>
                            <kbd
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${renderQuickRefBadgeClass(item.accent)}`}
                            >
                              {renderHighlightedText(item.keyLabel)}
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
                                {renderHighlightedText(macro.phrase)}
                              </span>
                              <kbd
                                className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  bound
                                    ? 'border-[#d4a037]/45 bg-[#2b1f13] text-[#f4c55b]'
                                    : 'border-white/15 bg-[#19140e] text-[#786b58]'
                                }`}
                              >
                                {renderHighlightedText(formatMacroKeyLabel(macro.keyCode))}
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
          )}
            </div>
          </div>
        </div>

        {/* Grid-Based Page Thumbnails Bottom Bar */}
        {showThumbnails && (
          <div
            aria-label="Page thumbnails navigation"
            className="border-t border-[#d4a037]/25 bg-[#17110b] px-3 py-2 select-none"
          >
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {CHAPTER_TABS.map((tab, idx) => {
                const Icon = tab.icon;
                const isActive = currentPage === tab.page;
                return (
                  <button
                    key={tab.page}
                    type="button"
                    aria-label={`Jump to page ${tab.page + 1}: ${tab.label}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => goToPage(tab.page)}
                    className={`group flex flex-col gap-1 rounded-lg border p-1.5 text-left transition-all duration-200 ${
                      isActive
                        ? 'border-[#f4c55b] bg-[#2f2214] shadow-[0_0_12px_rgba(244,197,91,0.25)] -translate-y-0.5'
                        : 'border-[#d4a037]/25 bg-[#1c150e] hover:border-[#d4a037]/65 hover:bg-[#241b11] hover:-translate-y-0.5'
                    }`}
                  >
                    <div className="h-6 w-full rounded border border-white/10 bg-[#120d08] p-1 overflow-hidden">
                      {renderPageThumbnailPreview(tab.page, isActive)}
                    </div>
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <Icon
                          className={`h-2.5 w-2.5 shrink-0 ${
                            isActive ? 'text-[#f4c55b]' : 'text-[#a39480] group-hover:text-[#f4c55b]'
                          }`}
                        />
                        <span
                          className={`truncate text-[10px] font-semibold leading-none ${
                            isActive ? 'text-[#f4c55b]' : 'text-[#c7b99c] group-hover:text-[#f2ece1]'
                          }`}
                        >
                          {tab.short}
                        </span>
                      </span>
                      <span
                        className={`font-mono text-[9px] font-bold leading-none shrink-0 ${
                          isActive ? 'text-[#f4c55b]' : 'text-[#786b58]'
                        }`}
                      >
                        0{idx + 1}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Book Footer / Page Navigation Buttons */}
        <div className="flex items-center justify-between border-t border-[#d4a037]/30 bg-[#1e170f] px-4 py-2 select-none">
          <button
            type="button"
            disabled={currentPage === 0}
            onClick={() => goToPage(currentPage - 1)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#d4a037]/40 bg-[#291e12] text-xs font-semibold text-[#f4c55b] hover:border-[#d4a037] disabled:opacity-30 disabled:pointer-events-none transition-all"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={() => setShowThumbnails((prev) => !prev)}
            aria-expanded={showThumbnails}
            aria-label={showThumbnails ? 'Hide page thumbnails bar' : 'Show page thumbnails bar'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4a037]/30 bg-[#18120c] px-2.5 py-1 text-[11px] font-semibold text-[#cbbda4] hover:border-[#d4a037]/60 hover:text-[#f4c55b] transition-colors"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-[#d4a037]" />
            <span>{showThumbnails ? 'Hide Thumbnails' : 'Show Thumbnails'}</span>
            {showThumbnails ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronUp className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            disabled={currentPage === TOTAL_PAGES - 1}
            onClick={() => goToPage(currentPage + 1)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#d4a037]/40 bg-[#291e12] text-xs font-semibold text-[#f4c55b] hover:border-[#d4a037] disabled:opacity-30 disabled:pointer-events-none transition-all"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
