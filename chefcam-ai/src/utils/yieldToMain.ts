/**
 * Yields once so the JS runtime can flush timers, touch events, and layout
 * before continuing with CPU-heavy work on the same thread.
 */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof setImmediate === 'function') {
      setImmediate(resolve);
    } else {
      setTimeout(resolve, 0);
    }
  });
}
