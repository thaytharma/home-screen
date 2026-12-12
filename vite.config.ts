/// <reference types="vitest" />
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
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

// The shared login (/login/) and the settings page (/innstillinger/) live in thay-web. Serve them
// from the thay-web checkout next to this repo, so they work locally as they do live.
const THAY_WEB = join(import.meta.dirname, '../thay-web/public');
const SHARED_PAGES = ['login', 'innstillinger'];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.js': 'text/javascript',
};
function sharedLogin(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const [path] = (req.url ?? '/').split('?');
  const page = SHARED_PAGES.find((p) => path === `/${p}` || path.startsWith(`/${p}/`));
  if (!page) return next();
  if (path === `/${page}`) {
    res.statusCode = 301;
    res.setHeader('Location', req.url?.replace(`/${page}`, `/${page}/`) ?? `/${page}/`);
    res.end();
    return;
  }
  const dir = join(THAY_WEB, page);
  const rel = normalize(decodeURIComponent(path.slice(page.length + 2)) || 'index.html');
  const file = join(dir, rel);
  if (rel.startsWith('..') || !existsSync(file)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`/${page}/ lives in thay-web. Clone it next to this repo: ${dir}`);
    return;
  }
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.end(readFileSync(file));
}

const baseRedirect: Plugin = {
  name: 'base-redirect',
  configureServer: (server) => {
    server.middlewares.use(redirectToBase);
    server.middlewares.use(sharedLogin);
  },
  configurePreviewServer: (server) => {
    server.middlewares.use(redirectToBase);
    server.middlewares.use(sharedLogin);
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
  server: {
    port: 4173,
    strictPort: true,
    open: '/hjem/',
    // The trip list lives on the live site (built by personal-trips).
    proxy: {
      '/trips/trips.json': { target: 'https://tharmapalan.com', changeOrigin: true },
      // Calendar edits go to the live function (thay-web functions/calendar.js).
      '/api/calendar': { target: 'https://tharmapalan.com', changeOrigin: true },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
  },
}));
