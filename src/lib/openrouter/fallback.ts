import { KeyError, getUserKey } from "@/lib/apikey";
import { MSG } from "@/lib/google/errors";

export type Via = "google" | "openrouter";

const FALLBACK_MESSAGES = new Set<string>([MSG.noCredit, MSG.noModel]);

/** Google errors OpenRouter can get around: quota, a refused key, no credit, an unavailable model. Not blocks, busy or network. */
export function canFallBack(err: unknown): boolean {
  if (err instanceof KeyError) return err.reason === "quota" || err.reason === "invalid";
  const message = (err as { userMessage?: string })?.userMessage;
  return !!message && FALLBACK_MESSAGES.has(message);
}

/**
 * Runs the Google call; if Google refuses with an error OpenRouter can get around and the user saved an
 * OpenRouter key, runs the OpenRouter call instead. Without that key the Google error stands.
 */
export async function withOpenRouterFallback<T>(
  userId: string,
  google: () => Promise<T>,
  openrouter: (orKey: string) => Promise<T>,
): Promise<{ value: T; via: Via }> {
  try {
    return { value: await google(), via: "google" };
  } catch (err) {
    if (!canFallBack(err)) throw err;
    const orKey = await getUserKey(userId, "openrouter");
    if (!orKey) throw err;
    return { value: await openrouter(orKey), via: "openrouter" };
  }
}
