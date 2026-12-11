import { delayMinutes, formatDeparture, rollChars, rollDirection } from './time';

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

describe('rollChars', () => {
  it('changes only the digit that changed', () => {
    expect(rollChars('7 min', '6 min')).toEqual([
      { char: '6', prev: '7' },
      { char: ' ' },
      { char: 'm' },
      { char: 'i' },
      { char: 'n' },
    ]);
  });
  it('pairs from the right when the length changes', () => {
    expect(rollChars('10 min', '9 min')[0]).toEqual({ char: '9', prev: '0' });
    expect(rollChars('9 min', '10 min').slice(0, 2)).toEqual([
      { char: '1', prev: '' },
      { char: '0', prev: '9' },
    ]);
  });
  it('changes the whole text when the format changes', () => {
    expect(rollChars('nå', '07:18')).toEqual([{ char: '07:18', prev: 'nå' }]);
    expect(rollChars('14 min', '07:30')).toEqual([{ char: '07:30', prev: '14 min' }]);
  });
  it('rolls nothing on the first render', () => {
    expect(rollChars(undefined, '12:20').every((c) => c.prev === undefined)).toBe(true);
  });
});

describe('rollDirection', () => {
  it('goes down when the minutes count down', () => {
    expect(rollDirection('7 min', '6 min')).toBe('down');
  });
  it('goes up when the bus is late', () => {
    expect(rollDirection('6 min', '7 min')).toBe('up');
    expect(rollDirection('12:20', '12:21')).toBe('up');
  });
});

it('counts delay in whole minutes', () => {
  expect(delayMinutes(now, plus(3.2))).toBe(3);
});
