import { GoogleGenAI } from "@google/genai";

/** Each request gives up after 2 min (Veo long-running ops are polled separately) and retries at most once. */
export const googleClient = (apiKey: string): GoogleGenAI =>
  new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 120_000, retryOptions: { attempts: 2, initialDelay: 2, maxDelay: 5 } },
  });
