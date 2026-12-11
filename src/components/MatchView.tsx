import { type CSSProperties, useEffect, useState } from 'react';
import { useSkeleton, SKELETON_DELAY_MS } from '../hooks';
import {
  fetchMatch,
  type Highlight,
  highlights,
  isLight,
  type Match,
  type Moment,
  type Player,
  pitchRows,
  type Team,
} from '../lib/match';
import { fetchPhotos, type Photos } from '../lib/photos';
import { formatClock } from '../lib/time';
import { Icon } from './Icon';

/** Keeps "B. Fernandes" on one line: a no-break space after the initial. */
const nb = (name: string) => name.replace(/\. /g, '.\u00a0');

type Props = { league: string; id: string; onFail?: () => void };

/** A football match in full: score, timeline, line-ups with photos, stats, table and form. */
export function MatchView({ league, id, onFail }: Props) {
  const [match, setMatch] = useState<Match | null>(null);
  const [failed, setFailed] = useState(false);
  const [photos, setPhotos] = useState<Photos>({});

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchMatch(league, id)
        .then((m) => {
          if (!alive) return;
          setMatch(m);
          setFailed(!m);
        })
        .catch(() => alive && setFailed(true));
    load();
    // While it is on, the score and the timeline follow the match.
    const timer = setInterval(() => {
      if (match?.state === 'in') load();
    }, 60_000);
    fetchPhotos().then((p) => alive && setPhotos(p));
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [league, id, match?.state]);

  useEffect(() => {
    if (failed) onFail?.();
  }, [failed, onFail]);
  const phase = useSkeleton(!match && !failed, { delay: SKELETON_DELAY_MS });
  if (failed) return null;
  // The first 300 ms the frame holds its place with the bars hidden, so nothing jumps when it shows.
  if (!match) return <MatchSkeleton hold={phase !== 'show'} />;

  const { home, away } = match;
  const lineups = home.starters.length === 11 && away.starters.length === 11;
  return (
    <div className="match">
      <Scoreboard match={match} photos={photos} />
      {match.moments.length > 0 && <Timeline moments={match.moments} home={home} away={away} />}
      {lineups && <Pitch home={home} away={away} photos={photos} />}
      {lineups && <Benches home={home} away={away} photos={photos} />}
      {match.stats.length > 0 && <Stats match={match} />}
      {(home.table || away.table) && <Table home={home} away={away} league={match.league} />}
      {(home.form.length > 0 || away.form.length > 0) && <Form home={home} away={away} />}
      {match.meetings.length > 0 && (
        <section className="match-block">
          <h3>Siste møter</h3>
          <ul className="match-list">
            {match.meetings.map((m) => (
              <li key={m.date}>
                <span className="muted">{m.date}</span>
                <span>
                  {m.home} <strong>{m.score}</strong> {m.away}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const teamVars = (t: Team) =>
  ({ '--team': t.color, '--team-text': isLight(t.color) ? '#0b0f14' : '#fff' }) as CSSProperties;

const SK_ROWS = [64, 52, 70, 58, 46];

/** The match view while it loads: the score card, the table and the form, as grey shapes. */
function MatchSkeleton({ hold }: { hold: boolean }) {
  const team = (
    <div className="match-team">
      <span className="sk sk-crest" />
      <span className="sk sk-name" />
    </div>
  );
  const rows = (n: number, offset = 0) =>
    SK_ROWS.slice(0, n).map((w, i) => (
      <li key={w} style={{ animationDelay: `${((i + offset) % 6) * 0.12}s` }}>
        <span className="sk sk-mark" />
        <span className="sk" style={{ width: `${w}%` }} />
      </li>
    ));
  return (
    <div
      className={hold ? 'match match-sk skeleton hold' : 'match match-sk skeleton'}
      role="status"
      aria-busy="true"
      aria-label="Henter kampen"
    >
      <div className="match-score">
        {team}
        <div className="match-mid">
          <span className="sk sk-score" />
        </div>
        {team}
      </div>
      <section className="match-block">
        <span className="sk sk-head" />
        <ol className="match-sk-rows">{rows(3)}</ol>
      </section>
      <section className="match-block">
        <span className="sk sk-head" />
        <div className="two">
          <ol className="match-sk-rows">{rows(5)}</ol>
          <ol className="match-sk-rows">{rows(5, 2)}</ol>
        </div>
      </section>
    </div>
  );
}

function Crest({ team }: { team: Team }) {
  return team.logo ? (
    <img className="match-crest" src={team.logo} alt="" width={48} height={48} />
  ) : (
    <span className="match-crest none" style={teamVars(team)} />
  );
}

function Scoreboard({ match, photos }: { match: Match; photos: Photos }) {
  const { home, away, state } = match;
  const rows = highlights(match.moments);
  const facts = [
    match.home.half !== undefined && state !== 'pre' ? `Pause ${home.half}–${away.half}` : '',
    match.attendance ? `${match.attendance.toLocaleString('nb-NO')} tilskuere` : '',
    match.referee ? `Dommer ${match.referee}` : '',
  ].filter(Boolean);
  return (
    <section
      className={`match-score state-${state}`}
      style={{ '--home': home.color, '--away': away.color } as CSSProperties}
      aria-label="Resultat"
    >
      <div className="match-team">
        <Crest team={home} />
        <span>{home.short}</span>
      </div>
      <div className="match-mid">
        {state === 'pre' ? (
          <strong className="match-kick">{match.kickoff ? formatClock(new Date(match.kickoff)) : 'vs'}</strong>
        ) : (
          <strong className="match-goals">
            {home.score}
            <span className="muted">–</span>
            {away.score}
          </strong>
        )}
        {state === 'in' ? (
          <span className="match-status live">{match.status}</span>
        ) : (
          match.league && <span className="match-status">{match.league}</span>
        )}
      </div>
      <div className="match-team">
        <Crest team={away} />
        <span>{away.short}</span>
      </div>
      {rows.length > 0 && <Highlights rows={rows} home={home} away={away} photos={photos} />}
      {facts.length > 0 && <p className="match-facts muted">{facts.join(' · ')}</p>}
    </section>
  );
}

/** Like the VG summary: the scorer on his team's side, the score after the goal in the middle. */
function Highlights({ rows, home, away, photos }: { rows: Highlight[]; home: Team; away: Team; photos: Photos }) {
  return (
    <ol className="highlights" aria-label="Mål og røde kort">
      {rows.map((h, i) => {
        const team = h.side === 'home' ? home : away;
        const who = (
          <span className="hl-who">
            <HighlightFace id={h.id} team={team} photos={photos} />
            <span className="hl-text">
              <span className="hl-name">{nb(h.who)}</span>
              <span className="hl-min">
                {h.minute}
                {h.kind === 'pen' && ' (str.)'}
                {h.kind === 'own' && ' (selvmål)'}
              </span>
            </span>
          </span>
        );
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed list, never reordered
          <li key={i} className={`hl ${h.side} kind-${h.kind}`}>
            <span className="hl-side home">{h.side === 'home' && who}</span>
            <span className="hl-mid">
              {h.score ? (
                <>
                  <span className={h.side === 'home' ? 'hl-scored' : undefined}>{h.score[0]}</span>
                  <span className="muted">–</span>
                  <span className={h.side === 'away' ? 'hl-scored' : undefined}>{h.score[1]}</span>
                </>
              ) : (
                <span className="card-mark red" title="Rødt kort" />
              )}
            </span>
            <span className="hl-side away">{h.side === 'away' && who}</span>
          </li>
        );
      })}
    </ol>
  );
}

function HighlightFace({ id, team, photos }: { id?: string; team: Team; photos: Photos }) {
  const [broken, setBroken] = useState(false);
  const src = id ? photos[id] : undefined;
  return (
    <span className="hl-face" style={teamVars(team)}>
      {src && !broken ? (
        <img src={src} alt="" width={36} height={36} loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <Icon name="shirt" className="hl-shirt" />
      )}
    </span>
  );
}

const MOMENT_TEXT: Record<Moment['kind'], string> = {
  goal: 'Mål',
  own: 'Selvmål',
  pen: 'Straffe',
  yellow: 'Gult kort',
  red: 'Rødt kort',
  sub: 'Bytte',
};

function MomentMark({ kind }: { kind: Moment['kind'] }) {
  if (kind === 'yellow' || kind === 'red') return <span className={`card-mark ${kind}`} title={MOMENT_TEXT[kind]} />;
  if (kind === 'sub') return <Icon name="arrow-right-left" className="moment-icon sub" label={MOMENT_TEXT[kind]} />;
  return <Icon name="football" className={`moment-icon ${kind}`} label={MOMENT_TEXT[kind]} />;
}

/** Home on the left, away on the right, the minute in the middle. */
function Timeline({ moments, home, away }: { moments: Moment[]; home: Team; away: Team }) {
  return (
    <section className="match-block">
      <h3>Kampforløp</h3>
      <ol className="timeline" aria-label={`${home.short} til venstre, ${away.short} til høyre`}>
        {moments.map((m, i) => {
          const text = (
            <span className="moment-text">
              <span className={m.kind === 'sub' ? '' : 'moment-who'}>{nb(m.who)}</span>
              {m.other && (
                <span className="muted">{m.kind === 'sub' ? ` for ${nb(m.other)}` : ` (${nb(m.other)})`}</span>
              )}
              {m.kind === 'own' && <span className="muted"> (selvmål)</span>}
              {m.kind === 'pen' && <span className="muted"> (straffe)</span>}
            </span>
          );
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed list, never reordered
            <li key={i} className={`moment ${m.side} kind-${m.kind}`}>
              <span className="moment-side home">
                {m.side === 'home' && (
                  <>
                    {text}
                    <MomentMark kind={m.kind} />
                  </>
                )}
              </span>
              <span className="moment-min">{m.minute}</span>
              <span className="moment-side away">
                {m.side === 'away' && (
                  <>
                    <MomentMark kind={m.kind} />
                    {text}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Face({ player, team, photos }: { player: Player; team: Team; photos: Photos }) {
  const [broken, setBroken] = useState(false);
  const src = photos[player.id];
  return (
    <span className="face" style={teamVars(team)}>
      {src && !broken ? (
        <img src={src} alt="" width={44} height={44} loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span className="face-number">{player.jersey}</span>
      )}
      {src && !broken && <span className="face-jersey">{player.jersey}</span>}
    </span>
  );
}

function Marks({ player }: { player: Player }) {
  return (
    <span className="marks">
      {player.goals.map((g) => (
        <Icon key={g} name="football" className="mark-goal" label={`Mål ${g}`} />
      ))}
      {player.cards.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: fixed list
        <span key={i} className={`card-mark ${c}`} />
      ))}
      {player.subOut && <span className="mark-off">{player.subOut}</span>}
    </span>
  );
}

function lastName(p: Player) {
  const parts = p.short.split(' ');
  return parts.length > 1 && /\.$/.test(parts[0]) ? parts.slice(1).join(' ') : p.short;
}

/** One pitch, away at the top and home at the bottom, keepers at the ends. */
function Pitch({ home, away, photos }: { home: Team; away: Team; photos: Photos }) {
  const half = (team: Team, top: boolean) => {
    const rows = pitchRows(team.starters, team.formation);
    // The top team plays down: keeper first. Its left is our right.
    const ordered = top ? rows.map((r) => r.slice().reverse()) : rows.slice().reverse();
    return (
      <div className={`pitch-half ${top ? 'pitch-away' : 'pitch-home'}`}>
        <span className="pitch-label">
          {team.short}
          {team.formation && <span className="muted"> {team.formation}</span>}
        </span>
        {ordered.map((row) => (
          <div key={row.map((p) => p.id).join()} className="pitch-row">
            {row.map((p) => (
              <div key={p.id} className="pitch-player">
                <Face player={p} team={team} photos={photos} />
                <span className="pitch-name">{lastName(p)}</span>
                <Marks player={p} />
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  };
  return (
    <section className="match-block">
      <h3>Lagoppstilling</h3>
      <div className="pitch">
        <span className="pitch-line" />
        <span className="pitch-circle" />
        {half(away, true)}
        {half(home, false)}
      </div>
    </section>
  );
}

function Benches({ home, away, photos }: { home: Team; away: Team; photos: Photos }) {
  const list = (team: Team) => (
    <ul className="bench">
      {team.bench.map((p) => (
        <li key={p.id} className={p.subIn ? 'came-on' : 'muted'}>
          <Face player={p} team={team} photos={photos} />
          <span className="bench-name">{p.name}</span>
          {p.subIn && <span className="bench-in">{p.subIn}</span>}
          <Marks player={{ ...p, subOut: undefined }} />
        </li>
      ))}
    </ul>
  );
  return (
    <section className="match-block">
      <h3>Benk</h3>
      <div className="two">
        <div>
          <h4>{home.short}</h4>
          {list(home)}
        </div>
        <div>
          <h4>{away.short}</h4>
          {list(away)}
        </div>
      </div>
    </section>
  );
}

function Stats({ match }: { match: Match }) {
  const { home, away } = match;
  return (
    <section className="match-block">
      <h3>
        Statistikk
        <span className="stat-key">
          <span className="stat-dot" style={teamVars(home)} />
          {home.short}
          <span className="stat-dot" style={teamVars(away)} />
          {away.short}
        </span>
      </h3>
      <ul className="stats">
        {match.stats.map((s) => {
          const sum = s.home + s.away;
          const left = sum ? (s.home / sum) * 100 : 50;
          return (
            <li key={s.label}>
              <span className={s.home > s.away ? 'stat-v lead' : 'stat-v'}>{s.text[0]}</span>
              <span className="stat-label">{s.label}</span>
              <span className={s.away > s.home ? 'stat-v lead' : 'stat-v'}>{s.text[1]}</span>
              <span className="stat-bar">
                <span style={{ ...teamVars(home), width: `${left}%` }} />
                <span style={{ ...teamVars(away), width: `${100 - left}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Table({ home, away, league }: { home: Team; away: Team; league?: string }) {
  const rows = [home, away].filter((t) => t.table).sort((a, b) => Number(a.table?.rank) - Number(b.table?.rank));
  return (
    <section className="match-block">
      <h3>
        Tabell
        {league && <span className="stat-key">{league}</span>}
      </h3>
      <table className="match-table">
        <thead>
          <tr>
            <th>#</th>
            <th className="name">Lag</th>
            <th>K</th>
            <th>V</th>
            <th>U</th>
            <th>T</th>
            <th>+/-</th>
            <th>P</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td>{t.table?.rank}</td>
              <td className="name">
                {t.logo && <img src={t.logo} alt="" width={20} height={20} />}
                {t.short}
              </td>
              <td>{t.table?.played}</td>
              <td>{t.table?.won}</td>
              <td>{t.table?.drawn}</td>
              <td>{t.table?.lost}</td>
              <td>{t.table?.diff}</td>
              <td>
                <strong>{t.table?.points}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Form({ home, away }: { home: Team; away: Team }) {
  const one = (t: Team) => (
    <div>
      <h4>
        {t.short}
        <span className="form-pills">
          {t.form.map((f, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed list
            <span key={i} className={`form-pill r-${f.result}`}>
              {f.result}
            </span>
          ))}
        </span>
      </h4>
      <ul className="match-list small">
        {t.form.map((f, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed list
          <li key={i}>
            <span className={`form-pill r-${f.result}`}>{f.result}</span>
            <span>{f.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <section className="match-block">
      <h3>Form</h3>
      <div className="two">
        {home.form.length > 0 && one(home)}
        {away.form.length > 0 && one(away)}
      </div>
    </section>
  );
}
