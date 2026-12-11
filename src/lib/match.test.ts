import raw from './fixtures/espn-summary-post.json';
import { espnImage, highlights, shortName, lineOf, parseMatch, pitchRows, type RawSummary, sideOf } from './match';
import { pickPhoto } from './photos';

describe('match', () => {
  const m = parseMatch(raw as RawSummary);

  it('reads the score, the half-time score and the facts', () => {
    expect(m?.state).toBe('post');
    expect(m?.status).toBe('Slutt');
    expect(m?.league).toBe('UEFA Champions League');
    expect([m?.home.short, m?.home.score, m?.away.score, m?.away.short]).toEqual(['Man Utd', '1', '1', 'RB Leipzig']);
    expect([m?.home.half, m?.away.half]).toEqual(['1', '0']);
    expect(m?.attendance).toBe(73357);
    expect(m?.home.formation).toBe('4-2-3-1');
  });

  it('gives the goals, cards and substitutions in order, per side', () => {
    const goals = m?.moments.filter((x) => x.kind === 'goal');
    expect(goals?.map((g) => `${g.minute} ${g.who} ${g.side}`)).toEqual(["33' M. Mount home", "63' R. Baku away"]);
    expect(goals?.[0].other).toBe('J. Zirkzee');
    const sub = m?.moments.find((x) => x.kind === 'sub');
    expect([sub?.who, sub?.other]).toEqual(['D. Dalot', 'L. Shaw']);
    expect(m?.moments.filter((x) => x.kind === 'yellow')).toHaveLength(5);
  });

  it('marks goals, cards and subs on the players', () => {
    const mount = m?.home.starters.find((p) => p.name === 'Mason Mount');
    expect(mount?.goals).toEqual(["33'"]);
    expect(mount?.subOut).toBe("87'");
    const shaw = m?.home.starters.find((p) => p.name === 'Luke Shaw');
    expect(shaw?.cards).toEqual(['yellow']);
    // The bench starts with those who came on, in that order.
    expect(m?.home.bench.slice(0, 2).map((p) => [p.name, p.subIn])).toEqual([
      ['Diogo Dalot', "53'"],
      ['Patrick Dorgu', "53'"],
    ]);
  });

  it('puts the starters on the pitch by the formation', () => {
    const rows = pitchRows(m?.home.starters ?? [], m?.home.formation);
    expect(rows.map((r) => r.length)).toEqual([1, 4, 2, 3, 1]);
    expect(rows[1].map((p) => p.short)).toEqual(['L. Shaw', 'A. Heaven', 'M. de Ligt', 'N. Mazraoui']);
    expect(rows[4][0].short).toBe('M. Cunha');
  });

  it('reads the positions', () => {
    expect([lineOf('G'), lineOf('CD-L'), lineOf('LB'), lineOf('LM'), lineOf('AM-R'), lineOf('F')]).toEqual([
      0, 1, 1, 2, 3, 4,
    ]);
    expect([sideOf('LB'), sideOf('CD-L'), sideOf('AM'), sideOf('CD-R'), sideOf('RM')]).toEqual([0, 1, 2, 3, 4]);
  });

  it('gives the team stats, with cards only when there were any', () => {
    const shots = m?.stats.find((s) => s.label === 'Skudd');
    expect([shots?.home, shots?.away]).toEqual([8, 28]);
    expect(m?.stats.find((s) => s.label === 'Ballbesittelse')?.text).toEqual(['51 %', '49 %']);
    expect(m?.stats.some((s) => s.label === 'Røde kort')).toBe(false);
  });

  it('gives ESPN pictures through the resizer', () => {
    expect(espnImage('https://a.espncdn.com/i/teamlogos/soccer/500/360.png', 96, 96)).toBe(
      'https://a.espncdn.com/combiner/i?img=%2Fi%2Fteamlogos%2Fsoccer%2F500%2F360.png&w=96&h=96',
    );
  });

  it('gives no match without the teams', () => {
    expect(parseMatch({})).toBeNull();
  });
});

describe('photos', () => {
  const p = (strPlayer: string, strTeam: string, strCutout: string | null, strThumb: string | null = null) => ({
    strPlayer,
    strTeam,
    strSport: 'Soccer',
    strCutout,
    strThumb,
  });

  it('takes the player in the same team, the cut-out first, as the small copy', () => {
    const json = { player: [p('Romulo', 'Brescia', null, 'b.jpg'), p('Rômulo', 'RB Leipzig', 'c.png')] };
    expect(pickPhoto(json, 'RB Leipzig')).toBe('c.png/tiny');
  });

  it('takes the only football player with that name, else none', () => {
    expect(pickPhoto({ player: [p('X', 'Old club', null, 't.jpg')] }, 'New club')).toBe('t.jpg/tiny');
    expect(pickPhoto({ player: [p('X', 'A', 'a.png'), p('X', 'B', 'b.png')] }, 'C')).toBeNull();
    expect(pickPhoto({ player: null }, 'C')).toBeNull();
  });
  it('shortens player names', () => {
    expect(shortName('Bruno Fernandes')).toBe('B. Fernandes');
    expect(shortName('Matthijs de Ligt')).toBe('M. de Ligt');
    expect(shortName('Rômulo')).toBe('Rômulo');
  });
  it('lists goals with the running score and red cards for the highlights', () => {
    const m = parseMatch(raw as RawSummary);
    const rows = highlights(m?.moments ?? []);
    expect(rows.map((r) => [r.who, r.minute, r.score])).toEqual([
      ['M. Mount', "33'", [1, 0]],
      ['R. Baku', "63'", [1, 1]],
    ]);
    expect(rows[0].id).toBe('231167');
    const red = highlights([
      { minute: "10'", kind: 'own', side: 'away', who: 'A' },
      { minute: "20'", kind: 'red', side: 'home', who: 'B' },
    ]);
    expect(red.map((r) => r.score)).toEqual([[0, 1], undefined]);
  });
  it('reads a scored penalty as a goal, not as a red card', () => {
    const base = raw as RawSummary;
    const team = base.header?.competitions?.[0].competitors?.[1].team.id;
    const keyEvents = [
      {
        type: { type: 'penalty---scored', text: 'Penalty - Scored' },
        clock: { displayValue: "90'+6'" },
        team: { id: team },
        participants: [{ athlete: { id: '1', displayName: 'Erling Haaland' } }],
      },
      {
        type: { type: 'red-card', text: 'Red Card' },
        clock: { displayValue: "90'+8'" },
        team: { id: team },
        participants: [{ athlete: { id: '2', displayName: 'B' } }],
      },
    ];
    const m = parseMatch({ ...base, keyEvents });
    expect(m?.moments.map((x) => x.kind)).toEqual(['pen', 'red']);
  });
});
