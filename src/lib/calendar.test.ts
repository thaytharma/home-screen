import {
  addDays,
  alarmText,
  durationText,
  airportBusActive,
  matchDay,
  eventIcon,
  filterEvents,
  coveredDays,
  eventsByDay,
  fetchPast,
  mapPlace,
  eventsOnDay,
  isMaybe,
  isPast,
  monthGrid,
  peopleByDay,
  rowTimes,
  shiftMonth,
  rangeText,
  weekDays,
  weekNumber,
  weekStart,
  span,
  timeLabel,
  type CalendarEvent,
  whoOf,
} from './calendar';
import { parseIcs } from './ics';
import { encrypt, seal, unlock, unseal } from './vault';

const timed = (start: string, end: string, title = 'Møte'): CalendarEvent => ({
  id: title,
  title,
  start,
  end,
  allDay: false,
});

describe('calendar dates', () => {
  it('moves days and months across year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });

  it('builds the month Monday first', () => {
    const weeks = monthGrid('2026-12');
    expect(weeks[0][0]).toEqual({ key: '2026-11-30', inMonth: false });
    expect(weeks[0][1]).toEqual({ key: '2026-12-01', inMonth: true });
    expect(weeks.flat().filter((d) => d.inMonth)).toHaveLength(31);
  });

  it('places events on Oslo days, all-day end dates excluded', () => {
    const allDay: CalendarEvent = { id: 'a', title: 'Ferie', start: '2026-12-24', end: '2026-12-27', allDay: true };
    expect(span(allDay)).toEqual(['2026-12-24', '2026-12-26']);
    // 23:30 UTC is 00:30 the next day in Oslo.
    expect(span(timed('2026-12-10T23:30:00Z', '2026-12-11T00:30:00Z'))).toEqual(['2026-12-11', '2026-12-11']);
    expect([...coveredDays([allDay])]).toEqual(['2026-12-24', '2026-12-25', '2026-12-26']);
  });

  it('sorts all-day first and labels times', () => {
    const late = timed('2026-12-10T21:00:00Z', '2026-12-11T01:00:00Z', 'Fest');
    const day: CalendarEvent = { id: 'd', title: 'Bursdag', start: '2026-12-10', end: '2026-12-11', allDay: true };
    expect(eventsOnDay([late, day], '2026-12-10').map((e) => e.title)).toEqual(['Bursdag', 'Fest']);
    expect(
      eventsByDay([late, day])
        .get('2026-12-10')
        ?.map((e) => e.title),
    ).toEqual(['Bursdag', 'Fest']);
    expect(timeLabel(late, '2026-12-10')).toBe('22:00 →');
    expect(timeLabel(late, '2026-12-11')).toBe('→ 02:00');
    expect(timeLabel(timed('2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z'), '2026-12-10')).toBe('09:00–10:00');
  });
});

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Apple Inc.//iCloud//EN
BEGIN:VTIMEZONE
TZID:Europe/Oslo
BEGIN:STANDARD
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:weekly
SUMMARY:Trening
LOCATION:SATS
DTSTART;TZID=Europe/Oslo:20261201T180000
DTEND;TZID=Europe/Oslo:20261201T190000
RRULE:FREQ=WEEKLY;COUNT=4
EXDATE;TZID=Europe/Oslo:20261208T180000
END:VEVENT
BEGIN:VEVENT
UID:weekly
RECURRENCE-ID;TZID=Europe/Oslo:20261215T180000
SUMMARY:Trening (flyttet)
DTSTART;TZID=Europe/Oslo:20261215T200000
DTEND;TZID=Europe/Oslo:20261215T210000
END:VEVENT
BEGIN:VEVENT
UID:xmas
SUMMARY:Julaften
DTSTART;VALUE=DATE:20261224
DTEND;VALUE=DATE:20261225
END:VEVENT
BEGIN:VEVENT
UID:old
SUMMARY:Gammel
DTSTART:20250101T100000Z
DTEND:20250101T110000Z
END:VEVENT
END:VCALENDAR`;

describe('parseIcs', () => {
  const events = parseIcs(ICS, new Date('2026-11-30T00:00:00Z'), new Date('2027-01-31T00:00:00Z'));

  it('expands repeats, skips removed dates and uses moved ones', () => {
    const training = events.filter((e) => e.title.startsWith('Trening'));
    expect(training.map((e) => [e.title, e.start])).toEqual([
      ['Trening', '2026-12-01T17:00:00.000Z'],
      ['Trening (flyttet)', '2026-12-15T19:00:00.000Z'],
      ['Trening', '2026-12-22T17:00:00.000Z'],
    ]);
    expect(training[0].location).toBe('SATS');
  });

  it('keeps all-day events as dates and drops events outside the window', () => {
    expect(events.find((e) => e.title === 'Julaften')).toMatchObject({
      start: '2026-12-24',
      end: '2026-12-25',
      allDay: true,
    });
    expect(events.some((e) => e.title === 'Gammel')).toBe(false);
  });
});

it('seals data with the key from the login', async () => {
  const vault = await encrypt({ x: 1 }, ['pw'], { iterations: 1000 });
  const { key } = await unlock(vault, 'pw');
  const sealed = await seal({ events: ['secret'] }, key);
  expect(JSON.stringify(sealed)).not.toContain('secret');
  expect(await unseal(sealed, key)).toEqual({ events: ['secret'] });
});

describe('fetchPast', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fetches the past file once per version, then uses the cache', async () => {
    const vault = await encrypt({ x: 1 }, ['pw'], { iterations: 1000 });
    const { key } = await unlock(vault, 'pw');
    const event = { id: 'a', title: 'Gammel', start: '2024-05-01', end: '2024-05-02', allDay: true };
    const file = { ...(await seal({ events: [event] }, key)), version: 'v1' };
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(file)));
    vi.stubGlobal('fetch', fetchMock);

    const info = { before: '2026-11-01', version: 'v1' };
    expect((await fetchPast(key, info)).map((e) => e.title)).toEqual(['Gammel']);
    expect((await fetchPast(key, info)).map((e) => e.title)).toEqual(['Gammel']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('?v=v1');
    expect(localStorage.getItem('home-screen:calendar-past')).toContain('"version":"v1"');
  });
});

describe('whoOf', () => {
  it('reads the person prefix and removes it from the title', () => {
    expect(whoOf('T: Kontoret')).toEqual({ who: 'thay', title: 'Kontoret' });
    expect(whoOf('G: Reformer Pilates')).toEqual({ who: 'gabbie', title: 'Reformer Pilates' });
    expect(whoOf('T&G: Bytte strømavtale')).toEqual({ who: 'both', title: 'Bytte strømavtale' });
    expect(whoOf('t & g:Middag')).toEqual({ who: 'both', title: 'Middag' });
    expect(whoOf('MU: Man Utd vs Arsenal')).toEqual({ who: 'mu', title: 'Man Utd vs Arsenal' });
    expect(whoOf('NOR: Norge vs England')).toEqual({ who: 'nor', title: 'Norge vs England' });
    expect(whoOf('Julaften')).toEqual({ who: null, title: 'Julaften' });
    expect(whoOf('Tannlege: kl 9')).toEqual({ who: null, title: 'Tannlege: kl 9' });
    expect(whoOf('Thay: Hente skjorte')).toEqual({ who: 'thay', title: 'Hente skjorte' });
    expect(whoOf('Gabbie: Yoga')).toEqual({ who: 'gabbie', title: 'Yoga' });
    expect(whoOf('Thay&Gabbie: Hente teppe')).toEqual({ who: 'both', title: 'Hente teppe' });
    expect(whoOf('Gabbie & Thay: Middag')).toEqual({ who: 'both', title: 'Middag' });
    expect(whoOf('Thanu: Bursdag')).toEqual({ who: null, title: 'Thanu: Bursdag' });
  });

  it('lists whose events each day has', () => {
    const map = peopleByDay([
      timed('2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z', 'G: Yoga'),
      timed('2026-12-10T10:00:00Z', '2026-12-10T11:00:00Z', 'T: Kontoret'),
      timed('2026-12-10T12:00:00Z', '2026-12-10T13:00:00Z', 'T: Lunsj'),
    ]);
    expect(map.get('2026-12-10')).toEqual(['thay', 'gabbie']);
  });
});

describe('mapPlace', () => {
  it('gives no map place for Man Utd matches', () => {
    expect(mapPlace({ title: 'MU: Palace vs Man Utd', location: 'Selhurst Park' })).toBeUndefined();
    expect(mapPlace({ title: 'NOR: Norge - Italia', location: 'Ullevaal' })).toBe('Ullevaal');
    expect(mapPlace({ title: 'Legetime', location: 'Bislett' })).toBe('Bislett');
  });

  it('gives no map place for home', () => {
    for (const location of ['Hjem', ' hjemme ', 'Home', 'Hjem\nOslo'])
      expect(mapPlace({ title: 'Middag', location })).toBeUndefined();
    expect(mapPlace({ title: 'Lege', location: 'Ullevål sykehus' })).toBe('Ullevål sykehus');
    expect(mapPlace({ title: 'Kino', location: 'Hjemmekino Majorstuen' })).toBe('Hjemmekino Majorstuen');
  });
});

describe('eventIcon', () => {
  const icon = (title: string, location?: string) => eventIcon({ title, location })?.icon ?? null;

  it('knows films: a cinema in the title or place, or a film at home', () => {
    expect(icon('Kino')).toBe('clapperboard');
    expect(icon('En film', 'ODEON Oslo\nVitaminveien 27, 0485 Oslo')).toBe('clapperboard');
    expect(icon('Noe', 'Nfkino Ringen')).toBe('clapperboard');
    expect(icon('Noe', 'Colosseum\nFridtjof Nansens vei 8')).toBe('clapperboard');
    expect(icon('Se filmen')).toBe('clapperboard');
    expect(icon('HIIT Circuit', 'SATS Colosseum')).toBe('dumbbell');
    expect(icon('Colosseum i Roma')).toBe(null);
    expect(icon('Vitamin D')).toBe('pill');
    expect(icon('G: Princess')).toBe('shopping-bag');
    expect(icon('T&G: Mill')).toBe('shopping-bag');
    expect(icon('Thay: Døgnvill')).toBe('utensils');
  });

  it('finds the kind of event in the title or the place', () => {
    expect(icon('Devika sin bursdag')).toBe('cake');
    expect(icon('Hente pakke')).toBe('package');
    expect(icon('Returnere lampe')).toBe('package');
    expect(icon('T&G: Retur av Vanbruun')).toBe('package');
    expect(icon('Levering av spisebord')).toBe('package');
    expect(icon('Hente teppe')).toBe('package');
    expect(icon('Jakob henter sengen')).toBe('package');
    expect(icon('Hente bilen')).toBe('car');
    expect(icon('Hente mat (Jaffna)')).toBe('utensils');
    expect(icon('Pakke bager til sykehuset')).toBe('luggage');
    expect(icon('Gabbie: MV Stavanger')).toBe('briefcase-business');
    expect(icon('G: MV: Tromsø')).toBe('briefcase-business');
    expect(icon('Gabbie: MV Gardermoen-Bodø')).toBe('briefcase-business');
    expect(icon('T&G: MV Lofoten')).toBe('luggage');
    expect(icon('Gabbie MV Bodø')).toBe('briefcase-business');
    expect(icon('MV med kontoret')).toBe('building');
    expect(icon('Thay&Gabbie: Cabin trip', 'Kragerø')).toBe('luggage');
    expect(icon('T&G: Squid Game')).toBe('tv');
    expect(icon('T&G: Silo')).toBe('tv');
    expect(icon('Thay: Medskrin')).toBe('pill');
    expect(icon('T&G: M19')).toBe('users');
    expect(icon('T&G: Vindusbytte (kjeller)')).toBe('wrench');
    expect(icon('Thay&Gabbie: Power')).toBe('shopping-bag');
    expect(icon('T&G: Hente mat (Jaffna)')).toBe('utensils');
    expect(icon('T: Kontakte Fariba')).toBe('circle-check');
    expect(icon('T&G: Utralyd')).toBe('heart-pulse');
    expect(icon('Happy Birthday!')).toBe('cake');
    expect(icon('G: Reformer Pilates', 'SATS Bislett')).toBe('dumbbell');
    expect(icon('T: Legetime')).toBe('stethoscope');
    expect(icon('T: Psykolog (dobbel)')).toBe('stethoscope');
    expect(icon('T: Fysioterapi', 'Nemus Bislett AS')).toBe('stethoscope');
    expect(icon('G: Fysio')).toBe('stethoscope');
    expect(icon('MU: Palace vs Man Utd', 'Selhurst Park')).toBe('football');
    expect(icon('NOR: Norge vs England')).toBe('football');
    expect(icon('Fotball med gutta')).toBe('football');
    expect(icon('T&G: Flybussen')).toBe('bus');
    expect(icon('Buss til Bergen')).toBe('bus');
    expect(icon('Flytoget')).toBe('train');
    expect(icon('Tog til Lillehammer')).toBe('train');
    expect(icon('Fly til Tokyo')).toBe('plane');
    expect(icon('T: Flight SK4035', 'Gardermoen')).toBe('plane');
  });

  it('knows the repeating events in the calendar', () => {
    expect(icon('T: Kontoret', 'DNB')).toBe('building');
    expect(icon('T: Julelunsj med DNB', 'DNB')).toBe('utensils');
    expect(icon('T&G: Grød (kanskje)')).toBe('utensils');
    expect(icon('Julebord med Lorena', 'Basso Social')).toBe('utensils');
    expect(icon('G: Jordmor', 'St Hanshaugen helsestasjon')).toBe('heart-pulse');
    expect(icon('Ultralyd')).toBe('heart-pulse');
    expect(icon('Fødselsforberedende kurs')).toBe('heart-pulse');
    expect(icon('Fødselsforberedelse')).toBe('heart-pulse');
    expect(icon('Ammekurs')).toBe('heart-pulse');
    expect(icon('Baby termin')).toBe('baby');
    expect(icon('Pregnancy Yoga', 'SATS Yoga Majorstuen')).toBe('dumbbell');
    expect(icon('Trening')).toBe('dumbbell');
    expect(icon('Styrketrening')).toBe('dumbbell');
    expect(icon('Treningsøkt')).toBe('dumbbell');
    expect(icon('Tennis med Alex', 'SATS Bislett')).toBe('tennis-ball');
    expect(icon('Padel og tennis')).toBe('tennis-ball');
    expect(icon('Volleyball')).toBe('volleyball');
    expect(icon('Sandvolleyball')).toBe('volleyball');
    expect(icon('Volley i parken')).toBe('volleyball');
    expect(icon('Fri')).toBe('tree-palm');
    expect(icon('Fri fra jobb')).toBe('tree-palm');
    expect(icon('Fridag')).toBe('tree-palm');
    expect(icon('Ferie')).toBe('tree-palm');
    expect(icon('Sommerferie')).toBe('tree-palm');
    expect(icon('Frist barnehageplass-søknad')).toBe('file-text');
    expect(icon('Frisør')).toBe('scissors');
    expect(icon('Tannlege')).toBe('dental');
    expect(icon('Skandivisk Hårinstitutt')).toBe('scissors');
    expect(icon('Klippe + nappe Thay')).toBe('scissors');
    expect(icon('G: Løping', 'Bislett Stadion')).toBe('run');
    expect(icon('T&G: Sentrumsløpet 10km')).toBe('run');
    expect(icon('G: Internmøte')).toBe('briefcase');
    expect(icon('T: Oncall')).toBe('siren');
    expect(icon('G: Massasje', 'Din Kropp Din Helse')).toBe('hand-heart');
    expect(icon('Osteopat', 'IML OSTEOPATI')).toBe('hand-heart');
    expect(icon('Microneedling')).toBe('sparkles');
    expect(icon('D-vitamin')).toBe('pill');
    expect(icon('Drikke mye vann')).toBe('glass-water');
    expect(icon('Influensavaksine (Dr. Dropin)')).toBe('syringe');
    expect(icon('Kaffe med Vilde')).toBe('coffee');
    expect(icon('T&G: Elektriker', 'Fougstads gate 8B')).toBe('wrench');
    expect(icon('Visning i Fougstads Gate 21')).toBe('key-round');
    expect(icon('Overnatting: Blanq Carmen Hotel')).toBe('luggage');
    expect(icon('Hente pakke')).toBe('package');
    expect(icon('Hente bilen', 'Hertz')).toBe('car');
    expect(icon('Svea nedbetaling')).toBe('wallet');
    expect(icon('Vielse', 'Oslo rådhus')).toBe('heart');
    expect(icon('T: Afterwork')).toBe('party-popper');
    expect(icon('Tur med Adrian')).toBe('footprints');
    expect(icon('T&G: Hjemme')).toBe('house');
    expect(icon('Hos Lorena')).toBe('users');
    expect(icon('T: Cageball')).toBe('football');
    expect(icon('G: Volleyball-kamp')).toBe('volleyball');
    expect(icon('T: Sommerfest med DNB')).toBe('party-popper');
    expect(icon('Kjøpe DNB-akjser')).toBe('wallet');
    expect(icon('G: Tur etter jobb')).toBe('footprints');
    expect(icon('Kjøpe Melatonin')).toBe('pill');
    expect(icon('T&G: BBQ hjemme med Emilie')).toBe('utensils');
    expect(icon('Positiv fødsel foredrag')).toBe('heart-pulse');
    expect(icon('Fødselsdag')).toBeNull();
    expect(icon('Kontoret')).toBe('building');
    expect(icon('Baby termin')).toBe('baby');
    expect(icon('Frist barnehageplass-søknad')).toBe('file-text');
    expect(icon('T: Endre skattekort')).toBe('circle-check');
    expect(icon('Avslutte Gjensidige forsikring')).toBe('circle-check');
    expect(icon('Bytte strømavtale')).toBe('circle-check');
    expect(icon('Bytte regulering')).toBe('circle-check');
    expect(icon('Kansellere abonnement')).toBe('circle-check');
    expect(icon('Bestille Bolt')).toBe('circle-check');
    expect(icon('G: Sjekke Visa/Vaksine')).toBe('circle-check');
    expect(icon('Fysioterapi (husk sko)')).toBe('stethoscope');
    expect(icon('Frist barnehageplass-søknad')).toBe('file-text');
    expect(icon('Pass til babyen')).toBe('file-text');
    expect(icon('Ferie')).toBe('tree-palm');
    expect(icon('Bruno Mars Pre-sales')).toBe('ticket');
    expect(icon('G: Med Bianca', 'Encore')).toBe('users');
    expect(icon('Gabbies foreldre på besøk')).toBe('users');
    expect(icon('Snu madrassen')).toBe('house');
    expect(icon('Catherine sin burdag')).toBe('cake');
    expect(icon('\uD83D\uDCF7 12 months')).toBe('camera');
  });

  it('gives a pickup the icon of what is picked up, else the parcel', () => {
    expect(icon('T: Hente pakke')).toBe('package');
    expect(icon('T&G: Hente stuebord')).toBe('package');
    expect(icon('G: Hente bilen')).toBe('car');
    expect(icon('T&G: Hente leiebil')).toBe('car');
    expect(icon('T&G: Hente bil / babyseng')).toBe('car');
    expect(icon('T&G: Itineri Sicily (Hente bil)')).toBe('car');
    expect(icon('Gabbie: hente mat')).toBe('utensils');
    expect(icon('G: Hente TGTG')).toBe('utensils');
    expect(icon('T: Hente ved')).toBe('house');
    expect(icon('T&G: Hente giftering')).toBe('shopping-bag');
    // What is picked up can still match a kind: "dress" is shopping, "Babybox" is baby.
    expect(icon('Thay: Hente dress')).toBe('shopping-bag');
    expect(icon('T: Hente Babybox/Kiwipakke')).toBe('baby');
    // An order from a shop is a parcel, even when the product sounds like food.
    expect(icon('T: Hente KAOS bøyle/spisebrett')).toBe('package');
    // Someone else picks up: the parcel, not a car.
    expect(icon('Jakob henter sengen')).toBe('package');
  });

  it('finds trips, cooking, church, money and repairs', () => {
    expect(icon('G: Oslo - Bergen')).toBe('luggage');
    expect(icon('T&G: Malta-Oslo')).toBe('luggage');
    expect(icon('T&G: Oslo (OSL) - Malaga (AGP)')).toBe('luggage');
    expect(icon('T&G: Ferry til Malta')).toBe('luggage');
    expect(icon('T&G: Lage rolls')).toBe('chef-hat');
    expect(icon('T&G: Bake pepperkaker')).toBe('chef-hat');
    expect(icon('G: Kirke')).toBe('church');
    expect(icon('G: Gudstjenesten Askeonsdag')).toBe('church');
    // A street name in the address is not a church.
    expect(icon('Hente uro', 'Kirkegata 17, Oslo')).toBe('package');
    expect(icon('T&G: Signere boliglån')).toBe('wallet');
    expect(icon('T: Overføre 15K til Boligkonto')).toBe('wallet');
    expect(icon('T&G: Preppe vinduer')).toBe('wrench');
    expect(icon('T&G: Montere kommode')).toBe('wrench');
    expect(icon('T&G: Withu sin reception')).toBe('party-popper');
    expect(icon('T&G: Se Jailer del 1')).toBe('clapperboard');
    expect(icon('T&G: Black Mirror')).toBe('tv');
    expect(icon('Thay: Kry - Timeavtale')).toBe('stethoscope');
    expect(icon('T: Legetime')).toBe('stethoscope');
    // The full-name tag is removed before matching too.
    expect(icon('Thay&Gabbie: Hente teppe')).toBe('package');
    expect(icon('MU: Man Utd vs Arsenal')).toBe('football');
  });

  it('gives calls the phone', () => {
    expect(icon('Ringe legen')).toBe('phone');
    expect(icon('T: Ring mamma')).toBe('phone');
    expect(icon('Sjekke ringen')).toBe('circle-check');
  });

  it('leaves other events and words inside other words alone', () => {
    expect(icon('Satsing på jobb')).toBe('building');
    expect(icon('Kompass')).toBeNull();
    expect(icon('Medlemsmøte')).toBe('briefcase');
    expect(icon('Flytte sofa')).toBe('key-round');
    expect(icon('Stall')).toBeNull();
    expect(icon('Turbo')).toBeNull();
    expect(icon('Kampanje')).toBeNull();
    expect(icon('Togetherness')).toBeNull();
  });
});

describe('filterEvents', () => {
  const list = [
    timed('2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z', 'T: Kontoret'),
    timed('2026-12-10T10:00:00Z', '2026-12-10T11:00:00Z', 'MU: Man Utd vs Arsenal'),
    timed('2026-12-10T12:00:00Z', '2026-12-10T13:00:00Z', 'NOR: Norge vs England'),
    { ...timed('2026-12-10T14:00:00Z', '2026-12-10T15:00:00Z', 'G: Reformer Pilates'), location: 'SATS Bislett' },
    timed('2026-12-10T16:00:00Z', '2026-12-10T17:00:00Z', 'G: Yoga'),
    timed('2026-12-10T18:00:00Z', '2026-12-10T19:00:00Z', 'T&G: Middag'),
  ];
  const titles = (p: Parameters<typeof filterEvents>[1], s: Parameters<typeof filterEvents>[2]) =>
    filterEvents(list, p, s).map((e) => e.title);

  it('gives Thay the football feeds, and each sub filter its own part', () => {
    expect(titles(null, null)).toHaveLength(6);
    expect(titles('thay', null)).toEqual(['T: Kontoret', 'MU: Man Utd vs Arsenal', 'NOR: Norge vs England']);
    expect(titles('thay', 'mu')).toEqual(['MU: Man Utd vs Arsenal']);
    expect(titles('thay', 'nor')).toEqual(['NOR: Norge vs England']);
    expect(titles('gabbie', null)).toEqual(['G: Reformer Pilates', 'G: Yoga']);
    expect(titles('gabbie', 'sats')).toEqual(['G: Reformer Pilates']);
    expect(titles('both', null)).toEqual(['T&G: Middag']);
  });
});

describe('airportBusActive', () => {
  const at = (iso: string) => new Date(iso);
  const bus = timed('2026-12-12T09:00:00Z', '2026-12-12T09:30:00Z', 'T&G: Flybussen');

  it('turns on three hours before a Flybussen event and off after it', () => {
    expect(airportBusActive([bus], at('2026-12-12T05:59:00Z'))).toBe(false);
    expect(airportBusActive([bus], at('2026-12-12T06:00:00Z'))).toBe(true);
    expect(airportBusActive([bus], at('2026-12-12T09:30:00Z'))).toBe(true);
    expect(airportBusActive([bus], at('2026-12-12T09:31:00Z'))).toBe(false);
  });

  it('is on all day for an all-day event, and reads the place too', () => {
    const allDay: CalendarEvent = {
      id: 'a',
      title: 'Til Bergen',
      start: '2026-12-12',
      end: '2026-12-13',
      allDay: true,
      location: 'Flybuss fra Falck Ytters plass',
    };
    expect(airportBusActive([allDay], at('2026-12-12T22:00:00Z'))).toBe(true);
    expect(airportBusActive([allDay], at('2026-12-13T23:30:00Z'))).toBe(false);
  });

  it('ignores other events', () => {
    expect(
      airportBusActive(
        [timed('2026-12-12T09:00:00Z', '2026-12-12T10:00:00Z', 'Fly til Bergen')],
        at('2026-12-12T09:00:00Z'),
      ),
    ).toBe(false);
  });
});

describe('rowTimes', () => {
  it('gives a start badge and an end time, like a departure row', () => {
    expect(rowTimes(timed('2026-12-10T08:00:00Z', '2026-12-10T09:00:00Z'), '2026-12-10')).toEqual({
      badge: '09:00',
      end: '10:00',
    });
    const late = timed('2026-12-10T21:00:00Z', '2026-12-11T01:00:00Z');
    expect(rowTimes(late, '2026-12-10')).toEqual({ badge: '22:00', end: 'neste dag' });
    expect(rowTimes(late, '2026-12-11')).toEqual({ badge: '→', end: '02:00' });
    expect(
      rowTimes({ id: 'a', title: 'Fri', start: '2026-12-10', end: '2026-12-11', allDay: true }, '2026-12-10'),
    ).toEqual({ badge: 'Dag', end: '' });
  });
});

describe('isMaybe', () => {
  it('finds "kanskje" in any case', () => {
    expect(isMaybe('T&G: Grød (kanskje)')).toBe(true);
    expect(isMaybe('Kanskje kino')).toBe(true);
    expect(isMaybe('G: Reformer Strength')).toBe(false);
  });
});

describe('parseIcs map points', () => {
  const wrap = (lines: string) => `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:geo
SUMMARY:G: Trening
DTSTART:20261211T113000Z
DTEND:20261211T122000Z
LOCATION:SATS Bislett
${lines}
END:VEVENT
END:VCALENDAR`;
  const from = new Date('2026-12-01T00:00:00Z');
  const to = new Date('2026-12-31T00:00:00Z');

  it('reads the Apple map point', () => {
    const [e] = parseIcs(
      wrap('X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-TITLE=SATS Bislett:geo:59.924485,10.732334'),
      from,
      to,
    );
    expect(e.geo).toEqual({ lat: 59.924485, lon: 10.732334 });
  });

  it('reads GEO, and leaves it out when there is none', () => {
    expect(parseIcs(wrap('GEO:59.9;10.7'), from, to)[0].geo).toEqual({ lat: 59.9, lon: 10.7 });
    expect(parseIcs(wrap('X-NOTE:none'), from, to)[0].geo).toBeUndefined();
  });
});

describe('isPast', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  it('is past when the end has passed', () => {
    expect(isPast(timed('2026-12-11T08:00:00Z', '2026-12-11T09:00:00Z'), now)).toBe(true);
    expect(isPast(timed('2026-12-11T11:30:00Z', '2026-12-11T12:30:00Z'), now)).toBe(false);
  });
  it('keeps an all-day event until the day is over', () => {
    const allDay = (start: string, end: string): CalendarEvent => ({ id: 'a', title: 'Fri', start, end, allDay: true });
    expect(isPast(allDay('2026-12-11', '2026-12-12'), now)).toBe(false);
    expect(isPast(allDay('2026-12-10', '2026-12-11'), now)).toBe(true);
  });
});

describe('parseIcs metadata', () => {
  const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:meta
SUMMARY:T&G: Middag
DTSTART;TZID=Europe/Oslo:20261211T180000
DTEND;TZID=Europe/Oslo:20261211T193000
RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=FR;UNTIL=20270301T000000Z
DESCRIPTION:Ta med vin\\nRing på
URL;VALUE=URI:https://example.com/booking
STATUS:TENTATIVE
TRANSP:TRANSPARENT
CLASS:PRIVATE
CATEGORIES:Mat,Venner
ORGANIZER;CN=Thay:mailto:t@example.com
ATTENDEE;CN=Gabbie;PARTSTAT=ACCEPTED:mailto:g@example.com
ATTENDEE;PARTSTAT=DECLINED:mailto:bianca@example.com
CREATED:20261201T100000Z
LAST-MODIFIED:20261209T100000Z
X-APPLE-TRAVEL-DURATION;VALUE=DURATION:PT20M
X-APPLE-STRUCTURED-LOCATION;VALUE=URI;X-ADDRESS="Pilestredet 1\\n0179 Oslo\\nNorge";X-TITLE=Encore:geo:59.9,10.7
BEGIN:VALARM
TRIGGER:-PT15M
ACTION:DISPLAY
END:VALARM
BEGIN:VALARM
TRIGGER:-P1D
ACTION:DISPLAY
END:VALARM
END:VEVENT
END:VCALENDAR`;

  it('keeps everything the calendar app knows, without e-mails', () => {
    const [e] = parseIcs(ics, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-20T00:00:00Z'));
    expect(e).toMatchObject({
      notes: 'Ta med vin\nRing på',
      url: 'https://example.com/booking',
      tentative: true,
      free: true,
      private: true,
      categories: ['Mat', 'Venner'],
      organizer: 'Thay',
      attendees: [
        { name: 'Gabbie', status: 'accepted' },
        { name: 'bianca', status: 'declined' },
      ],
      alarms: [15, 1440],
      travelMinutes: 20,
      address: 'Pilestredet 1, 0179 Oslo, Norge',
      repeat: 'Annenhver uke på fredag til 1. mars 2027',
      created: '2026-12-01T10:00:00.000Z',
      modified: '2026-12-09T10:00:00.000Z',
    });
    expect(e.timeZone).toBeUndefined();
    expect(JSON.stringify(e)).not.toContain('@');
    expect(durationText(e)).toBe('1 t 30 min');
    expect(durationText({ ...e, start: '2026-01-21T14:00:00Z', end: '2026-01-24T08:00:00Z' })).toBe('2 dager 18 t');
    expect(e.alarms?.map(alarmText)).toEqual(['15 min før', '1 dag før']);
  });

  it('leaves out what is not there', () => {
    const [e] = parseIcs(
      `BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:x\nSUMMARY:Lunsj\nDTSTART:20261211T110000Z\nDTEND:20261211T120000Z\nEND:VEVENT\nEND:VCALENDAR`,
      new Date('2026-12-01T00:00:00Z'),
      new Date('2026-12-20T00:00:00Z'),
    );
    expect(Object.keys(e).sort()).toEqual(['allDay', 'end', 'id', 'start', 'title']);
  });
});

