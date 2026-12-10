import { lineKey, parseCalls } from './entur';

const call = (line: string, destination: string, quay = 'NSR:Quay:1') => ({
  aimedDepartureTime: '2026-12-10T12:00:00+01:00',
  expectedDepartureTime: '2026-12-10T12:03:00+01:00',
  realtime: true,
  cancellation: false,
  destinationDisplay: { frontText: destination },
  quay: { id: quay, publicCode: 'A' },
  serviceJourney: {
    id: `sj-${line}`,
    line: { publicCode: line, transportMode: 'bus', presentation: { colour: 'E60000', textColour: 'FFFFFF' } },
  },
  situations: [],
});

describe('parseCalls', () => {
  it('maps a call to a departure', () => {
    const [d] = parseCalls([call('37', 'Nydalen T')]);
    expect(d).toMatchObject({ line: '37', destination: 'Nydalen T', platform: 'A', realtime: true });
    expect(d.expected.toISOString()).toBe('2026-12-10T11:03:00.000Z');
  });

  it('hides lines by quay, line and destination, ignoring extra spaces', () => {
    const calls = [call('FB5', 'Oslo lufthavn '), call('FB5', 'Oslo lufthavn', 'NSR:Quay:2'), call('37', 'Nydalen T')];
    const result = parseCalls(calls, ['NSR:Quay:1-FB5-Oslo lufthavn']);
    expect(result.map((d) => `${d.quayId} ${d.line}`)).toEqual(['NSR:Quay:2 FB5', 'NSR:Quay:1 37']);
  });

  it('builds the key like mon.ruter.no', () => {
    expect(lineKey({ quayId: 'NSR:Quay:11528', line: '21', destination: 'Helsfyr ' })).toBe(
      'NSR:Quay:11528-21-Helsfyr',
    );
  });
});
