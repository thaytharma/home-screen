// Encrypts private/config.json into public/config.enc.json. The passwords come
// from HOME_PASSWORDS (comma separated, env or .env.local) and are never printed.
// Run with: pnpm config:encrypt
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isHomeConfig } from '../src/config.ts';
import { encrypt, isVaultFile, type StoredKey, unlock } from '../src/lib/vault.ts';

const SOURCE = 'private/config.json';
const TARGET = 'public/config.enc.json';

function passwords(): string[] {
  let value = process.env.HOME_PASSWORDS ?? '';
  if (!value && existsSync('.env.local')) {
    const line = readFileSync('.env.local', 'utf8')
      .split('\n')
      .find((l) => l.startsWith('HOME_PASSWORDS='));
    value = line
      ? line
          .slice('HOME_PASSWORDS='.length)
          .trim()
          .replace(/^["']|["']$/g, '')
      : '';
  }
  return value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
}

const secrets = passwords();
if (secrets.length === 0) {
  console.error('Set HOME_PASSWORDS in .env.local, for example HOME_PASSWORDS=first,second');
  process.exit(1);
}
if (!existsSync(SOURCE)) {
  console.error(`No ${SOURCE}. Restore it from your password manager.`);
  process.exit(1);
}
const config: unknown = JSON.parse(readFileSync(SOURCE, 'utf8'));
if (!isHomeConfig(config)) {
  console.error(`${SOURCE} has the wrong format.`);
  process.exit(1);
}

// Keep the data key of the current file, so the iPad stays logged in.
async function currentKey(): Promise<StoredKey | undefined> {
  if (!existsSync(TARGET)) return undefined;
  const current: unknown = JSON.parse(readFileSync(TARGET, 'utf8'));
  if (!isVaultFile(current)) return undefined;
  for (const secret of secrets) {
    try {
      return (await unlock(current, secret)).key;
    } catch {
      // Not this password.
    }
  }
  return undefined;
}

const file = await encrypt(config, secrets, { key: await currentKey() });
writeFileSync(TARGET, `${JSON.stringify(file)}\n`);
console.log(`Encrypted ${SOURCE} → ${TARGET} for ${secrets.length} password(s).`);
