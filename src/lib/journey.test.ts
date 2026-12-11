import { distance, leaveIn, pickJourney, wantsJourney } from './journey';

const home = { lat: 59.9275, lon: 10.7386 };
const centre = { lat: 59.9138, lon: 10.7522 };
const now = new Date('2026-12-12T12:00:00+01:00');

describe('journey', () => {
  it('measures the distance in metres', () => {
    expect(Math.round(distance(home, centre) / 100)).toBe(17);
  });

  it('plans only timed events within a week, in bus range', () => {
    const at = (start: string) => ({ start, allDay: false });
    expect(wantsJourney(at('2026-12-12T18:00:00+01:00'), home, centre, now)).toBe(true);
    expect(wantsJourney({ start: '2026-12-12', allDay: true }, home, centre, now)).toBe(false);
    expect(wantsJourney(at('2026-12-12T11:00:00+01:00'), home, centre, now)).toBe(false);
    expect(wantsJourney(at('2026-12-25T18:00:00+01:00'), home, centre, now)).toBe(false);
    expect(wantsJourney(at('2026-12-12T18:00:00+01:00'), home, { lat: 59.928, lon: 10.739 }, now)).toBe(false);
    expect(wantsJourney(at('2026-12-12T18:00:00+01:00'), home, { lat: 60.39, lon: 5.32 }, now)).toBe(false);
  });

  it('picks the trip that leaves last and drops short walks', () => {
    const leg = (mode: string, duration: number, line?: string) => ({
      mode,
      duration,
      line: line ? { publicCode: line, presentation: { colour: 'E60000', textColour: 'FFFFFF' } } : null,
      fromPlace: { name: 'Colletts gate' },
      toPlace: { name: 'Stortinget' },
    });
    const j = pickJourney([
      {
        expectedStartTime: '2026-12-12T17:32:55+01:00',
        expectedEndTime: '2026-12-12T18:00:00+01:00',
        duration: 1625,
        legs: [leg('foot', 1625)],
      },
      {
        expectedStartTime: '2026-12-12T17:41:02+01:00',
        expectedEndTime: '2026-12-12T17:59:06+01:00',
        duration: 1084,
        legs: [leg('foot', 120), leg('bus', 180, '37'), leg('foot', 20), leg('tram', 240, '11')],
      },
    ]);
    expect(j?.minutes).toBe(18);
    expect(j?.legs.map((l) => l.line ?? l.mode)).toEqual(['foot', '37', '11']);
    expect(pickJourney([])).toBeNull();
  });

  it('says when to leave', () => {
    const t = (m: number) => new Date(now.getTime() + m * 60_000);
    expect(leaveIn(t(0), now)).toBe('nå');
    expect(leaveIn(t(-3), now)).toBe('nå');
    expect(leaveIn(t(12), now)).toBe('om 12 min');
    expect(leaveIn(t(65), now)).toBe('om 1 t 5 min');
    expect(leaveIn(t(120), now)).toBe('om 2 t');
    expect(leaveIn(t(200), now)).toBe('');
  });
});
