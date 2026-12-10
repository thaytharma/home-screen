// Encrypts private/config.json into public/config.enc.json. The data key comes
// from HOME_DATA_KEY (env or .env.local) and is never printed. It is the same key
// as home in Firestore keys/data, which the shared login at /login gives to Thay
// and Gabbie, and the same as the HOME_DATA_KEY secret that seals the calendar.
// The file has no password slots. Run with: pnpm config:encrypt
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { isHomeConfig } from '../src/config.ts';
import { encrypt, unlockWithKey } from '../src/lib/vault.ts';

const SOURCE = 'private/config.json';
const TARGET = 'public/config.enc.json';

function envValue(name: string): string {
  let value = process.env[name] ?? '';
  if (!value && existsSync('.env.local')) {
    const line = readFileSync('.env.local', 'utf8')
      .split('\n')
      .find((l) => l.startsWith(`${name}=`));
    value = line ? line.slice(name.length + 1).trim() : '';
  }
  return value.replace(/^["']|["']$/g, '');
}

const key = envValue('HOME_DATA_KEY');
if (!key) {
  console.error('Set HOME_DATA_KEY in .env.local (the home key in Firestore keys/data).');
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

// A different key would log out the iPad and break the calendar file.
if (existsSync(TARGET)) {
  try {
    await unlockWithKey(JSON.parse(readFileSync(TARGET, 'utf8')), key);
  } catch {
    console.error(`HOME_DATA_KEY does not open the current ${TARGET}. Check the key.`);
    process.exit(1);
  }
}

const file = await encrypt(config, [], { key });
writeFileSync(TARGET, `${JSON.stringify(file)}\n`);
console.log(`Encrypted ${SOURCE} → ${TARGET}.`);
