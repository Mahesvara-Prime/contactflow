import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Proxy vers l’API Nest (Hunter.io). */
const apiProxy = {
  target: 'http://127.0.0.1:3000',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/api/, ''),
  timeout: 120_000,
  proxyTimeout: 120_000,
} as const

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': apiProxy,
    },
  },
  preview: {
    proxy: {
      '/api': apiProxy,
    },
  },
})
