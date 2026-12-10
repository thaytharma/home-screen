// What the home screen shows. Stops and hidden lines come from the old
// mon.ruter.no board. A hidden line is "<quay id>-<line>-<destination>".

export type BoardConfig = {
  title: string;
  stopPlaceId: string;
  departures: number;
  hiddenLines?: string[];
};

export const home = {
  name: 'Hjem',
  lat: 59.926922,
  lon: 10.744872,
};

export const boards: BoardConfig[] = [
  {
    title: 'Falck Ytters plass',
    stopPlaceId: 'NSR:StopPlace:6292',
    departures: 13,
    hiddenLines: ['NSR:Quay:11557-FB5-Oslo lufthavn'],
  },
  {
    title: 'Alexander Kiellands plass',
    stopPlaceId: 'NSR:StopPlace:6288',
    departures: 13,
  },
  {
    title: 'St. Hanshaugen',
    stopPlaceId: 'NSR:StopPlace:6274',
    departures: 8,
    hiddenLines: [
      'NSR:Quay:11528-FB5-Oslo lufthavn',
      'NSR:Quay:11528-26-Ellingsrudåsen',
      'NSR:Quay:11531-26-Bislett',
      'NSR:Quay:11528-21-Helsfyr',
      'NSR:Quay:11531-21-Tjuvholmen',
    ],
  },
];

export const refresh = {
  departuresMs: 30_000,
  weatherMs: 15 * 60_000,
};
