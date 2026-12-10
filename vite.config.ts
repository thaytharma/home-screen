/// <reference types="vitest" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Served by thay-web under /buss/. An absolute base keeps asset URLs working
// with or without a trailing slash in the visitor's URL.
export default defineConfig({
  plugins: [react()],
  base: '/buss/',
  build: { outDir: 'build' },
  server: { port: 3002, open: '/buss/' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
});
