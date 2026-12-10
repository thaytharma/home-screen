/// <reference types="vitest" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The wall iPad (iPad Air 1) is stuck on iOS 12, so build for Safari 12.
// Newer syntax such as ?? and ?. stops the whole script there.
// Served by thay-web under /hjem/. An absolute base keeps asset URLs working
// with or without a trailing slash in the visitor's URL.
export default defineConfig({
  plugins: [react()],
  base: '/hjem/',
  build: { outDir: 'build', target: ['es2017', 'safari12'], cssTarget: ['safari12'] },
  // Local work: pnpm dev serves on the same port as the preview, with hot reload,
  // so a saved change shows at http://localhost:4173/hjem/ without a refresh.
  server: { port: 4173, strictPort: true, open: '/hjem/' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
});
