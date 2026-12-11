// Match details for the football feeds, from ESPN's open site API (free, no key).
// Used by scripts/fetch-calendar.ts; the page only shows the notes it writes.

export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const MAN_UTD = '360';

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

/** "Premier League", "FA-cupen": the competition in Norwegian, or ESPN's name. */
export function leagueName(e: EspnEvent): string | null {
  return (e.league?.slug && LEAGUES[e.league.slug]) || e.league?.name || null;
}

/** The notes for one match: the ground, then the score and the goals when it has started.
    The competition is the event's category, so it is not repeated here. */
export function matchNotes(e: EspnEvent, keys: KeyEvent[] = []): string {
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
  }
  return paras.filter(Boolean).join('\n\n');
}
