import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'fs'
import path from 'path'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Load env vars for the current mode (development / production)
  const env = loadEnv(mode, process.cwd(), '')
  const appTarget = (process.env.VITE_APP_TARGET || env.VITE_APP_TARGET || 'web').trim().toLowerCase()
  const validTargets = ['web', 'customer', 'provider', 'admin']
  if (!validTargets.includes(appTarget)) {
    throw new Error(`Invalid VITE_APP_TARGET="${appTarget}". Expected one of: ${validTargets.join(', ')}`)
  }
  const appPlatform = (process.env.VITE_APP_PLATFORM || env.VITE_APP_PLATFORM || 'web').trim().toLowerCase()
  const isNativeTarget = appPlatform === 'android'
  const isPwaEnabled = !isNativeTarget && appTarget !== 'admin'
  const outDir = appTarget === 'customer'
    ? 'dist-customer'
    : appTarget === 'provider'
      ? 'dist-provider'
      : appTarget === 'admin'
        ? 'dist-admin'
        : 'dist'

  const pwaManifestByTarget = {
    customer: {
      name: "Raj Electrical Services",
      short_name: "Raj Services",
      description: "Book certified electricians for home and commercial electrical repairs, installations, and maintenance.",
      id: "/",
      scope: "/",
      start_url: "/",
    },
    provider: {
      name: "Raj Electrical Partner",
      short_name: "Raj Partner",
      description: "Manage electrical service bookings, live tracking, and earnings as a Raj Electrical Partner.",
      id: "/",
      scope: "/",
      start_url: "/",
    },
    web: {
      name: "Raj Electrical Services",
      short_name: "Raj Services",
      description: "Book certified electricians for home and commercial electrical repairs, installations, and maintenance.",
      id: "/",
      scope: "/",
      start_url: "/",
    },
  }[appTarget] || {
    name: "Raj Electrical Services",
    short_name: "Raj Services",
    description: "Book certified electricians for home and commercial electrical repairs, installations, and maintenance.",
    id: "/",
    scope: "/",
    start_url: "/",
  }

  /**
   * Vite plugin: replaces %%VITE_*%% placeholders inside
   * public/firebase-messaging-sw.js with actual .env values.
   * Runs during both dev (configureServer) and build (generateBundle).
   */
  const swEnvPlugin = {
    name: 'sw-env-replace',

    // ── Dev server: intercept the SW file and return it with values injected ──
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url !== '/firebase-messaging-sw.js') return next()

        const swPath = path.resolve(__dirname, 'public/firebase-messaging-sw.js')
        let content = fs.readFileSync(swPath, 'utf-8')

        content = injectEnv(content, env)

        res.setHeader('Content-Type', 'application/javascript')
        res.setHeader('Service-Worker-Allowed', '/')
        res.end(content)
      })
    },

    // ── Build: rewrite the emitted dist/firebase-messaging-sw.js with values injected ──
    closeBundle() {
      const outSwPath = path.resolve(__dirname, outDir, 'firebase-messaging-sw.js')
      if (fs.existsSync(outSwPath)) {
        const content = fs.readFileSync(outSwPath, 'utf-8')
        fs.writeFileSync(outSwPath, injectEnv(content, env), 'utf-8')
      }
    }
  }

  return {
    define: {
      'import.meta.env.VITE_APP_TARGET': JSON.stringify(appTarget),
      'import.meta.env.VITE_APP_PLATFORM': JSON.stringify(appPlatform),
    },
    plugins: [
      react(),
      ...(isPwaEnabled ? [
        swEnvPlugin,
        VitePWA({
          registerType: 'prompt',
          manifestFilename: 'manifest.json',
          devOptions: {
            enabled: false,
            type: 'classic'
          },
          workbox: {
            cacheId: `rajelectrical-${appTarget}`,
            cleanupOutdatedCaches: true,
            globPatterns: ['**/*.{js,css,html,ico,png,svg,webp}'],
            globIgnores: ['**/vendor-csc-*.js', '**/vendor-emoji-*.js'],
            navigateFallbackDenylist: [/^\/api/, /^\/firebase-messaging-sw\.js$/, /^\/__\/auth\//],
            maximumFileSizeToCacheInBytes: 10 * 1024 * 1024
          },
          includeAssets: ['apple-touch-icon.png', 'masked-icon.svg'],
          manifest: {
            ...pwaManifestByTarget,
            display: "standalone",
            background_color: "#ffffff",
            theme_color: "#0D9488",
            orientation: "portrait",
            dir: "ltr",
            lang: "en-US",
            categories: ["business", "utilities"],
            icons: [
              {
                src: "/icon-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "any"
              },
              {
                src: "/icon-192.png",
                sizes: "192x192",
                type: "image/png",
                purpose: "maskable"
              },
              {
                src: "/icon-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "any"
              },
              {
                src: "/icon-512.png",
                sizes: "512x512",
                type: "image/png",
                purpose: "maskable"
              }
            ],
            shortcuts: [
              {
                name: "Book Service",
                short_name: "Book",
                description: "Book an electrical service",
                url: "/",
                icons: [{ src: "/icon-192.png", sizes: "192x192" }]
              }
            ],
            screenshots: [
              {
                src: "/icon-512.png",
                sizes: "512x512",
                type: "image/png",
                form_factor: "wide",
                label: "Raj Electrical Services Desktop"
              },
              {
                src: "/icon-512.png",
                sizes: "512x512",
                type: "image/png",
                form_factor: "narrow",
                label: "Raj Electrical Services Mobile"
              }
            ],
            launch_handler: {
              client_mode: ["navigate-new", "focus-existing"]
            },
            edge_side_panel: {
              preferred_width: 480
            }
          }
        })
      ] : [])
    ],

    server: {
      port: 5173,
      hmr: {
        protocol: 'ws',
        host: 'localhost',
        port: 5173
      },
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups'
      },
      proxy: {
        '/api': {
          target: 'https://service-tw5w.onrender.com',
          changeOrigin: true,
          secure: true,
        },
        '/socket.io': {
          target: 'https://service-tw5w.onrender.com',
          changeOrigin: true,
          secure: true,
          ws: true,
        },
      }
    },

    css: {
      postcss: './postcss.config.cjs'
    },
    esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : {},
    build: {
      outDir,
      emptyOutDir: true,
      chunkSizeWarningLimit: 1000,
      modulePreload: {
        polyfill: true
      },
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(id)) {
                return 'vendor-react-core';
              }
              if (/[\\/]node_modules[\\/](leaflet|react-leaflet|@react-leaflet)[\\/]/.test(id)) {
                return 'vendor-leaflet';
              }
              if (id.includes('firebase')) {
                return 'vendor-firebase';
              }
              if (id.includes('framer-motion')) {
                return 'vendor-framer-motion';
              }
              if (id.includes('react-datepicker') || id.includes('react-time-picker')) {
                return 'vendor-pickers';
              }
              if (id.includes('country-state-city')) {
                return 'vendor-csc';
              }
              if (id.includes('recharts')) {
                return 'vendor-recharts';
              }
              if (id.includes('swiper')) {
                return 'vendor-swiper';
              }
              if (id.includes('@turf')) {
                return 'vendor-turf';
              }
              if (id.includes('@sentry')) {
                return 'vendor-sentry';
              }
              if (id.includes('emoji-picker-react')) {
                return 'vendor-emoji';
              }
            }
          }
        }
      }
    }
  }
})

/**
 * Replace all %%VITE_KEY%% tokens in `content` with values from `env`.
 * Falls back to empty string if the var is not defined.
 */
function injectEnv(content, env) {
  return content.replace(/%%(\w+)%%/g, (_, key) => env[key] ?? '')
}