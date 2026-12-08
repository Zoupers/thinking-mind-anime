import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

/**
 * Library bundle configuration for publishing `thinking-mind-anime` to npm.
 * Outputs clean ESM (`dist/index.js`), CJS (`dist/index.cjs`), and TypeScript
 * declarations (`dist/index.d.ts`), keeping `three` external as a peerDependency.
 */
export default defineConfig({
  plugins: [
    dts({
      tsconfigPath: './tsconfig.lib.json',
      entryRoot: 'src',
      outDir: 'dist',
      rollupTypes: true,
      insertTypesEntry: true,
    }),
  ],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'ThinkingMindAnime',
      formats: ['es', 'cjs'],
      fileName: (format) => (format === 'es' ? 'index.js' : 'index.cjs'),
    },
    rollupOptions: {
      external: (id) => id === 'three' || id.startsWith('three/'),
      output: {
        globals: {
          three: 'THREE',
        },
      },
    },
  },
});
