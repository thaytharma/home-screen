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
  server: { port: 3002, open: '/hjem/' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
});
