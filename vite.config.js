import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// The admin lives under /admin/ (in production the backend serves it there; the dev server uses the same path:
// http://localhost:5174/admin/). The browser only ever talks to this origin: /api and locally stored /uploads images
// are proxied to the backend at VITE_DEV_API (default http://localhost:4000).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_') // process.env wins over .env files
  const target = String(env.VITE_DEV_API || 'http://localhost:4000').replace(/\/+$/, '')
  return {
    // Served by the backend under /admin/; deployed on its own domain (Vercel sets VERCEL=1) it lives at the root.
    base: env.VITE_BASE || (process.env.VERCEL ? '/' : '/admin/'),
    plugins: [react()],
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        '/api': { target, changeOrigin: true },
        '/uploads': { target, changeOrigin: true },
      },
    },
    preview: { port: 5174 },
    build: { sourcemap: false, chunkSizeWarningLimit: 700 },
    test: { environment: 'node', include: ['src/**/*.test.js'] },
  }
})
