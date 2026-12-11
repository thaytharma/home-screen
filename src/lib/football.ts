// Match details for the football feeds, from ESPN's open site API (free, no key).
// Used by scripts/fetch-calendar.ts; the page only shows the notes it writes.

export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const MAN_UTD = '360';
export const NORWAY = '464';

type Team = { id: string; displayName: string; shortDisplayName?: string };
type Competitor = { homeAway: 'home' | 'away'; team: Team; score?: { displayValue?: string } | string };
export type EspnEvent = {
  id: string;
  date: string;
  league?: { name?: string; slug?: string };
  competitions: {
    venue?: { fullName?: string; address?: { city?: string } };
    competitors: Competitor[];
    status: {
      displayClock?: string;
      type: { state: 'pre' | 'in' | 'post'; completed?: boolean; shortDetail?: string };
    };
  }[];
};
/** The parts of ESPN's match summary used before a match. */
export type Summary = {
  keyEvents?: KeyEvent[];
  rosters?: { team: Team; roster?: { athlete: { id: string; displayName: string } }[] }[];
  gameInfo?: { officials?: { displayName?: string; position?: { displayName?: string } }[] };
  header?: { competitions?: { competitors?: { team: Team; form?: string }[] }[] };
  lastFiveGames?: {
    team: { id: string; displayName: string };
    events: {
      gameDate: string;
      gameResult: string;
      atVs: string;
      homeTeamId: string;
      homeTeamScore: string;
      awayTeamScore: string;
      opponent: { displayName: string };
    }[];
  }[];
  seasonseries?: {
    type?: string;
    events?: { date: string; competitors: { homeAway: string; team: Team; score?: string }[] }[];
  }[];
  standings?: {
    groups?: {
      standings?: { entries?: { id: string; team: string; stats: { name: string; displayValue: string }[] }[] };
    }[];
  };
};

export type KeyEvent = {
  type?: { type?: string; text?: string };
  clock?: { displayValue?: string };
  team?: { id?: string };
  participants?: { athlete: { displayName: string } }[];
};

const LEAGUES: Record<string, string> = {
  'eng.1': 'Premier League',
  'eng.fa': 'FA-cupen',
  'eng.league_cup': 'Ligacupen',
  'uefa.champions': 'Champions League',
  'uefa.europa': 'Europa League',
  'uefa.europa.conf': 'Conference League',
  'club.friendly': 'Treningskamp',
};

const name = (t: Team) => t.shortDisplayName || t.displayName;
const score = (c: Competitor) => (typeof c.score === 'string' ? c.score : (c.score?.displayValue ?? ''));

/** The ESPN match that starts within 3 hours of `start`. */
export function findMatch(events: EspnEvent[], start: string): EspnEvent | null {
  const t = Date.parse(start);
  let best: EspnEvent | null = null;
  for (const e of events) {
    const d = Math.abs(Date.parse(e.date) - t);
    if (d < 3 * 3_600_000 && (!best || d < Math.abs(Date.parse(best.date) - t))) best = e;
  }
  return best;
}

/** "23' Bruno Fernandes (str.)": goals and red cards, in match order. */
function moments(keys: KeyEvent[], teams: Record<string, string>): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const type = k.type?.type ?? '';
    const text = k.type?.text ?? '';
    const goal = type.startsWith('goal') || /^(own goal|penalty - scored)/i.test(text);
    const red = type === 'red-card' || /^red card/i.test(text);
    if (!goal && !red) continue;
    const who = k.participants?.[0]?.athlete.displayName ?? '';
    const extra = /own goal/i.test(text)
      ? ' (selvmål)'
      : /penalty/i.test(text)
        ? ' (straffe)'
        : red
          ? ' (rødt kort)'
          : '';
    const team = k.team?.id ? teams[k.team.id] : '';
    out.push(`${k.clock?.displayValue ?? ''} ${who}${extra}${team ? `, ${team}` : ''}`.trim());
  }
  return out;
}

const RESULT: Record<string, string> = { W: 'S', D: 'U', L: 'T' };
const shortDate = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Oslo',
});
const fmtDate = (iso: string) => shortDate.format(new Date(iso)).replace(/\.$/, '');

