import { GoogleGenAI } from "@google/genai";

export const googleClient = (apiKey: string): GoogleGenAI => new GoogleGenAI({ apiKey });
