// One football match in full, from ESPN's open match summary (free, no key,
// CORS open). The page loads it when a match opens: the calendar file only
// holds the ESPN id (CalendarEvent.match), so it stays small.
import { ESPN } from './football';

type Logo = { href: string; rel?: string[] };
type RawTeam = {
  id: string;
  displayName: string;
  shortDisplayName?: string;
  abbreviation?: string;
  color?: string;
  alternateColor?: string;
  logos?: Logo[];
};
type Athlete = { id: string; displayName: string; shortName?: string };
type RawKey = {
  type?: { type?: string; text?: string };
  clock?: { displayValue?: string };
  team?: { id?: string };
  participants?: { athlete: { id?: string; displayName: string } }[];
};
type Stat = { name: string; displayValue: string };
export type RawSummary = {
  header?: {
    competitions?: {
      date?: string;
      status?: { displayClock?: string; type?: { state?: string; shortDetail?: string; detail?: string } };
      competitors?: {
        homeAway: string;
        team: RawTeam;
        score?: string;
        linescores?: { displayValue?: string }[];
      }[];
    }[];
    league?: { name?: string };
  };
  gameInfo?: { attendance?: number; officials?: { displayName?: string; position?: { displayName?: string } }[] };
  keyEvents?: RawKey[];
  boxscore?: { teams?: { team: { id: string }; statistics?: Stat[] }[] };
  rosters?: {
    homeAway?: string;
    team: { id: string };
    formation?: string;
    roster?: {
      starter?: boolean;
      subbedIn?: boolean;
      subbedOut?: boolean;
      jersey?: string;
      formationPlace?: string;
      position?: { abbreviation?: string };
      athlete: Athlete;
    }[];
  }[];
  standings?: { groups?: { standings?: { entries?: { id: string; stats: Stat[] }[] } }[] };
  lastFiveGames?: {
    team: { id: string };
    events: {
      gameDate: string;
      gameResult: string;
      homeTeamId: string;
      homeTeamScore: string;
      awayTeamScore: string;
      opponent: { displayName: string };
    }[];
  }[];
  seasonseries?: {
    type?: string;
    events?: {
      date: string;
      competitors: { homeAway: string; team: { id: string; displayName: string }; score?: string }[];
    }[];
  }[];
  videos?: { headline?: string; thumbnail?: string; duration?: number; links?: { web?: { href?: string } } }[];
  article?: { headline?: string; images?: { url?: string }[]; links?: { web?: { href?: string } } };
  news?: { articles?: { headline?: string; links?: { web?: { href?: string } } }[] };
};

export type Side = 'home' | 'away';
export type Player = {
  id: string;
  name: string;
  short: string;
  jersey: string;
  /** Line on the pitch: 0 keeper, 1 defence, 2 midfield, 3 attacking midfield, 4 attack. */
  line: number;
  /** Left to right, 0 to 4 (see sideOf). */
  lr: number;
  place: number;
  starter: boolean;
  goals: string[];
  cards: ('yellow' | 'red')[];
  subIn?: string;
  subOut?: string;
};
export type Team = {
  id: string;
  name: string;
  short: string;
  logo?: string;
  /** "#da020e": the shirt colour, for the player circles and the stat bars. */
  color: string;
  score?: string;
  half?: string;
  formation?: string;
  starters: Player[];
  bench: Player[];
  table?: { rank: string; played: string; won: string; drawn: string; lost: string; diff: string; points: string };
  /** Newest first: S, U or T, and the match. */
  form: { result: string; text: string }[];
};
export type Moment = {
  minute: string;
  kind: 'goal' | 'own' | 'pen' | 'yellow' | 'red' | 'sub';
  side: Side;
  who: string;
  /** ESPN athlete id of who, for the photo. */
  id?: string;
  /** The assist, or the player who went off. */
  other?: string;
};

/** A row in the highlights under the score: a goal with the score after it, or a red card. */
export type Highlight = Moment & { score?: [number, number] };

/** Goals and red cards in match order, each goal with the running score. */
export function highlights(moments: Moment[]): Highlight[] {
  const score: [number, number] = [0, 0];
  const out: Highlight[] = [];
  for (const m of moments) {
    if (m.kind === 'red') out.push(m);
    else if (m.kind === 'goal' || m.kind === 'pen' || m.kind === 'own') {
      score[m.side === 'home' ? 0 : 1] += 1;
      out.push({ ...m, score: [score[0], score[1]] });
    }
  }
  return out;
}
export type StatRow = { label: string; home: number; away: number; text: [string, string] };
export type Link = { title: string; href: string; image?: string; seconds?: number };
export type Match = {
  state: 'pre' | 'in' | 'post';
  status: string;
  kickoff?: string;
  home: Team;
  away: Team;
  attendance?: number;
  referee?: string;
  moments: Moment[];
  stats: StatRow[];
  meetings: { date: string; home: string; away: string; score: string }[];
  video?: Link;
  article?: Link;
  news: Link[];
};

