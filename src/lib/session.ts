import { useCallback, useEffect, useState } from 'react';
import { type HomeConfig, isHomeConfig } from '../config';
import { readItem, writeItem } from './storage';
import { isVaultFile, unlock, unlockWithKey, type VaultFile } from './vault';

const KEY = 'key';

/** Data keys saved by the shared login at /login, for every app on the site (not prefixed). */
export const SHARED_KEYS = 'thay:keys';

/** The home key from the shared login, if any. */
export function readSharedKey(): string | null {
  try {
    const keys = JSON.parse(localStorage.getItem(SHARED_KEYS) || 'null') as { home?: unknown } | null;
    const key = keys ? keys.home : null;
    return typeof key === 'string' && key ? key : null;
  } catch {
    return null;
  }
}

function forgetSharedKeys() {
  try {
    localStorage.removeItem(SHARED_KEYS);
  } catch {
    // Nothing saved.
  }
}

/** The shared login for the whole site. It comes back to /hjem/ after login. */
export const LOGIN_HREF = `/login/?next=${encodeURIComponent(import.meta.env.BASE_URL)}`;

export type LoadVault = () => Promise<VaultFile>;

export const loadVaultFile: LoadVault = async () => {
  const res = await fetch(`${import.meta.env.BASE_URL}config.enc.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`config.enc.json: HTTP ${res.status}`);
  const file: unknown = await res.json();
  if (!isVaultFile(file)) throw new Error('config.enc.json has the wrong format');
  return file;
};

export type LoginResult = 'ok' | 'wrong' | 'error';
export type SessionState = 'checking' | 'out' | 'in';

async function open(file: VaultFile, key: string): Promise<HomeConfig> {
  const value = await unlockWithKey<unknown>(file, key);
  if (!isHomeConfig(value)) throw new Error('config has the wrong format');
  return value;
}

// One login per device, from the shared login at /login or the home password. The data key is kept in localStorage, so the iPad
// opens straight to the board after a reload or a restart.
export function useSession(loadVault: LoadVault = loadVaultFile) {
  const [config, setConfig] = useState<HomeConfig | null>(null);
  // The data key also opens the calendar file.
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<SessionState>(() => (readSharedKey() || readItem(KEY) ? 'checking' : 'out'));

  // Log in with the key from the shared login, else the key from the password login.
  useEffect(() => {
    const shared = readSharedKey();
    const own = readItem(KEY);
    if (!shared && !own) return;
    let active = true;
    // By name: the WebCrypto error is not always this window's DOMException class.
    const wrongKey = (e: unknown) => (e as { name?: unknown } | null)?.name === 'OperationError';
    loadVault()
      .then(async (file) => {
        if (shared) {
          try {
            return { value: await open(file, shared), key: shared };
          } catch (e) {
            // Only forget a key when it no longer opens the file, not when offline.
            if (!wrongKey(e)) throw e;
            forgetSharedKeys();
            if (!own) throw e;
          }
        }
        const key = own as string;
        try {
          return { value: await open(file, key), key };
        } catch (e) {
          if (wrongKey(e)) writeItem(KEY, null);
          throw e;
        }
      })
      .then(({ value, key }) => {
        if (!active) return;
        setConfig(value);
        setKey(key);
        setState('in');
      })
      .catch(() => {
        if (!active) return;
        const saved = readSharedKey() || readItem(KEY);
        setState(saved ? 'checking' : 'out');
        if (saved) setTimeout(() => location.reload(), 60_000);
      });
    return () => {
      active = false;
    };
  }, [loadVault]);

  const login = useCallback(
    async (password: string): Promise<LoginResult> => {
      let file: VaultFile;
      try {
        file = await loadVault();
      } catch {
        return 'error';
      }
      try {
        const { key } = await unlock<unknown>(file, password);
        const value = await open(file, key);
        writeItem(KEY, key);
        setConfig(value);
        setKey(key);
        setState('in');
        return 'ok';
      } catch {
        return 'wrong';
      }
    },
    [loadVault],
  );

  // Logs out of every app on the site, like the shared login page does.
  const logout = useCallback(() => {
    writeItem(KEY, null);
    forgetSharedKeys();
    setConfig(null);
    setKey(null);
    setState('out');
  }, []);

  return { config, key, state, login, logout };
}
