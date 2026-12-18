import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const devApiTarget = env.VITE_DEV_API_TARGET || 'http://localhost:8000'
  const internalProxySecret = env.INTERNAL_PROXY_SECRET || 'dev-local-proxy-secret'

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'icons/favicon-32.png', 'icons/apple-touch-icon.png', 'logo.png', 'fonts/*.woff2'],
        workbox: {
          importScripts: ['/push-sw.js'],
          navigateFallbackDenylist: [/^\/api\//, /^\/admin\//],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
          ],
        },
        manifest: {
          name: 'U-Trade',
          short_name: 'U-Trade',
          description: 'Reservas y ventas estudiantiles en campus con entrega presencial vía QR.',
          lang: 'es',
          // Mismo verde del fondo del logo: la pantalla de arranque no muestra blanco.
          theme_color: '#105540',
          background_color: '#105540',
          display: 'standalone',
          start_url: '/',
          // Fondo verde de borde a borde (sin esquinas blancas). "any" y "maskable" van en entradas
          // separadas para que Android use la versión con zona segura al recortar el ícono.
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-maskable-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
      }),
    ],
    server: {
      proxy: {
        '/api': {
          target: devApiTarget,
          changeOrigin: true,
          headers: {
            'X-Internal-Proxy-Secret': internalProxySecret,
            'X-Client-IP': '127.0.0.1',
          },
        },
      },
    },
  }
})
