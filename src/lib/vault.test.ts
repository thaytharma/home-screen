import { encrypt, isVaultFile, unlock, unlockWithKey } from './vault';

const opts = { iterations: 1000 };

describe('vault', () => {
  it('decrypts with each password and with the saved key', async () => {
    const file = await encrypt({ secret: 'STOP-1' }, ['first', 'second'], opts);
    expect(isVaultFile(file)).toBe(true);
    expect(file.slots).toHaveLength(2);
    expect(JSON.stringify(file)).not.toContain('STOP-1');
    const a = await unlock<{ secret: string }>(file, 'first');
    const b = await unlock<{ secret: string }>(file, 'second');
    expect(a.value.secret).toBe('STOP-1');
    expect(b.value.secret).toBe('STOP-1');
    expect(a.key).toBe(b.key);
    expect((await unlockWithKey<{ secret: string }>(file, a.key)).secret).toBe('STOP-1');
  });

  it('fails with a wrong password', async () => {
    const file = await encrypt({ secret: 1 }, ['first', 'second'], opts);
    await expect(unlock(file, 'wrong')).rejects.toThrow();
  });

  it('keeps the data key, so a saved key still works after a new encrypt', async () => {
    const first = await encrypt({ n: 1 }, ['first'], opts);
    const { key } = await unlock(first, 'first');
    const second = await encrypt({ n: 2 }, ['first', 'second'], { ...opts, key });
    expect(second.iv).not.toBe(first.iv);
    expect(await unlockWithKey<{ n: number }>(second, key)).toEqual({ n: 2 });
  });

  it('makes a file with no password slots from a data key', async () => {
    const first = await encrypt({ n: 1 }, ['first'], opts);
    const { key } = await unlock(first, 'first');
    const file = await encrypt({ n: 2 }, [], { ...opts, key });
    expect(file.slots).toEqual([]);
    expect(isVaultFile(file)).toBe(true);
    expect(await unlockWithKey<{ n: number }>(file, key)).toEqual({ n: 2 });
    await expect(unlock(file, 'first')).rejects.toThrow();
  });

  it('needs a data key or a password', async () => {
    await expect(encrypt({ n: 1 }, [], opts)).rejects.toThrow();
  });
});
