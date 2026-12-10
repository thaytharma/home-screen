import { delayMinutes, formatDeparture } from './time';

const now = new Date('2026-12-10T12:00:00+01:00');
const plus = (min: number) => new Date(now.getTime() + min * 60_000);

describe('formatDeparture', () => {
  it('says "nå" under a minute', () => {
    expect(formatDeparture(plus(0.5), now)).toBe('nå');
  });
  it('shows minutes under 15', () => {
    expect(formatDeparture(plus(7), now)).toBe('7 min');
  });
  it('shows the clock from 15 minutes', () => {
    expect(formatDeparture(plus(20), now)).toBe('12:20');
  });
});

it('counts delay in whole minutes', () => {
  expect(delayMinutes(now, plus(3.2))).toBe(3);
});
