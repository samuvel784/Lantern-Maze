import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor shell around the same Vite/React/Three.js game.
 *
 * - `webDir` is the normal production build output (`npm run build`), not a
 *   second app: `src/`, `shared/` and `public/` stay shared with the browser.
 * - There is deliberately no `server.url`: the Android app always loads the
 *   packaged assets, never the hosted website.
 * - `androidScheme` is part of the WebView storage origin. Keep it at "https"
 *   forever: changing it later would make existing on-device progress
 *   (localStorage) invisible to the app.
 */
const config: CapacitorConfig = {
  appId: 'com.vurka.lanternmaze',
  appName: 'Lantern Maze',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    // The game only talks to the deployed Worker over HTTPS/WSS.
    allowMixedContent: false,
  },
};

export default config;
