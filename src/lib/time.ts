const clock = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });

export function formatClock(d: Date): string {
  return clock.format(d);
}

// Like the Ruter signs: "nå" under a minute, minutes under 15, then the clock.
export function formatDeparture(expected: Date, now: Date): string {
  const minutes = Math.floor((expected.getTime() - now.getTime()) / 60_000);
  if (minutes < 1) return 'nå';
  if (minutes < 15) return `${minutes} min`;
  return formatClock(expected);
}

export function delayMinutes(aimed: Date, expected: Date): number {
  return Math.round((expected.getTime() - aimed.getTime()) / 60_000);
}
