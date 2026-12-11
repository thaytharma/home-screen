// Encryption for the home screen config, with WebCrypto only, so the same code
// runs in the browser and in Node (the encrypt script). The data is encrypted
// with a random 256-bit data key. The shared login at /login gives that key to
// Thay and Gabbie. Password slots are optional; the published file has none,
// so nobody can try passwords against it offline.
// PBKDF2-SHA256 turns the password into an AES-GCM key. The file is public,
// so anyone can try passwords offline: short passwords only stop casual visitors.

export interface VaultSlot {
  salt: string;
  iv: string;
  /** The data key, encrypted with a key from one password. */
  key: string;
}

/**
 * The data is encrypted once with a random data key. Each password has a slot
 * that holds the data key, encrypted with a key derived from that password.
 */
export interface VaultFile {
  v: 2;
  iterations: number;
  slots: VaultSlot[];
  iv: string;
  data: string;
}

const ITERATIONS = 600_000;

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const text = atob(value);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

async function passwordKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// The same key decrypts the calendar every 10 minutes: import it once.
const imported = new Map<string, Promise<CryptoKey>>();

function dataKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const id = toBase64(raw);
  let key = imported.get(id);
  if (!key) {
    key = crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    key.catch(() => imported.delete(id));
    imported.set(id, key);
  }
  return key;
}

/** Raw data key, base64. We keep it on the device so you only log in once. */
export type StoredKey = string;

/**
 * Pass the data key of the current file to keep it: then devices that are
 * logged in stay logged in after we encrypt new details.
 */
export async function encrypt(
  value: unknown,
  passwords: string[],
  { iterations = ITERATIONS, key: keepKey }: { iterations?: number; key?: StoredKey } = {},
): Promise<VaultFile> {
  if (passwords.length === 0 && !keepKey) throw new Error('Give a data key or at least one password.');
  const raw = keepKey ? fromBase64(keepKey) : randomBytes(32);
  const slots = await Promise.all(
    passwords.map(async (password) => {
      const salt = randomBytes(16);
      const iv = randomBytes(12);
      const wrap = await passwordKey(password, salt, iterations);
      const key = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrap, raw));
      return { salt: toBase64(salt), iv: toBase64(iv), key: toBase64(key) };
    }),
  );
  const iv = randomBytes(12);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await dataKey(raw), plain));
  return { v: 2, iterations, slots, iv: toBase64(iv), data: toBase64(data) };
}

async function openSlot(slot: VaultSlot, password: string, iterations: number): Promise<Uint8Array<ArrayBuffer>> {
  const wrap = await passwordKey(password, fromBase64(slot.salt), iterations);
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(slot.iv) }, wrap, fromBase64(slot.key));
  return new Uint8Array(raw);
}

/** Decrypts with a key from an earlier login. Throws if the data key changed. */
export async function unlockWithKey<T>(file: VaultFile, stored: StoredKey): Promise<T> {
  const key = await dataKey(fromBase64(stored));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.iv) }, key, fromBase64(file.data));
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

/** The first promise that resolves, like Promise.any (not in Safari 12, the wall iPad). */
function firstOk<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise((resolve, reject) => {
    let left = promises.length;
    if (left === 0) reject(new Error('Wrong password'));
    for (const p of promises) {
      p.then(resolve, () => {
        left -= 1;
        if (left === 0) reject(new Error('Wrong password'));
      });
    }
  });
}

/** Decrypts with any of the passwords. Throws on a wrong password. */
export async function unlock<T>(file: VaultFile, password: string): Promise<{ value: T; key: StoredKey }> {
  const raw = await firstOk(file.slots.map((slot) => openSlot(slot, password, file.iterations)));
  const key = toBase64(raw);
  return { value: await unlockWithKey<T>(file, key), key };
}

export function isVaultFile(value: unknown): value is VaultFile {
  const file = value as Partial<VaultFile> | null;
  return (
    typeof file === 'object' &&
    file !== null &&
    file.v === 2 &&
    typeof file.iterations === 'number' &&
    Array.isArray(file.slots) &&
    file.slots.every((s) => typeof s?.salt === 'string' && typeof s.iv === 'string' && typeof s.key === 'string') &&
    typeof file.iv === 'string' &&
    typeof file.data === 'string'
  );
}

/**
 * Data sealed straight with the data key, with no password slots. The
 * calendar job in CI has the key as a secret; the browser has it from login.
 */
export interface SealedFile {
  v: 'key';
  iv: string;
  data: string;
}

export async function seal(value: unknown, stored: StoredKey): Promise<SealedFile> {
  const iv = randomBytes(12);
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const key = await dataKey(fromBase64(stored));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { v: 'key', iv: toBase64(iv), data: toBase64(data) };
}

// The polls fetch the same sealed files again and again: decrypt and parse each one only once.
// A new seal always has a new random iv, so key + iv names the content.
const opened = new Map<string, Promise<unknown>>();
const OPENED_MAX = 4;

export function unseal<T>(file: SealedFile, stored: StoredKey): Promise<T> {
  const id = `${stored}|${file.iv}`;
  const known = opened.get(id);
  if (known) return known as Promise<T>;
  const value = (async () => {
    const key = await dataKey(fromBase64(stored));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(file.iv) }, key, fromBase64(file.data));
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  })();
  opened.set(id, value);
  // Oldest first: a Map keeps the order it was filled in.
  if (opened.size > OPENED_MAX) opened.delete(opened.keys().next().value as string);
  value.catch(() => opened.delete(id));
  return value;
}

export function isSealedFile(value: unknown): value is SealedFile {
  const file = value as Partial<SealedFile> | null;
  return (
    typeof file === 'object' &&
    file !== null &&
    file.v === 'key' &&
    typeof file.iv === 'string' &&
    typeof file.data === 'string'
  );
}