/** Before a match: the table, the form of both teams, the last meetings and the referee. */
export function previewNotes(e: EspnEvent, sum: Summary): string[] {
  const c = e.competitions[0];
  const teams = c.competitors.slice().sort((a) => (a.homeAway === 'home' ? -1 : 1));
  const short: Record<string, string> = {};
  for (const t of teams) short[t.team.id] = name(t.team);
  const paras: string[] = [];

  const entries = sum.standings?.groups?.[0]?.standings?.entries ?? [];
  const table = teams
    .map((t) => {
      const row = entries.find((x) => x.id === t.team.id);
      if (!row) return null;
      const stat = (n: string) => row.stats.find((x) => x.name === n)?.displayValue;
      return `${short[t.team.id]}: ${stat('rank')}. plass, ${stat('points')} poeng etter ${stat('gamesPlayed')} kamper`;
    })
    .filter(Boolean);
  if (table.length) paras.push(['Tabellen', ...table].join('\n'));

  // Newest first, with S/U/T and the score, so the form reads at a glance.
  const form: string[] = [];
  for (const t of teams) {
    const games = sum.lastFiveGames?.find((g) => g.team.id === t.team.id)?.events ?? [];
    if (!games.length) continue;
    const list = games
      .slice()
      .sort((a, b) => b.gameDate.localeCompare(a.gameDate))
      .map((g) => {
        const home = g.homeTeamId === t.team.id;
        const own = home ? g.homeTeamScore : g.awayTeamScore;
        const other = home ? g.awayTeamScore : g.homeTeamScore;
        return `${RESULT[g.gameResult] ?? g.gameResult} ${own}–${other} ${home ? 'mot' : 'borte mot'} ${g.opponent.displayName}`;
      });
    form.push(`${short[t.team.id]} siste ${list.length}: ${list.map((x) => x[0]).join(' ')}\n${list.join('\n')}`);
  }
  if (form.length) paras.push(...form);

  const h2h = sum.seasonseries?.find((x) => x.type === 'head-to-head')?.events ?? [];
  if (h2h.length) {
    const lines = h2h.slice(0, 5).map((m) => {
      const home = m.competitors.find((x) => x.homeAway === 'home');
      const away = m.competitors.find((x) => x.homeAway === 'away');
      if (!home || !away) return '';
      return `${fmtDate(m.date)}: ${short[home.team.id] ?? home.team.displayName} ${home.score ?? ''}–${away.score ?? ''} ${short[away.team.id] ?? away.team.displayName}`;
    });
    paras.push(['Siste møter', ...lines.filter(Boolean)].join('\n'));
  }

  const referee = sum.gameInfo?.officials?.find((o) => /referee/i.test(o.position?.displayName ?? 'referee'));
  if (referee?.displayName) paras.push(`Dommer: ${referee.displayName}`);
  return paras;
}

/** "Premier League", "FA-cupen": the competition in Norwegian, or ESPN's name. */
export function leagueName(e: EspnEvent): string | null {
  return (e.league?.slug && LEAGUES[e.league.slug]) || e.league?.name || null;
}

/** The notes for one match: the ground, then the score and the goals when it has started.
    The competition is the event's category, so it is not repeated here. */
export function matchNotes(e: EspnEvent, keys: KeyEvent[] = [], summary?: Summary): string {
  const c = e.competitions[0];
  const home = c.competitors.find((x) => x.homeAway === 'home') ?? c.competitors[0];
  const away = c.competitors.find((x) => x.homeAway === 'away') ?? c.competitors[1];
  const ground = [c.venue?.fullName, c.venue?.address?.city].filter(Boolean).join(', ');
  const paras = [ground];

  const state = c.status.type.state;
  if (state !== 'pre' && home && away) {
    const result = `${name(home.team)} ${score(home)}–${score(away)} ${name(away.team)}`;
    const label = state === 'in' ? `Pågår (${c.status.displayClock || c.status.type.shortDetail || ''})` : 'Resultat';
    const teams = { [home.team.id]: name(home.team), [away.team.id]: name(away.team) };
    const list = moments(keys, teams);
    paras.push([`${label.replace(' ()', '')}: ${result}`, ...list].join('\n'));
  } else if (summary) {
    paras.push(...previewNotes(e, summary));
  }
  return paras.filter(Boolean).join('\n\n');
}
