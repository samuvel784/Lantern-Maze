import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { notifyServiceWorkerUpdate } from './utils/appUpdate.ts';
import { isNativeApp } from './utils/platform.ts';

// The Android app serves its assets from the packaged bundle, so the PWA
// service worker is redundant there and can only risk stale-asset confusion.
if (!isNativeApp() && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    // When a new service worker activates and takes control of an already-open
    // page, announce the update instead of reloading mid-match. App.tsx applies
    // it automatically on safe screens or shows the Refresh banner in-game.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      notifyServiceWorkerUpdate();
    });
    registerSW({
      immediate: true,
    });
  } else {
    // Development must never register the production service worker: it would
    // cache hashed production assets and serve a stale bundle on the dev origin.
    // Clean up any worker/cache left behind by an earlier production or preview
    // build so the next load is guaranteed fresh.
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .catch(() => {});
    if (typeof caches !== 'undefined') {
      void caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => {});
    }
  }
}

createRoot(document.getElementById('root')!).render(<App />);
