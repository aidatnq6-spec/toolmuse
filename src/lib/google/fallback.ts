/** "a, b" → ["a", "b"]. Env model settings may list fallbacks in order. */
export const parseModelList = (value: string): string[] =>
  value.split(",").map((s) => s.trim()).filter(Boolean);

/**
 * Anything another model might succeed at (overload, rate limit, unknown model, timeout, network) is worth a retry
 * on the next model. A bad request, bad key or empty prepaid balance (400/401/402/403) fails the same way everywhere.
 */
function shouldFallBack(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  return !(status === 400 || status === 401 || status === 402 || status === 403);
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
