import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  publicDir: false,
  resolve: { alias: { '@loader': resolve('resources/loader/src'), '@renderer': resolve('resources/renderer/src') } },
  build: {
    target: 'es2020',
    lib: { entry: 'pro/modules/content-lock/loader/runtime.ts', name: 'wconvertContentLock', formats: ['iife'], fileName: () => 'content-lock.js' },
    outDir: 'pro/modules/content-lock/public',
    emptyOutDir: true,
    minify: 'terser',
    terserOptions: { compress: { passes: 3 } },
  },
});
