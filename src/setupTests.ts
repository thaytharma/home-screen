// jest-dom adds custom matchers for asserting on DOM nodes (e.g. toBeInTheDocument).
import '@testing-library/jest-dom/vitest';

// Node 26 has its own localStorage global, which is undefined without a file and
// hides the one from jsdom. Give the tests a simple in-memory one.
if (typeof globalThis.localStorage?.clear !== 'function') {
  const items = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key);
    },
    setItem: (key, value) => {
      items.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
}
