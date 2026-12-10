# home-screen

A home screen for the hallway: clock, weather and live departures from the
stops near home. Served at [thay.no/hjem](https://thay.no/hjem/).

- Departures: [Entur Journey Planner](https://developer.entur.org/) (GraphQL, no key).
- Weather: [MET Norway Locationforecast](https://api.met.no/).

Thay and Gabbie log in once per device with email and password at the shared
login of the site, [`/login`](https://tharmapalan.com/login/) (in the thay-web
repo, Firebase Auth). It reads the data key from Firestore `keys/data` and saves
it in `localStorage` as `thay:keys`. A key saved by the old password login
(`home-screen:key`) still works on that device.

The stops, hidden lines and the location are private: they are in
`private/config.json` (gitignored, keep a copy in your password manager),
encrypted into `public/config.enc.json` with the data key in `HOME_DATA_KEY`:

```sh
echo 'HOME_DATA_KEY=<home key from Firestore keys/data>' > .env.local
pnpm config:encrypt
```

The file has no password slots, so nobody can try passwords against it offline.
The same key is the `HOME_DATA_KEY` secret that seals the calendar file. The
script stops if the key does not open the current file. `pnpm dev` logs in with
`HOME_DATA_KEY` from `.env.local`; builds and tests never contain it.

## iPad

Open the page in Safari, log in with email, Share → Add to Home Screen. Set Auto-Lock to
Never. The page updates itself, reloads after a deploy and at 04:00, and dims
from 23 to 06.

## Develop

```sh
pnpm install
pnpm dev        # http://localhost:3002/hjem/
pnpm test
pnpm build      # build/
```

## Deploy

thay-web builds this repo into `public/hjem/` and deploys it. CI here runs
the checks on `main` and then sends `home-screen-updated` to thay-web. That
needs the `DEPLOY_DISPATCH_TOKEN` secret (the same token as personal-trips).

## Ideas

- Calendar (shared iCal feed)
- City bike stations
