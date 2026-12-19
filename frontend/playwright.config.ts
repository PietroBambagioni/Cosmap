import { defineConfig, devices } from '@playwright/test'

const BACKEND_PORT = 8766
const FRONTEND_PORT = 5174
// the timing check measures the production build, the one `uv run worldmap` serves
const FRONTEND = process.env.WORLDMAP_PERF
  ? `npx vite build --outDir dist-perf --emptyOutDir --logLevel error && npx vite preview --outDir dist-perf`
  : 'npx vite'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${FRONTEND_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 900 } } }],
  webServer: [
    {
      // a fresh database and a fresh viewer template for every run
      command: `rm -f test-results/e2e.db* && mkdir -p test-results && npx vite build --config vite.viewer.config.ts --logLevel error && cd ../backend && uv run worldmap`,
      env: {
        WORLDMAP_PORT: String(BACKEND_PORT),
        WORLDMAP_DB: `${process.cwd()}/test-results/e2e.db`,
        WORLDMAP_STATIC_DIR: '/nonexistent',
        WORLDMAP_VIEWER_TEMPLATE: `${process.cwd()}/dist-viewer/viewer.html`,
      },
      url: `http://127.0.0.1:${BACKEND_PORT}/api/projects`,
      reuseExistingServer: false,
    },
    {
      command: `${FRONTEND} --host 127.0.0.1 --port ${FRONTEND_PORT} --strictPort`,
      env: { WORLDMAP_BACKEND: `http://127.0.0.1:${BACKEND_PORT}` },
      url: `http://127.0.0.1:${FRONTEND_PORT}`,
      reuseExistingServer: false,
    },
  ],
})
