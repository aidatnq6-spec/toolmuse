/** "a, b" → ["a", "b"]. Env model settings may list fallbacks in order. */
export const parseModelList = (value: string): string[] =>
  value.split(",").map((s) => s.trim()).filter(Boolean);

/** Overloaded, rate-limited, unknown-model and timed-out calls are worth trying on the next model. */
function shouldFallBack(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 503 || status === 429 || status === 404 || status === 500) return true;
  const name = (err as Error)?.name;
  return name === "TimeoutError" || name === "AbortError" || /timed? ?out/i.test(String((err as Error)?.message));
}

/** Runs `fn` with each model in turn until one succeeds; errors that a different model won't fix are thrown at once. */
export async function withModelFallback<T>(models: string[], fn: (model: string) => Promise<T>): Promise<T> {
  let last: unknown;
  for (const model of models) {
    try {
      return await fn(model);
    } catch (err) {
      last = err;
      if (!shouldFallBack(err)) throw err;
      console.warn(`[google] ${model} unavailable (${(err as { status?: number }).status ?? (err as Error).name}), trying next model`);
    }
  }
  throw last;
}
