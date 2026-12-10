import { useCallback, useEffect, useState } from 'react';
import { type HomeConfig, isHomeConfig } from '../config';
import { readItem, writeItem } from './storage';
import { isVaultFile, unlock, unlockWithKey, type VaultFile } from './vault';

const KEY = 'key';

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

// One login per device. The data key is kept in localStorage, so the iPad
// opens straight to the board after a reload or a restart.
export function useSession(loadVault: LoadVault = loadVaultFile) {
  const [config, setConfig] = useState<HomeConfig | null>(null);
  // The data key also opens the calendar file.
  const [key, setKey] = useState<string | null>(null);
  const [state, setState] = useState<SessionState>(() => (readItem(KEY) ? 'checking' : 'out'));

  useEffect(() => {
    const key = readItem(KEY);
    if (!key) return;
    let active = true;
    loadVault()
      .then((file) => open(file, key))
      .then((value) => {
        if (!active) return;
        setConfig(value);
        setKey(key);
        setState('in');
      })
      .catch((e: unknown) => {
        if (!active) return;
        // Only forget the key when it no longer opens the file, not when offline.
        if (e instanceof DOMException && e.name === 'OperationError') writeItem(KEY, null);
        setState(readItem(KEY) ? 'checking' : 'out');
        if (readItem(KEY)) setTimeout(() => location.reload(), 60_000);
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

  const logout = useCallback(() => {
    writeItem(KEY, null);
    setConfig(null);
    setKey(null);
    setState('out');
  }, []);

  return { config, key, state, login, logout };
}
