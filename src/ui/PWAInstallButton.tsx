import {
  Check,
  Copy,
  Download,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GAME_VERSION } from '../legal/legalContent.ts';
import { copyText } from '../utils/clipboard.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    install,
  };
}

interface PWAInstallButtonProps {
  variant?: 'header' | 'settings';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const copiedLinkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    // A freshly opened sheet must not show a stale "copied" or error state from
    // a previous visit that was closed before its timer finished.
    setCopiedLink(false);
    setDownloadError(null);
    const previousFocus = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const dialog = document.getElementById('pwa-install-dialog');
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
      previousFocus?.focus?.();
    };
  }, [modalOpen]);

  if (isInstalled && variant === 'header') {
    return null;
  }

  const appUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : 'http://localhost:3000/';
  const apkFilename = `lantern-maze-${GAME_VERSION}.apk`;
  const apkDownloadName = `Lantern-Maze-${GAME_VERSION}.apk`;

  const handleCopyUrl = async () => {
    setDownloadError(null);
    if (await copyText(appUrl)) {
      setCopiedLink(true);
      if (copiedLinkTimerRef.current !== null) window.clearTimeout(copiedLinkTimerRef.current);
      copiedLinkTimerRef.current = window.setTimeout(() => {
        setCopiedLink(false);
        copiedLinkTimerRef.current = null;
      }, 1800);
    } else {
      setDownloadError('Unable to copy the link. Open the game address and copy it manually.');
    }
  };

  const handleShareUrl = async () => {
    if (!navigator.share) {
      await handleCopyUrl();
      return;
    }
    try {
      await navigator.share({
        title: 'Lantern Maze',
        text: 'Install Lantern Maze on your phone or play in fullscreen landscape.',
        url: appUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const triggerInstallAction = async () => {
    setDownloadError(null);
    const ok = await install();
    if (ok) {
      setModalOpen(false);
    }
  };

  return (
    <>
      {variant === 'settings' ? (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#d4a037]/50 bg-[#d4a037]/20 px-3 py-1.5 text-xs font-semibold text-[#f4c55b] hover:bg-[#d4a037]/30 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>Install App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          title="Install Lantern Maze on your device"
          className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#d4a037]/45 bg-[#12151c]/90 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-[#f4c55b] transition-colors hover:border-[#d4a037] whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <span className="hidden sm:inline">Install App</span>
          <span className="sm:hidden">Install</span>
        </button>
      )}

      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setModalOpen(false)}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#06070a]/85 p-4 backdrop-blur-sm"
          >
            <div
              id="pwa-install-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Download and install the game"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-[#d4a037]/40 bg-[#12151d] p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d4a037]/45 bg-[#1a1d26] text-[#f4c55b]">
                    <Smartphone className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#f2ece1]">
                      Download &amp; Install Game
                    </h3>
                    <p className="text-xs text-[#9ca3af]">
                      Play fullscreen on Android, iOS, or desktop
                    </p>
                  </div>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close download modal"
                  className="rounded-lg p-1.5 text-[#9ca3af] hover:bg-white/5 hover:text-[#f2ece1]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Option 1: Direct Device Install (Android WebAPK / iOS Home Screen / Desktop) */}
              {downloadError && (
                <p
                  role="alert"
                  className="rounded-lg border border-[#f97316]/40 bg-[#1f120a] px-3 py-2 text-[11px] leading-relaxed text-[#fdba74]"
                >
                  {downloadError}
                </p>
              )}
              <div className="rounded-xl border border-white/10 bg-[#0d1016] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#f2ece1]">
                    {isIOS
                      ? 'iPhone / iPad Fullscreen Install'
                      : 'Direct Android WebAPK & Device Install'}
                  </span>
                  {isInstalled && (
                    <span className="text-[11px] font-semibold text-[#4ad295]">Installed</span>
                  )}
                </div>

                {isInstallable ? (
                  <>
                    <p className="text-[11px] leading-relaxed text-[#c6c1b8]">
                      Install Lantern Maze directly to your home screen as a standalone fullscreen app with offline support.
                    </p>
                    <button
                      type="button"
                      onClick={() => void triggerInstallAction()}
                      className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#d4a037] px-4 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
                    >
                      <Download className="h-4 w-4" />
                      <span>{isAndroid ? 'Install Android App (WebAPK)' : 'Install App Now'}</span>
                    </button>
                  </>
                ) : isIOS ? (
                  <p className="text-[11px] leading-relaxed text-[#c6c1b8]">
                    1. Tap <strong>Share</strong> in Safari&apos;s toolbar.
                    <br />
                    2. Select <strong>Add to Home Screen</strong> to launch Lantern Maze fullscreen in landscape.
                  </p>
                ) : (
                  <>
                    <p className="text-[11px] leading-relaxed text-[#c6c1b8]">
                      On Android Chrome, open this game link directly (outside preview frames) and tap{' '}
                      <strong>Menu (⋮) → Install app</strong> to install the Android WebAPK onto your device.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl()}
                        className="flex flex-1 min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#151821] px-3 py-1.5 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/50"
                      >
                        {copiedLink ? (
                          <Check className="h-3.5 w-3.5 text-[#4ad295]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 text-[#d4a037]" />
                        )}
                        <span>{copiedLink ? 'Link Copied' : 'Copy Game Link'}</span>
                      </button>
                      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                        <button
                          type="button"
                          onClick={() => void handleShareUrl()}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#151821] px-3 py-1.5 text-xs font-medium text-[#f2ece1] hover:border-[#d4a037]/50"
                        >
                          <Share2 className="h-3.5 w-3.5 text-[#d4a037]" />
                          <span>Share</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Option 2: Direct APK download for Android phones and tablets */}
              <div className="rounded-xl border border-[#d4a037]/30 bg-[#0d1016] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#f2ece1]">
                    Android APK File
                  </span>
                  <span className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#9ca3af]">
                    v{GAME_VERSION} · Android 8.0+
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-[#c6c1b8]">
                  Download the signed Lantern Maze app file directly and install it on your
                  Android phone or tablet.
                </p>
                <a
                  href={`/downloads/${apkFilename}`}
                  download={apkDownloadName}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#d4a037] px-4 py-2 text-xs font-bold text-[#0e1014] hover:bg-[#e2b046]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download this game (APK)</span>
                </a>
                <p className="text-[11px] leading-relaxed text-[#9ca3af]">
                  After the download finishes, open the file and allow{' '}
                  <strong>Install unknown apps</strong> for your browser if Android asks, then tap{' '}
                  <strong>Install</strong>.
                </p>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
