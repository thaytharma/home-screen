import { render, screen } from '@testing-library/react';
import { App } from './App';
import { isNight } from './lib/night';
import type { HomeConfig } from './config';
import { encrypt, unlock } from './lib/vault';
import { applyPeople, WHO_LABEL } from './lib/calendar';

const config: HomeConfig = {
  home: { name: 'Test', lat: 59.9, lon: 10.7 },
  boards: [{ title: 'Test stop', stopPlaceId: 'NSR:StopPlace:1', departures: 3 }],
};

const noSettings = () => Promise.resolve(null);

beforeEach(() => {
  localStorage.clear();
  // No network in tests: the boards and the weather stay empty.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  );
});

describe('App', () => {
  it('links to the shared login and has no password form', () => {
    render(<App loadSettings={noSettings} loadVault={() => new Promise(() => {})} />);
    expect(screen.getByRole('link', { name: 'Logg inn' })).toHaveAttribute(
      'href',
      `/login/?next=${encodeURIComponent(import.meta.env.BASE_URL)}`,
    );
    expect(screen.queryByLabelText('Passord')).not.toBeInTheDocument();
  });

  it('opens the boards with the key from the shared login and keeps it', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const { key } = await unlock(file, 'secret');
    localStorage.setItem('thay:keys', JSON.stringify({ email: 'a@b.no', trips: 'other', home: key }));
    const loadVault = () => Promise.resolve(file);
    const { unmount } = render(<App loadSettings={noSettings} loadVault={loadVault} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
    unmount();
    render(<App loadSettings={noSettings} loadVault={loadVault} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
  });

  it('keeps the key saved by the old password login on this device', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const { key } = await unlock(file, 'secret');
    localStorage.setItem('home-screen:key', key);
    render(<App loadSettings={noSettings} loadVault={() => Promise.resolve(file)} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
  });

  it('falls back to the password key when the shared key is wrong', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const { key } = await unlock(file, 'secret');
    localStorage.setItem('thay:keys', JSON.stringify({ home: btoa('x'.repeat(32)) }));
    localStorage.setItem('home-screen:key', key);
    render(<App loadSettings={noSettings} loadVault={() => Promise.resolve(file)} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
    expect(localStorage.getItem('thay:keys')).toBeNull();
  });
});

describe('settings from /innstillinger', () => {
  afterEach(() => applyPeople());

  it('use the saved stops and people instead of the published file', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const { key } = await unlock(file, 'secret');
    localStorage.setItem('thay:keys', JSON.stringify({ home: key }));
    const saved: HomeConfig = {
      ...config,
      boards: [{ title: 'Saved stop', stopPlaceId: 'NSR:StopPlace:2', departures: 3 }],
      people: { thay: { name: 'Th', colour: '#b38cff' } },
    };
    render(<App loadVault={() => Promise.resolve(file)} loadSettings={() => Promise.resolve(saved)} />);
    expect(await screen.findByText('Saved stop')).toBeInTheDocument();
    expect(screen.queryByText('Test stop')).not.toBeInTheDocument();
    expect(WHO_LABEL.thay).toBe('Th');
    expect(WHO_LABEL.gabbie).toBe('Gabbie');
    expect(document.documentElement.style.getPropertyValue('--thay')).toBe('#b38cff');
  });

  it('keep the published file when the settings fail', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const { key } = await unlock(file, 'secret');
    localStorage.setItem('thay:keys', JSON.stringify({ home: key }));
    render(<App loadVault={() => Promise.resolve(file)} loadSettings={() => Promise.reject(new Error('offline'))} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
  });

  it('ignore a colour that is not a hex colour', () => {
    applyPeople({ thay: { colour: 'red; background: url(x)' } });
    expect(document.documentElement.style.getPropertyValue('--thay')).toBe('');
  });
});

it('is night from 22 to 08 Oslo time', () => {
  expect(isNight(new Date('2026-12-10T20:59:00Z'))).toBe(false); // 21:59
  expect(isNight(new Date('2026-12-10T21:00:00Z'))).toBe(true); // 22:00
  expect(isNight(new Date('2026-12-10T06:59:00Z'))).toBe(true); // 07:59
  expect(isNight(new Date('2026-12-10T07:00:00Z'))).toBe(false); // 08:00
  expect(isNight(new Date('2026-07-10T20:30:00Z'))).toBe(true); // 22:30 summer time
});
