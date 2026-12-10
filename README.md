# home-screen

A home screen for the hallway: clock, weather and live departures from the
stops near home. Served at [thay.no/buss](https://thay.no/buss/).

- Departures: [Entur Journey Planner](https://developer.entur.org/) (GraphQL, no key).
- Weather: [MET Norway Locationforecast](https://api.met.no/).

Stops, hidden lines and the location are in `src/config.ts`.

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
