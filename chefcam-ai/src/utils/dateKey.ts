/** Local calendar date key for daily nutrition rollover (YYYY-MM-DD). */
export function getLocalDateKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Previous calendar day in local time (for streak continuity). */
export function getYesterdayDateKey(d = new Date()): string {
  const x = new Date(d);
  x.setDate(x.getDate() - 1);
  return getLocalDateKey(x);
}
