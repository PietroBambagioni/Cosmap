import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const backend = process.env.WORLDMAP_BACKEND ?? 'http://127.0.0.1:8765'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': backend },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
