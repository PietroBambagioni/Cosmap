// The read-only viewer, built into one self-contained HTML file (scripts, styles and fonts inlined)
// that the backend fills with a project and that opens from file:// without a server.
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: 'dist-viewer',
    emptyOutDir: true,
    rollupOptions: { input: 'viewer.html' },
  },
})
