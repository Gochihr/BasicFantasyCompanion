import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build works on GitHub Pages (served from /BasicFantasyCompanion/).
  base: './',
  server: { port: 5173 },
  // The bestiary data (~1.6 MB) is its own lazy-loaded chunk on purpose.
  build: { chunkSizeWarningLimit: 2000 },
});
