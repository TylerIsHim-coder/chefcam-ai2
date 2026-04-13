/**
 * Logs to the console on an interval while async work is in progress.
 * Timers only fire when the JS thread is idle; during a long synchronous
 * stretch (e.g. huge JSON.stringify) logs may pause until that work finishes.
 */
export function startPeriodicConsoleLog(
  tag: string,
  intervalMs: number,
  startedAt = Date.now()
): () => void {
  const id = setInterval(() => {
    const s = Math.round((Date.now() - startedAt) / 1000);
    console.log(`[ChefCam][${tag}] still running · ${s}s elapsed`);
  }, intervalMs);
  return () => clearInterval(id);
}
