import {
  lazy,
  Suspense,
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
  Flashlight,
  KeyRound,
  Keyboard,
  Landmark,
  LayoutGrid,
  Sliders,
  Sparkles,
  Trophy,
  Volume2,
  X,
} from 'lucide-react';
import type { LanternMode, MazeRuleConfig } from '../../shared/types.ts';
import {
  DEFAULT_QUICK_CHAT_MACROS,
  formatMacroKeyLabel,
  type FootstepSoundStyle,
  type LanternColorId,
  type QuickChatMacro,
  type TouchControlsMode,
} from '../storage/SettingsStorage.ts';
import {
  QUICK_REF_CONTROL_GROUPS,
  matchesQuickRefQuery,
  popPageHistory,
  pushPageHistory,
} from './handbookQuickRef.ts';
import { t } from '../i18n/index.ts';
import type { UnlockBadge } from '../storage/UnlockStorage.ts';

interface SurvivalHandbookModalProps {
  lanternMode: LanternMode;
  lanternColor?: LanternColorId;
  ambientVolume?: number;
  footstepSound?: FootstepSoundStyle;
  showCompass?: boolean;
  rules: MazeRuleConfig;
  micActive: boolean;
  speakerEnabled: boolean;
  quickChatMacros?: readonly QuickChatMacro[];
  touchControlsMode?: TouchControlsMode;
  unlockBadges?: readonly UnlockBadge[];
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

const TOTAL_PAGES = 8;

const CHAPTER_TABS = [
  { page: 0, label: 'Field Bag', short: 'Bag', icon: Flashlight },
  { page: 1, label: 'Controls', short: 'Keys', icon: KeyRound },
  { page: 2, label: 'Core Modes', short: 'Modes', icon: Trophy },
  { page: 3, label: 'Challenges', short: 'Trials', icon: Sparkles },
  { page: 4, label: 'Secrets', short: 'Lore', icon: Compass },
  { page: 5, label: 'Feature Toggles', short: 'Settings', icon: Sliders },
  { page: 6, label: 'Quick-Ref', short: 'Quick-Ref', icon: Keyboard },
  { page: 7, label: 'Tamil Heritage', short: 'Tamil', icon: Landmark },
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

const loadHandbookPage0 = () => import('./handbook/HandbookPage0.tsx');
const loadHandbookPage1 = () => import('./handbook/HandbookPage1.tsx');
const loadHandbookPage2 = () => import('./handbook/HandbookPage2.tsx');
const loadHandbookPage3 = () => import('./handbook/HandbookPage3.tsx');
const loadHandbookPage4 = () => import('./handbook/HandbookPage4.tsx');
const loadHandbookPage5 = () => import('./handbook/HandbookPage5.tsx');
const loadHandbookPage6 = () => import('./handbook/HandbookPage6.tsx');
const loadHandbookPage7 = () => import('./handbook/HandbookPage7.tsx');

const HandbookPage0 = lazy(loadHandbookPage0);
const HandbookPage1 = lazy(loadHandbookPage1);
const HandbookPage2 = lazy(loadHandbookPage2);
const HandbookPage3 = lazy(loadHandbookPage3);
const HandbookPage4 = lazy(loadHandbookPage4);
const HandbookPage5 = lazy(loadHandbookPage5);
const HandbookPage6 = lazy(loadHandbookPage6);
const HandbookPage7 = lazy(loadHandbookPage7);

const HANDBOOK_PAGE_LOADERS = [
  loadHandbookPage0,
  loadHandbookPage1,
  loadHandbookPage2,
  loadHandbookPage3,
  loadHandbookPage4,
  loadHandbookPage5,
  loadHandbookPage6,
  loadHandbookPage7,
] as const;

export function SurvivalHandbookModal({
  lanternMode,
  lanternColor = 'warm',
  ambientVolume = 0.55,
  footstepSound = 'soft_leather',
  showCompass = true,
  rules,
  micActive,
  speakerEnabled,
  quickChatMacros = DEFAULT_QUICK_CHAT_MACROS,
  touchControlsMode = 'mobile',
  unlockBadges,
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
  const touchMode = touchControlsMode === 'mobile';
  const chapterTabs = CHAPTER_TABS.map((tab) =>
    tab.page === 7
      ? { ...tab, label: t('handbook.tamilTab'), short: t('handbook.tamilShort') }
      : tab,
  );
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

  // Warm the remaining chapter chunks shortly after the book opens so paging stays instant.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const loadPage of HANDBOOK_PAGE_LOADERS) {
        void loadPage().catch(() => {});
      }
    }, 250);
    return () => window.clearTimeout(timer);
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
  const previousChapter = previousPage !== null ? chapterTabs[previousPage] : null;
  const currentChapter = chapterTabs[currentPage] ?? chapterTabs[0];
  const activeBookmarkObj = activeBookmarkId
    ? HANDBOOK_BOOKMARKS.find((b) => b.id === activeBookmarkId && b.page === currentPage) ?? null
    : null;
  const visibleHistoryTrail = pageHistory
    .map((page, index) => ({ page, index, label: chapterTabs[page]?.label ?? `Page ${page + 1}` }))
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
      case 7: // Tamil Heritage: temple silhouette / columns
        return (
          <div className="flex flex-col justify-center gap-0.5 w-full h-full">
            <div className="mx-auto h-1 w-3 rounded-t-full bg-[#f4c55b]/80" />
            <div className="flex items-center justify-center gap-0.5">
              <span className="h-2 w-0.5 rounded-[1px] bg-[#d4a037]/80" />
              <span className="h-2 w-0.5 rounded-[1px] bg-[#d4a037]/80" />
              <span className="h-2 w-0.5 rounded-[1px] bg-[#d4a037]/80" />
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

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 0:
        return (
          <HandbookPage0
            lanternMode={lanternMode}
            lanternColor={lanternColor}
            touchMode={touchMode}
            micActive={micActive}
            unlockBadges={unlockBadges}
            onToggleLanternMode={onToggleLanternMode}
            onSelectLanternColor={onSelectLanternColor}
            onToggleMic={onToggleMic}
          />
        );
      case 1:
        return (
          <HandbookPage1
            highlightedSectionId={highlightedSectionId}
            quickChatMacros={quickChatMacros}
          />
        );
      case 2:
        return <HandbookPage2 />;
      case 3:
        return <HandbookPage3 />;
      case 4:
        return <HandbookPage4 touchMode={touchMode} />;
      case 5:
        return (
          <HandbookPage5
            lanternMode={lanternMode}
            lanternColor={lanternColor}
            footstepSound={footstepSound}
            ambientVolume={ambientVolume}
            showCompass={showCompass}
            rules={rules}
            micActive={micActive}
            speakerEnabled={speakerEnabled}
            touchMode={touchMode}
            highlightedSectionId={highlightedSectionId}
            justResetSection={justResetSection}
            unlockBadges={unlockBadges}
            onToggleLanternMode={onToggleLanternMode}
            onSelectLanternColor={onSelectLanternColor}
            onChangeAmbientVolume={onChangeAmbientVolume}
            onSelectFootstepSound={onSelectFootstepSound}
            onToggleShowCompass={onToggleShowCompass}
            onChangeRules={onChangeRules}
            onToggleMic={onToggleMic}
            onToggleSpeaker={onToggleSpeaker}
            onResetLanternSettings={onResetLanternSettings}
            onResetAudioSettings={onResetAudioSettings}
            triggerSectionResetFeedback={triggerSectionResetFeedback}
          />
        );
      case 6:
        return (
          <HandbookPage6
            quickRefQuery={quickRefQuery}
            onQuickRefQueryChange={setQuickRefQuery}
            filteredMovementItems={filteredMovementItems}
            filteredEquipmentItems={filteredEquipmentItems}
            filteredCommsItems={filteredCommsItems}
            filteredMacros={filteredMacros}
            totalQuickRefMatches={totalQuickRefMatches}
          />
        );
      case 7:
        return <HandbookPage7 />;
      default:
        return null;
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
        <div className="flex items-center justify-between border-b border-[#d4a037]/35 bg-[#201810] px-4 py-2.5">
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
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#d4a037]/20 bg-[#1a130c] px-3 py-1.5 scrollbar-none">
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
        <div className="flex items-center justify-between gap-2 border-b border-[#d4a037]/20 bg-[#16100a] px-3 py-1.5">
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
            className="flex flex-col w-16 sm:w-44 shrink-0 border-r border-[#d4a037]/25 bg-[#18120b] p-1.5 sm:p-2 gap-1 overflow-y-auto"
          >
            <span className="hidden sm:block px-2 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#9c8d76]">
              Chapters
            </span>
            {chapterTabs.map((tab, idx) => {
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
          <Suspense
            fallback={
              <div className="flex min-h-[220px] items-center justify-center text-xs text-[#a39480]">
                Turning page...
              </div>
            }
          >
            {renderCurrentPage()}
          </Suspense>
            </div>
          </div>
        </div>

        {/* Grid-Based Page Thumbnails Bottom Bar */}
        {showThumbnails && (
          <div
            aria-label="Page thumbnails navigation"
            className="border-t border-[#d4a037]/25 bg-[#17110b] px-3 py-2"
          >
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {chapterTabs.map((tab, idx) => {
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
        <div className="flex items-center justify-between border-t border-[#d4a037]/30 bg-[#1e170f] px-4 py-2">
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
