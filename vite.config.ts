import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const isGitHubActions = Boolean(
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.GITHUB_ACTIONS
);
const base = isGitHubActions ? '/lumio-math/' : '/';

export default defineConfig({
  base,
  // Local Excel database server (npm run excel-server) — dev/preview only.
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
  preview: {
    proxy: {
      '/api': 'http://127.0.0.1:3001',
    },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'LUMIO - แอปเรียนรู้คณิตศาสตร์',
        short_name: 'LUMIO',
        description: 'แอปพลิเคชันส่งเสริมการเรียนรู้คณิตศาสตร์สำหรับนักเรียน ครู และโรงเรียน',
        theme_color: '#1e3a8a',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'any',
        start_url: base,
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        cleanupOutdatedCaches: true,
        // Never intercept API, Supabase Auth, REST, Storage signed URLs, or Edge Functions.
        navigateFallbackDenylist: [/^\/api\//, /^\/rest\//, /^\/auth\//, /^\/functions\//, /^\/storage\//],
        runtimeCaching: [
          {
            // Supabase API / Auth / Edge Functions / Private Storage — STRICTLY NetworkOnly (no PII or answer caching!)
            urlPattern: ({ url }) =>
              url.hostname.endsWith('.supabase.co') ||
              url.pathname.startsWith('/api/') ||
              url.pathname.startsWith('/rest/v1/') ||
              url.pathname.startsWith('/auth/v1/') ||
              url.pathname.startsWith('/functions/v1/') ||
              url.pathname.startsWith('/storage/v1/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
});
