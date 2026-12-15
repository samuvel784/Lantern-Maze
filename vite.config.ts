import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  // Optional free Cloudflare Web Analytics: set VITE_CF_ANALYTICS_TOKEN at build time to enable the beacon.
  const analyticsToken = (loadEnv(mode, process.cwd(), '').VITE_CF_ANALYTICS_TOKEN ?? '')
    .trim()
    .replace(/[^A-Za-z0-9]/g, '');
  return {
    plugins: [
      react(),
      {
        name: 'cloudflare-web-analytics',
        transformIndexHtml(html: string) {
          if (!analyticsToken) return html;
          const beacon = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${analyticsToken}"}'></script>`;
          return html.replace('</body>', `${beacon}\n  </body>`);
        },
      },
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: '/',
          name: 'Lantern Maze',
          short_name: 'Lantern Maze',
          description:
            'Explore 30 distinct open-air 3D mazes in solo campaign, free play, or cooperative 4-player squads.',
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
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallbackDenylist: [/^\/api/, /^\/ws/, /^\/health/],
        },
        devOptions: { enabled: false },
      }),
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