/** ESPN's image resizer: a 500 px logo is 70 KB, a 96 px one is about 9 KB. */
export function espnImage(href: string | undefined, width: number, height?: number): string | undefined {
  if (!href) return undefined;
  const path = href.replace(/^https?:\/\/a\.espncdn\.com/, '');
  if (path === href && !href.includes('espnmedia')) return href;
  const img = path === href ? href : path;
  return `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(img)}&w=${width}${height ? `&h=${height}` : ''}`;
}

/** The line on the pitch from ESPN's position ("CD-L", "AM", "F"). */
export function lineOf(abbr = ''): number {
  if (abbr === 'G' || abbr === 'GK') return 0;
  if (/AM/.test(abbr)) return 3;
  if (/M/.test(abbr)) return 2;
  if (/B$|^CD|^CB|^D|^SW/.test(abbr)) return 1;
  return 4;
}

/** Left to right from the position: 0 "LB", 1 "CD-L", 2 "AM", 3 "CD-R", 4 "RB". */
export function sideOf(abbr = ''): number {
  if (/^L/.test(abbr)) return 0;
  if (/-L$/.test(abbr)) return 1;
  if (/-R$/.test(abbr)) return 3;
  if (/^R/.test(abbr)) return 4;
  return 2;
}

/**
 * The starters in rows from the keeper up, each row left to right. The
 * formation ("4-2-3-1") gives the row sizes; without it, one row per line.
 */
export function pitchRows(starters: Player[], formation?: string): Player[][] {
  const sorted = starters.slice().sort((a, b) => a.line - b.line || a.place - b.place);
  const counts = (formation ?? '').split('-').map(Number);
  const rows: Player[][] = [];
  if (counts.every((n) => n > 0) && counts.reduce((s, n) => s + n, 0) === sorted.length - 1 && sorted[0]?.line === 0) {
    rows.push(sorted.slice(0, 1));
    let i = 1;
    for (const n of counts) {
      rows.push(sorted.slice(i, i + n));
      i += n;
    }
  } else {
    for (const p of sorted) {
      const last = rows[rows.length - 1];
      if (last && last[0].line === p.line) last.push(p);
      else rows.push([p]);
    }
  }
  return rows.map((r) => r.sort((a, b) => a.lr - b.lr || a.place - b.place));
}

const RESULT: Record<string, string> = { W: 'S', D: 'U', L: 'T' };
const STATS: [string, string, boolean?][] = [
  ['possessionPct', 'Ballbesittelse', true],
  ['totalShots', 'Skudd'],
  ['shotsOnTarget', 'Skudd på mål'],
  ['wonCorners', 'Hjørnespark'],
  ['accuratePasses', 'Presise pasninger'],
  ['saves', 'Redninger'],
  ['effectiveTackles', 'Vunne taklinger'],
  ['interceptions', 'Brudd'],
  ['foulsCommitted', 'Frispark mot'],
  ['offsides', 'Offside'],
  ['yellowCards', 'Gule kort'],
  ['redCards', 'Røde kort'],
];
const shortDate = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Oslo',
});

function hex(c: string | undefined, fallback: string): string {
  return c && /^[0-9a-f]{6}$/i.test(c) ? `#${c.toLowerCase()}` : fallback;
}

