import { delayMinutes, isLate, leaveText, pinAirport, reach, splitSides } from '../lib/departures';
import { type Departure, lastDeparture, nightEnd, situationList } from '../lib/entur';

const dep = (id: string, line: string): Departure => ({
  id,
  line,
  destination: 'X',
  quayId: 'q',
  platform: null,
  mode: 'bus',
  colour: null,
  textColour: null,
  journeyId: `sj-${id}`,
  date: '2026-12-10',
  aimed: new Date(0),
  expected: new Date(0),
  realtime: true,
  cancelled: false,
});

it('puts the next two Flybussen departures first and keeps the rest in order', () => {
  const list = [dep('1', '21'), dep('2', 'FB5'), dep('3', '26'), dep('4', 'FB5'), dep('5', 'FB5'), dep('6', '21')];
  expect(pinAirport(list).map((d) => d.id)).toEqual(['2', '4', '1', '3', '5', '6']);
});

describe('splitSides', () => {
  const side = (id: string, quayId: string, destination: string): Departure => ({
    ...dep(id, '21'),
    quayId,
    destination,
  });

  it('makes one board per side of the street', () => {
    const sides = splitSides([side('1', 'A', 'Tjuvholmen'), side('2', 'B', 'Helsfyr'), side('3', 'A', 'Tjuvholmen')]);
    expect(sides.map((s) => s.title)).toEqual(['Mot Tjuvholmen', 'Mot Helsfyr']);
    expect(sides.map((s) => s.departures.map((d) => d.id))).toEqual([['1', '3'], ['2']]);
  });

  it('splits by destination when the stop has one side', () => {
    const sides = splitSides([side('1', 'A', 'Tåsen'), side('2', 'A', 'Kjelsås'), side('3', 'A', 'Ekeberg')]);
    expect(sides.map((s) => s.title)).toEqual(['Mot Tåsen', 'Mot Kjelsås, Ekeberg']);
  });
});

describe('bus helpers', () => {
  const at = (min: number) => new Date(Date.parse('2026-12-10T12:00:00+01:00') + min * 60_000);
  const bus = (id: string, min: number, extra: Partial<Departure> = {}): Departure => ({
    ...dep(id, '37'),
    aimed: at(min),
    expected: at(min),
    ...extra,
  });

  it('dims buses you cannot walk to and marks the next one', () => {
    const list = [bus('a', 3), bus('b', 6, { cancelled: true }), bus('c', 10), bus('d', 15)];
    const r = reach(list, 7, at(0));
    expect([...r.missed]).toEqual(['a']);
    expect(r.next).toEqual({ id: 'c', leaveIn: 3 });
    expect(leaveText(0)).toBe('Gå nå');
    expect(leaveText(3)).toBe('Gå om 3 min');
  });

  it('marks nothing without a walk time', () => {
    expect(reach([bus('a', 1)], undefined, at(0))).toEqual({ missed: new Set(), next: null });
  });

  it('counts whole minutes late, never early or cancelled', () => {
    expect(delayMinutes(bus('a', 0, { expected: at(3.5) }))).toBe(3);
    expect(delayMinutes(bus('a', 5, { expected: at(4) }))).toBe(0);
    expect(delayMinutes(bus('a', 0, { expected: at(9), cancelled: true }))).toBe(0);
  });

  it('only cares about the last bus from 22:00 to 04:00', () => {
    expect(isLate(new Date(2026, 11, 10, 21, 59))).toBe(false);
    expect(isLate(new Date(2026, 11, 10, 22, 0))).toBe(true);
    expect(isLate(new Date(2026, 11, 11, 3, 59))).toBe(true);
    expect(isLate(new Date(2026, 11, 11, 4, 0))).toBe(false);
  });

  it('finds the last bus before the night ends, skipping cancelled ones', () => {
    const now = new Date(2026, 11, 10, 23, 0);
    const end = nightEnd(now);
    expect(end).toEqual(new Date(2026, 11, 11, 4, 0));
    const t = (h: number, m: number) => new Date(2026, 11, h < 12 ? 11 : 10, h, m);
    const list = [
      bus('a', 0, { expected: t(23, 30) }),
      bus('b', 0, { expected: t(0, 47) }),
      bus('c', 0, { expected: t(1, 10), cancelled: true }),
      bus('d', 0, { expected: t(5, 15) }),
    ];
    expect(lastDeparture(list, end)?.id).toBe('b');
    expect(lastDeparture([], end)).toBeNull();
  });
});

describe('situationList', () => {
  it('keeps the Norwegian summary and the long text, once per notice', () => {
    const text = (nb: string, en = 'x') => [
      { value: en, language: 'en' },
      { value: nb, language: 'nob' },
    ];
    const calls = [
      { situations: [{ summary: text('Veiarbeid'), description: text('Holdeplassen er flyttet 50 m.') }] },
      { situations: [{ summary: text('Veiarbeid'), description: text('Annen tekst') }] },
      { situations: [{ summary: text('Kort'), description: text('Kort') }] },
    ];
    expect(situationList(calls)).toEqual([
      { summary: 'Veiarbeid', description: 'Holdeplassen er flyttet 50 m.' },
      { summary: 'Kort' },
    ]);
  });
});
