import { defineConfig } from 'vite';

/**
 * Dev server and GitHub Pages static demo site configuration.
 * Uses relative asset paths (`base: './'`) so the built demo works seamlessly
 * on `https://<user>.github.io/thinking-mind-anime/`, custom domains, and local preview.
 */
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    sourcemap: false,
  },
});