/** Light colours need dark text on them. */
export function isLight(color: string): boolean {
  const n = Number.parseInt(color.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
}

/** Two colours too alike to tell apart on the pitch. */
function alike(a: string, b: string): boolean {
  const n = (c: string) => Number.parseInt(c.slice(1), 16);
  const [x, y] = [n(a), n(b)];
  const d = (s: number) => Math.abs(((x >> s) & 255) - ((y >> s) & 255));
  return d(16) + d(8) + d(0) < 120;
}

function kindOf(k: RawKey): Moment['kind'] | null {
  const type = k.type?.type ?? '';
  const text = k.type?.text ?? '';
  if (type === 'substitution') return 'sub';
  if (/red/i.test(type) || /red card/i.test(text)) return 'red';
  if (/yellow/i.test(type)) return 'yellow';
  if (/own goal/i.test(text)) return 'own';
  if (/penalty - scored/i.test(text)) return 'pen';
  if (type.startsWith('goal') || /^goal/i.test(text)) return 'goal';
  return null;
}

/** ESPN's summary as the parts the match view shows. */
export function parseMatch(raw: RawSummary): Match | null {
  const comp = raw.header?.competitions?.[0];
  const cs = comp?.competitors ?? [];
  const rawHome = cs.find((c) => c.homeAway === 'home') ?? cs[0];
  const rawAway = cs.find((c) => c.homeAway === 'away') ?? cs[1];
  if (!comp || !rawHome || !rawAway) return null;
  const state = (comp.status?.type?.state ?? 'pre') as Match['state'];
  const sideOfTeam = (id?: string): Side => (id === rawAway.team.id ? 'away' : 'home');

  const moments: Moment[] = [];
  for (const k of raw.keyEvents ?? []) {
    const kind = kindOf(k);
    if (!kind) continue;
    const [a, b] = k.participants ?? [];
    moments.push({
      minute: k.clock?.displayValue ?? '',
      kind,
      side: sideOfTeam(k.team?.id),
      who: a?.athlete.displayName ?? '',
      ...(a?.athlete.id ? { id: a.athlete.id } : {}),
      ...(b ? { other: b.athlete.displayName } : {}),
    });
  }
  // Per player: the goals, the cards and when he came on or went off.
  const byId = new Map<string, Pick<Player, 'goals' | 'cards' | 'subIn' | 'subOut'>>();
  const mark = (id: string | undefined) => {
    if (!id) return null;
    let m = byId.get(id);
    if (!m) {
      m = { goals: [], cards: [] };
      byId.set(id, m);
    }
    return m;
  };
  for (const k of raw.keyEvents ?? []) {
    const kind = kindOf(k);
    const [a, b] = k.participants ?? [];
    const minute = k.clock?.displayValue ?? '';
    const first = mark(a?.athlete.id);
    if (!first) continue;
    if (kind === 'goal' || kind === 'pen') first.goals.push(minute);
    else if (kind === 'yellow' || kind === 'red') first.cards.push(kind);
    else if (kind === 'sub') {
      first.subIn = minute;
      const off = mark(b?.athlete.id);
      if (off) off.subOut = minute;
    }
  }

  const entries = raw.standings?.groups?.flatMap((g) => g.standings?.entries ?? []) ?? [];
  const meetings = (raw.seasonseries?.find((s) => s.type === 'head-to-head')?.events ?? []).slice(0, 5).map((m) => {
    const h = m.competitors.find((c) => c.homeAway === 'home');
    const a = m.competitors.find((c) => c.homeAway === 'away');
    const name = (t?: { id: string; displayName: string }) =>
      t?.id === rawHome.team.id
        ? rawHome.team.shortDisplayName || rawHome.team.displayName
        : t?.id === rawAway.team.id
          ? rawAway.team.shortDisplayName || rawAway.team.displayName
          : (t?.displayName ?? '');
    return {
      date: shortDate.format(new Date(m.date)).replace(/\.$/, ''),
      home: name(h?.team),
      away: name(a?.team),
      score: `${h?.score ?? ''}–${a?.score ?? ''}`,
    };
  });

  const team = (c: typeof rawHome, fallback: string): Team => {
    const roster = raw.rosters?.find((r) => r.team.id === c.team.id);
    const players: Player[] = (roster?.roster ?? []).map((p) => {
      const abbr = p.position?.abbreviation ?? '';
      const m = byId.get(p.athlete.id);
      return {
        id: p.athlete.id,
        name: p.athlete.displayName,
        short: p.athlete.shortName || p.athlete.displayName,
        jersey: p.jersey ?? '',
        line: lineOf(abbr),
        lr: sideOf(abbr),
        place: Number(p.formationPlace) || 0,
        starter: !!p.starter,
        goals: m?.goals ?? [],
        cards: m?.cards ?? [],
        ...(m?.subIn && !p.starter ? { subIn: m.subIn } : {}),
        ...(m?.subOut ? { subOut: m.subOut } : {}),
      };
    });
    const row = entries.find((e) => e.id === c.team.id);
    const stat = (n: string) => row?.stats.find((s) => s.name === n)?.displayValue ?? '';
    const logos = c.team.logos ?? [];
    const logo = (logos.find((l) => l.rel?.includes('dark')) ?? logos[0])?.href;
    const games = raw.lastFiveGames?.find((g) => g.team.id === c.team.id)?.events ?? [];
    return {
      id: c.team.id,
      name: c.team.displayName,
      short: c.team.shortDisplayName || c.team.displayName,
      logo: espnImage(logo, 96, 96),
      color: hex(c.team.color, fallback),
      ...(state !== 'pre' && c.score !== undefined ? { score: c.score } : {}),
      ...(c.linescores?.[0]?.displayValue !== undefined ? { half: c.linescores[0].displayValue } : {}),
      ...(roster?.formation ? { formation: roster.formation } : {}),
      starters: players.filter((p) => p.starter),
      // Those who came on first, in the order they came on.
      bench: players
        .filter((p) => !p.starter)
        .sort(
          (a, b) =>
            (a.subIn ? 0 : 1) - (b.subIn ? 0 : 1) ||
            Number.parseInt(a.subIn ?? '0', 10) - Number.parseInt(b.subIn ?? '0', 10),
        ),
      ...(row
        ? {
            table: {
              rank: stat('rank'),
              played: stat('gamesPlayed'),
              won: stat('wins'),
              drawn: stat('ties'),
              lost: stat('losses'),
              diff: stat('pointDifferential'),
              points: stat('points'),
            },
          }
        : {}),
      form: games
        .slice()
        .sort((a, b) => b.gameDate.localeCompare(a.gameDate))
        .map((g) => {
          const home = g.homeTeamId === c.team.id;
          const own = home ? g.homeTeamScore : g.awayTeamScore;
          const other = home ? g.awayTeamScore : g.homeTeamScore;
          return {
            result: RESULT[g.gameResult] ?? g.gameResult,
            text: `${own}–${other} ${home ? 'mot' : 'borte mot'} ${g.opponent.displayName}`,
          };
        }),
    };
  };
  const home = team(rawHome, '#e8423a');
  const away = team(rawAway, '#e6e9ee');
  if (alike(home.color, away.color))
    away.color = hex(rawAway.team.alternateColor, isLight(home.color) ? '#1f2731' : '#e6e9ee');

  const box = raw.boxscore?.teams ?? [];
  const val = (id: string, name: string) =>
    box.find((t) => t.team.id === id)?.statistics?.find((s) => s.name === name)?.displayValue;
  const stats: StatRow[] = [];
  for (const [name, label, pct] of STATS) {
    const h = val(home.id, name);
    const a = val(away.id, name);
    if (h === undefined || a === undefined) continue;
    const [hn, an] = [Number(h), Number(a)];
    if (!Number.isFinite(hn) || !Number.isFinite(an)) continue;
    // Cards are only worth a row when there were any.
    if (/Cards$/.test(name) && hn + an === 0) continue;
    const show = (n: number) => (pct ? `${Math.round(n)} %` : String(n));
    stats.push({ label, home: hn, away: an, text: [show(hn), show(an)] });
  }

  const v = raw.videos?.[0];
  const art = raw.article;
  const referee = raw.gameInfo?.officials?.find((o) =>
    /referee/i.test(o.position?.displayName ?? 'referee'),
  )?.displayName;
  return {
    state,
    status:
      state === 'post'
        ? 'Slutt'
        : state === 'in'
          ? comp.status?.displayClock || comp.status?.type?.shortDetail || 'Pågår'
          : comp.status?.type?.shortDetail || '',
    ...(comp.date ? { kickoff: comp.date } : {}),
    home,
    away,
    ...(raw.gameInfo?.attendance ? { attendance: raw.gameInfo.attendance } : {}),
    ...(referee ? { referee } : {}),
    moments,
    stats,
    meetings,
    ...(v?.links?.web?.href
      ? {
          video: {
            title: v.headline ?? '',
            href: v.links.web.href,
            image: espnImage(v.thumbnail, 640),
            ...(v.duration ? { seconds: v.duration } : {}),
          },
        }
      : {}),
    ...(art?.links?.web?.href
      ? {
          article: { title: art.headline ?? '', href: art.links.web.href, image: espnImage(art.images?.[0]?.url, 640) },
        }
      : {}),
    news: (raw.news?.articles ?? [])
      .filter((a) => a.headline && a.links?.web?.href && a.links.web.href !== art?.links?.web?.href)
      .slice(0, 4)
      .map((a) => ({ title: a.headline as string, href: a.links?.web?.href as string })),
  };
}

const memo = new Map<string, { at: number; match: Promise<Match | null> }>();

/** The match, kept for a minute while it is on and for the session after. */
export function fetchMatch(league: string, id: string): Promise<Match | null> {
  const key = `${league}/${id}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.match;
  const match = fetch(`${ESPN}/${league}/summary?event=${id}`)
    .then((res) => {
      if (!res.ok) throw new Error(`ESPN: HTTP ${res.status}`);
      return res.json() as Promise<RawSummary>;
    })
    .then(parseMatch);
  memo.set(key, { at: Date.now(), match });
  match.catch(() => memo.delete(key));
  return match;
}
