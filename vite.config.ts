/// <reference types="vitest" />
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// The wall iPad (iPad Air 1) is stuck on iOS 12, so build for Safari 12.
// Newer syntax such as ?? and ?. stops the whole script there.
// Served by thay-web under /hjem/. An absolute base keeps asset URLs working
// with or without a trailing slash in the visitor's URL.
const BASE = '/hjem/';

// Vite only serves under the base, so "/" and "/hjem" show a "did you mean /hjem/?"
// page. Send them to /hjem/ instead, like thay-web does live (301 /hjem → /hjem/).
function redirectToBase(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const [path, query] = (req.url ?? '/').split('?');
  if (path === '/' || path === BASE.slice(0, -1)) {
    res.statusCode = 301;
    res.setHeader('Location', `${BASE}${query ? `?${query}` : ''}`);
    res.end();
    return;
  }
  next();
}

const baseRedirect: Plugin = {
  name: 'base-redirect',
  configureServer: (server) => {
    server.middlewares.use(redirectToBase);
  },
  configurePreviewServer: (server) => {
    server.middlewares.use(redirectToBase);
  },
};

// pnpm dev logs in with the data key from .env.local. Builds and tests never get it.
function devDataKey(): string | null {
  if (!existsSync('.env.local')) return null;
  const line = readFileSync('.env.local', 'utf8')
    .split('\n')
    .find((l) => l.startsWith('HOME_DATA_KEY='));
  return line ? line.slice('HOME_DATA_KEY='.length).trim() || null : null;
}

export default defineConfig(({ command, mode }) => ({
  define: {
    __DEV_DATA_KEY__: JSON.stringify(command === 'serve' && mode === 'development' ? devDataKey() : null),
  },
  plugins: [react(), baseRedirect],
  base: BASE,
  build: { outDir: 'build', target: ['es2017', 'safari12'], cssTarget: ['safari12'] },
  // Local work: pnpm dev serves on the same port as the preview, with hot reload,
  // so a saved change shows at http://localhost:4173/hjem/ without a refresh.
  server: { port: 4173, strictPort: true, open: '/hjem/' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
}));
