// Player photos from TheSportsDB (free key 123). The calendar job looks them
// up and publishes photos.json (ESPN player id → small cut-out or photo, or
// null when TheSportsDB has none) next to the calendar files.

export const PHOTOS_URL = 'https://raw.githubusercontent.com/thaytharma/home-screen/calendar/photos.json';
export type Photos = Record<string, string | null>;

export const photoSearch = (name: string) =>
  `https://www.thesportsdb.com/api/v1/json/123/searchplayers.php?p=${encodeURIComponent(name)}`;

type TsdbPlayer = {
  strPlayer?: string;
  strTeam?: string;
  strSport?: string;
  strCutout?: string | null;
  strThumb?: string | null;
};

/** The best photo: a football player in this team first, then any football player with that name. */
export function pickPhoto(json: unknown, team: string): string | null {
  const list = ((json as { player?: TsdbPlayer[] | null })?.player ?? []).filter((p) => p.strSport === 'Soccer');
  const plain = (s = '') => s.toLowerCase().replace(/^(fc|afc|rb|ac)\s+|\s+(fc|afc)$/g, '');
  const p = list.find((x) => plain(x.strTeam) === plain(team)) ?? (list.length === 1 ? list[0] : undefined);
  const img = p?.strCutout || p?.strThumb;
  // "/tiny" is TheSportsDB's 100 px copy, about 10 KB.
  return img ? `${img}/tiny` : null;
}

let memo: Promise<Photos> | null = null;

/** The photos file, once per page load. No file means no photos, never an error. */
export function fetchPhotos(): Promise<Photos> {
  if (!memo) {
    memo = fetch(PHOTOS_URL)
      .then((res) => (res.ok ? (res.json() as Promise<Photos>) : {}))
      .catch(() => {
        memo = null;
        return {};
      });
  }
  return memo;
}
