import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const rootDir = import.meta.dirname;
const packageJson = JSON.parse(
  fs.readFileSync(path.resolve(rootDir, 'package.json'), 'utf8'),
) as {version: string};

/**
 * Document-level copy of the policy served by public/_headers. Capacitor's
 * packaged-asset server does not send the Worker's HTTP headers, so the
 * Android WebView needs the policy in index.html too. Keep both lists in sync;
 * `frame-ancestors` is omitted because meta CSP ignores it. The Worker origins
 * are explicit because the Android app runs from https://localhost.
 */
const APP_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' https://cloudflareinsights.com https://play.lantern-maze.workers.dev wss://play.lantern-maze.workers.dev",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ');

// Unique per build so every deploy can be detected even when the commit is the same.
const buildId =
  process.env.BUILD_ID ||
  `${(process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || 'local').slice(0, 7)}-${Date.now().toString(36)}`;
const builtAt = new Date().toISOString();

export default defineConfig(() => {
  return {
    define: {
      __BUILD_ID__: JSON.stringify(buildId),
      __APP_VERSION__: JSON.stringify(packageJson.version),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['apple-touch-icon.png', 'icon.svg', 'offline.html'],
        manifest: {
          id: '/',
          name: 'Lantern Maze',
          short_name: 'Lantern Maze',
          description:
            'Explore 30 distinct open-air 3D mazes in solo campaign, Daily and Weekly challenges, or cooperative 4-player squads.',
          theme_color: '#0e1014',
          background_color: '#0e1014',
          display: 'fullscreen',
          display_override: ['fullscreen', 'standalone'],
          orientation: 'landscape',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          // Never precache index.html: the page shell must come from the network
          // so a deploy always points at the newest hashed JS/CSS bundle.
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: ({request}) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                cacheName: 'lantern-pages-v1',
                networkTimeoutSeconds: 4,
                expiration: {maxEntries: 8},
                cacheableResponse: {statuses: [0, 200]},
                // A brand-new visitor with no connection still gets a friendly
                // offline page instead of the browser's error screen.
                precacheFallback: {fallbackURL: 'offline.html'},
              },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
      // Writes a tiny no-store version manifest used by the client update watcher.
      {
        name: 'emit-version-json',
        apply: 'build',
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify(
              {version: packageJson.version, buildId, builtAt},
              null,
              2,
            ),
          });
        },
      },
      // Adds the CSP to the built HTML as well (see APP_CSP): the Android
      // WebView never receives public/_headers, which only the Worker serves.
      {
        name: 'inject-app-csp-meta',
        apply: 'build',
        transformIndexHtml(html: string) {
          return html.replace(
            '<meta charset="UTF-8" />',
            `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${APP_CSP}" />`,
          );
        },
      },
      // The Cloudflare Web Analytics beacon rejects localhost origins (CORS),
      // which fills the dev console with errors. Keep it in production builds
      // only; the production CSP already allow-lists it.
      {
        name: 'strip-cloudflare-beacon-in-dev',
        apply: 'serve',
        transformIndexHtml(html: string) {
          return html.replace(/\s*<!-- Cloudflare Web Analytics:[\s\S]*?<\/script>/, '');
        },
      },
      // Copies src/assets into dist/ so root-relative asset URLs resolve in production.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          // Keep large, rarely changing vendor code in its own long-lived chunks
          // so a game-logic update does not re-download Three.js or React.
          manualChunks(id: string) {
            const path = id.replace(/\\/g, '/');
            if (path.includes('/node_modules/three/')) return 'three';
            if (
              path.includes('/node_modules/react/') ||
              path.includes('/node_modules/react-dom/') ||
              path.includes('/node_modules/scheduler/')
            ) {
              return 'react';
            }
            if (path.includes('/node_modules/lucide-react/')) return 'icons';
            if (
              path.includes('/node_modules/motion/') ||
              path.includes('/node_modules/framer-motion/')
            ) {
              return 'motion';
            }
            return undefined;
          },
        },
      },
    },
  };
});
