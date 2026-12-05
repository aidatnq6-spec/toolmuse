/** Calls `fn` until it succeeds, waiting `delayMs` between tries: Muse may still be starting when the runner does. */
export async function untilOk<T>(fn: () => Promise<T>, onError: (e: Error, attempt: number) => void, delayMs = 5_000): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      onError(e as Error, attempt);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