describe('weeks', () => {
  it('starts on Monday', () => {
    expect(weekStart('2026-12-10')).toBe('2026-12-07');
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(weekStart('2027-01-01')).toBe('2026-12-28');
  });

  it('lists seven days', () => {
    expect(weekDays('2026-12-31')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('gives the ISO week number', () => {
    expect(weekNumber('2026-12-10')).toBe(50);
    expect(weekNumber('2026-12-31')).toBe(53);
    expect(weekNumber('2027-01-03')).toBe(53);
    expect(weekNumber('2027-01-04')).toBe(1);
    expect(weekNumber('2025-12-29')).toBe(1);
  });
});

it('writes a short date range', () => {
  expect(rangeText('2026-12-07', '2026-12-13')).toBe('7.–13. des.');
  expect(rangeText('2026-12-28', '2027-01-03')).toBe('28. des. – 3. jan.');
});

describe('matchDay', () => {
  const ev = (title: string, start: string, end: string) =>
    ({ id: title, title, start, end, allDay: false }) as CalendarEvent;
  it('names the teams that play today', () => {
    const events = [
      ev('MU: Palace vs Man Utd', '2026-12-13T19:00:00Z', '2026-12-13T21:00:00Z'),
      ev('NOR: Norge vs Wales', '2026-12-13T17:00:00Z', '2026-12-13T19:00:00Z'),
      ev('T: Kontoret', '2026-12-14T08:00:00Z', '2026-12-14T15:00:00Z'),
    ];
    expect(matchDay(events, new Date('2026-12-13T08:00:00Z'))).toEqual(['mu', 'nor']);
    expect(matchDay(events, new Date('2026-12-14T08:00:00Z'))).toEqual([]);
  });
});
