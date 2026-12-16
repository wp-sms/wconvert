import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  define: { __WCONVERT_VISITOR__: 'true' },
  resolve: { alias: { '@loader': resolve('resources/loader/src'), '@renderer': resolve('resources/renderer/src') } },
  build: {
    target: 'es2020',
    lib: { entry: 'pro/modules/journeys/loader/runtime.ts', name: 'wconvertJourneys', formats: ['iife'], fileName: () => 'journeys.js' },
    outDir: 'pro/modules/journeys/public',
    emptyOutDir: true,
    minify: 'terser',
    terserOptions: { compress: { passes: 3 } },
  },
});
