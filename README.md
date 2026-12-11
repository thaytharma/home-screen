# home-screen

A home screen for the hallway wall iPad: clock, live departures from the stops
near home, weather, a shared calendar and e-scooters nearby. Served at
[tharmapalan.com/hjem](https://tharmapalan.com/hjem/) (thay.no/hjem redirects there).

Vite + React + TypeScript, pnpm, Biome, Vitest. Free to run: public APIs, GitHub
Actions on a public repo and Firebase Hosting through thay-web.

## Views

| Path | View |
| --- | --- |
| `/hjem/` | Main screen: clock, four boards (three stops and the weather) |
| `/hjem/stopp/<stop>` | All departures from one stop, with the scooter button |
| `/hjem/vær` | Full weather: hours, days and the rain radar nowcast |
| `/hjem/kalender/<YYYY-MM-DD>[/<event id>]` | Calendar: month and week, the day list and event details with a map |
| `/hjem/sparkesykler` | Voi, Ryde and Bolt scooters within 250 m, as a list and a map |

Tap the clock to open the calendar, a board title to open the stop, and the
weather card to open the weather. Views close by themselves after 1–2 minutes.
The routes use the history API (`src/lib/route.ts`); thay-web rewrites
`/hjem/**` to `index.html`.

## Data

- **Departures:** [Entur Journey Planner](https://developer.entur.org/) (GraphQL, no key).
- **Weather:** [MET Norway](https://api.met.no/) Locationforecast and Nowcast.
- **Scooters:** Entur Mobility API v2 (GraphQL). Safari 12 rejects its CORS
  answer (`Access-Control-Allow-Headers: *`), so on the iPad the view reads the
  plain GBFS feeds for Voi, Ryde and Bolt in Oslo instead.
- **Maps:** OpenStreetMap tiles; place names through Nominatim, cached in `localStorage`.
- **Calendar:** see below.

## Calendar

`.github/workflows/calendar.yml` runs `scripts/fetch-calendar.ts`. It reads the
iCloud calendar (`ICAL_URL` secret) and the public football feeds (Man Utd and
the Norway men's team, with a title prefix). It seals the events with the data
key (`HOME_DATA_KEY` secret) and force-pushes two files to the `calendar` branch:

- `calendar.enc.json`: last month and all future events. The page fetches it every 5 minutes.
- `calendar-past.enc.json`: older events. It keeps its version until an old
  event changes, so the page loads it once and caches it.
- `photos.json`: player photos for the match view (ESPN player id → TheSportsDB
  picture, free key `123`). Public pictures, so not sealed. Each round looks up
  at most 40 new players, 2 s apart, and stops on HTTP 429.

Man Utd and Herrelandslaget (Norway men, ESPN team 464) events carry the ESPN match id (`match`). The match view
(`MatchView.tsx`) loads ESPN's open match summary (free, no key, CORS open) when
the event opens: score, timeline, line-ups on a pitch, bench, team stats, table,
form and last meetings. While a match is on, it updates every
minute. When ESPN fails, the plain notes show.

The page reads them from raw.githubusercontent.com (cached there for 5 minutes).

GitHub does not start short schedules reliably, so one run loops: it publishes
every 5 minutes for about 5.5 hours, then starts the next run itself. The
schedule (`:07` and `:37`) is the fallback. It starts a new loop when none
runs, and stops at once when one does. To publish now:

```sh
gh workflow run calendar.yml --repo thaytharma/home-screen
```

## Login and private data

Thay and Gabbie log in once per device at the shared login of the site,
[`/login`](https://tharmapalan.com/login/) (in the thay-web repo, Firebase
Auth). It reads the data key from Firestore `keys/data` and saves it in
`localStorage` as `thay:keys`. Logout: `/login?logout=1`.

The stops, hidden lines and the location are private. They are in
`private/config.json` (gitignored, keep a copy in your password manager),
encrypted into `public/config.enc.json` with the data key:

```sh
echo 'HOME_DATA_KEY=<home key from Firestore keys/data>' > .env.local
pnpm config:encrypt
```

The file has no password slots, so nobody can try passwords against it offline.
The script stops if the key does not open the current file. `pnpm dev` logs in
with `HOME_DATA_KEY` from `.env.local`; builds and tests never contain it. If
the data key changes, update the `HOME_DATA_KEY` secret and `keys/data` too.

## iPad

The wall iPad is an iPad Air 1 on iOS 12 (Safari 12), 1024×768 in landscape:

- Builds target ES2017 / Safari 12. Check the bundle with
  `npx acorn@8 --ecma2017 --silent build/assets/*.js`.
- No `Promise.any`, `?.`/`??` in inline scripts, `clamp()`, `dvh`, `inset`,
  flex `gap` (`html.no-flex-gap` adds margins) or `display: grid` on `<button>`.

Open the page in Safari, log in, Share → Add to Home Screen, and set Auto-Lock
to Never. The page updates itself, reloads after a deploy and at 04:00. From
22 to 08 it goes dark after 2 minutes without a touch; a tap wakes it.

## Develop

```sh
pnpm install
pnpm dev        # http://localhost:4173/hjem/ (hot reload, logged in)
pnpm test       # Vitest
pnpm build      # build/
pnpm preview    # the build, with the login page
```

Before a push: `pnpm exec biome ci .`, `pnpm exec tsc`, `pnpm test`,
`pnpm build` and the acorn check above.

## Deploy

thay-web builds this repo into `public/hjem/` and deploys it to Firebase
Hosting. CI here runs the checks on `main` and then sends `home-screen-updated`
to thay-web. That needs the `DEPLOY_DISPATCH_TOKEN` secret (a fine-grained
token with Contents write on thay-web only).

## Secrets

| Secret | Used by |
| --- | --- |
| `ICAL_URL` | Calendar job: the iCloud public calendar link |
| `HOME_DATA_KEY` | Calendar job: seals the calendar files |
| `DEPLOY_DISPATCH_TOKEN` | CI: starts the thay-web deploy |
