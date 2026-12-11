import { findMatch, leagueName, matchNotes, type EspnEvent, type Summary } from './football';

const match = (state: 'pre' | 'in' | 'post', extra: Partial<EspnEvent> = {}): EspnEvent => ({
  id: '1',
  date: '2026-12-13T19:00Z',
  league: { name: 'English Premier League', slug: 'eng.1' },
  competitions: [
    {
      venue: { fullName: 'Selhurst Park', address: { city: 'London' } },
      competitors: [
        {
          homeAway: 'home',
          team: { id: '384', displayName: 'Crystal Palace', shortDisplayName: 'Palace' },
          score: { displayValue: '1' },
        },
        {
          homeAway: 'away',
          team: { id: '360', displayName: 'Manchester United', shortDisplayName: 'Man Utd' },
          score: { displayValue: '2' },
        },
      ],
      status: { displayClock: "67'", type: { state } },
    },
  ],
  ...extra,
});

describe('football', () => {
  it('finds the match that starts near the calendar event', () => {
    expect(findMatch([match('pre')], '2026-12-13T19:00:00Z')?.id).toBe('1');
    expect(findMatch([match('pre')], '2026-12-14T19:00:00Z')).toBeNull();
  });

  it('gives the ground before the match, and the competition in Norwegian', () => {
    expect(matchNotes(match('pre'))).toBe('Selhurst Park, London');
    expect(leagueName(match('pre'))).toBe('Premier League');
    expect(leagueName(match('pre', { league: { name: 'English FA Cup', slug: 'eng.fa' } }))).toBe('FA-cupen');
  });

  it('adds the result and the goals after the match', () => {
    const keys = [
      {
        type: { type: 'goal', text: 'Goal' },
        clock: { displayValue: "12'" },
        team: { id: '360' },
        participants: [{ athlete: { displayName: 'Bruno Fernandes' } }],
      },
      {
        type: { type: 'yellow-card', text: 'Yellow Card' },
        clock: { displayValue: "30'" },
        team: { id: '384' },
        participants: [{ athlete: { displayName: 'X' } }],
      },
      {
        type: { type: 'goal', text: 'Penalty - Scored' },
        clock: { displayValue: "55'" },
        team: { id: '384' },
        participants: [{ athlete: { displayName: 'Eze' } }],
      },
      {
        type: { type: 'goal---header', text: 'Goal - Header' },
        clock: { displayValue: "90'+2'" },
        team: { id: '360' },
        participants: [{ athlete: { displayName: 'Højlund' } }],
      },
    ];
    expect(matchNotes(match('post'), keys)).toBe(
      "Selhurst Park, London\n\nResultat: Palace 1–2 Man Utd\n12' Bruno Fernandes, Man Utd\n55' Eze (straffe), Palace\n90'+2' Højlund, Man Utd",
    );
    expect(matchNotes(match('in'))).toContain("Pågår (67'): Palace 1–2 Man Utd");
  });

  it('gives the table, the form and the last meetings before the match', () => {
    const sum: Summary = {
      standings: {
        groups: [
          {
            standings: {
              entries: [
                {
                  id: '360',
                  team: 'Manchester United',
                  stats: [
                    { name: 'rank', displayValue: '19' },
                    { name: 'points', displayValue: '11' },
                    { name: 'gamesPlayed', displayValue: '14' },
                  ],
                },
                {
                  id: '384',
                  team: 'Crystal Palace',
                  stats: [
                    { name: 'rank', displayValue: '20' },
                    { name: 'points', displayValue: '8' },
                    { name: 'gamesPlayed', displayValue: '14' },
                  ],
                },
              ],
            },
          },
        ],
      },
      lastFiveGames: [
        {
          team: { id: '360', displayName: 'Manchester United' },
          events: [
            {
              gameDate: '2026-12-05T16:00Z',
              gameResult: 'W',
              atVs: 'vs',
              homeTeamId: '360',
              homeTeamScore: '3',
              awayTeamScore: '1',
              opponent: { displayName: 'Coventry City' },
            },
            {
              gameDate: '2026-12-08T20:00Z',
              gameResult: 'L',
              atVs: '@',
              homeTeamId: '361',
              homeTeamScore: '2',
              awayTeamScore: '1',
              opponent: { displayName: 'Newcastle' },
            },
          ],
        },
      ],
      seasonseries: [
        {
          type: 'head-to-head',
          events: [
            {
              date: '2026-03-01T14:00:00Z',
              competitors: [
                { homeAway: 'home', team: { id: '360', displayName: 'Manchester United' }, score: '2' },
                { homeAway: 'away', team: { id: '384', displayName: 'Crystal Palace' }, score: '1' },
              ],
            },
          ],
        },
      ],
      gameInfo: { officials: [{ displayName: 'Anthony Taylor', position: { displayName: 'Referee' } }] },
    };
    expect(matchNotes(match('pre'), [], sum)).toBe(
      [
        'Selhurst Park, London',
        'Tabellen\nPalace: 20. plass, 8 poeng etter 14 kamper\nMan Utd: 19. plass, 11 poeng etter 14 kamper',
        'Man Utd siste 2: T S\nT 1–2 borte mot Newcastle\nS 3–1 mot Coventry City',
        'Siste møter\n1. mars 2026: Man Utd 2–1 Palace',
        'Dommer: Anthony Taylor',
      ].join('\n\n'),
    );
  });
});
