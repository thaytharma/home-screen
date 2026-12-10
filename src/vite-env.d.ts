/// <reference types="vite/client" />

/** The home data key, only in pnpm dev (from HOME_DATA_KEY in .env.local). Null in builds and tests. */
declare const __DEV_DATA_KEY__: string | null;
