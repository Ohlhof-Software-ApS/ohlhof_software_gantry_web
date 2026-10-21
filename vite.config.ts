import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Vite config: React, Tailwind and a dev proxy forwarding /room to gantry serve (GANTRY_URL or the serve default). */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/room': {
        target: process.env.GANTRY_URL || 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
})
