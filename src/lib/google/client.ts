import { GoogleGenAI } from "@google/genai";

/** Each request gives up after 60 s and is not retried by the SDK: withModelFallback moves to the next model instead. */
export const googleClient = (apiKey: string): GoogleGenAI =>
  new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 60_000, retryOptions: { attempts: 1 } },
  });
