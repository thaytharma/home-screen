# home-screen

A home screen for the hallway: clock, weather and live departures from the
stops near home. Served at [thay.no/buss](https://thay.no/buss/).

- Departures: [Entur Journey Planner](https://developer.entur.org/) (GraphQL, no key).
- Weather: [MET Norway Locationforecast](https://api.met.no/).

The page asks for a password once per device. The stops, hidden lines and the
location are private: they are in `private/config.json` (gitignored, keep a copy
in your password manager), encrypted into `public/config.enc.json`:

```sh
echo 'HOME_PASSWORDS=first,second' > .env.local
pnpm config:encrypt
```

The data key stays the same, so a logged-in iPad stays logged in after a new encrypt.

## iPad

Open the page in Safari, log in, Share → Add to Home Screen. Set Auto-Lock to
Never. The page updates itself, reloads after a deploy and at 04:00, and dims
from 23 to 06.

## Develop

```sh
pnpm install
pnpm dev        # http://localhost:3002/buss/
pnpm test
pnpm build      # build/
```

## Deploy

thay-web builds this repo into `public/buss/` and deploys it. CI here runs
the checks on `main` and then sends `home-screen-updated` to thay-web. That
needs the `DEPLOY_DISPATCH_TOKEN` secret (the same token as personal-trips).

## Ideas

- Calendar (shared iCal feed)
- City bike stations
