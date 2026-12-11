// Structural sharing for polled data: the new value, but with every part that did not change
// replaced by the old object. Plain objects, arrays and Dates (by time); anything else by ===.

const isPlain = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && Object.getPrototypeOf(v) === Object.prototype;

export function keepSame<T>(old: unknown, fresh: T): T {
  if (old === fresh) return fresh;
  if (old instanceof Date && fresh instanceof Date) return (old.getTime() === fresh.getTime() ? old : fresh) as T;
  if (Array.isArray(old) && Array.isArray(fresh)) {
    let same = old.length === fresh.length;
    const out = fresh.map((item, i) => {
      const kept = keepSame(old[i], item);
      if (kept !== old[i]) same = false;
      return kept;
    });
    return (same ? old : out) as T;
  }
  if (isPlain(old) && isPlain(fresh)) {
    const keys = Object.keys(fresh);
    let same = keys.length === Object.keys(old).length;
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      out[k] = keepSame(old[k], fresh[k]);
      if (out[k] !== old[k] || !(k in old)) same = false;
    }
    return (same ? old : out) as T;
  }
  return fresh;
}
