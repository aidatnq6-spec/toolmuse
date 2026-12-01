import { GoogleGenAI, type GoogleGenAIOptions } from "@google/genai";

/**
 * v1beta: Gemini Omni video (Interactions API) is only served there.
 * Each request gives up after 60 s (video calls pass their own longer timeout) and is not retried by the SDK:
 * withModelFallback moves to the next model instead.
 */
export const googleClientOptions = (apiKey: string): GoogleGenAIOptions => ({
  apiKey,
  httpOptions: { apiVersion: "v1beta", timeout: 60_000, retryOptions: { attempts: 1 } },
});

export const googleClient = (apiKey: string): GoogleGenAI => new GoogleGenAI(googleClientOptions(apiKey));
