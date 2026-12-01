import "dotenv/config";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { GoogleGenAI } from "@google/genai";

async function main() {
  const row = await db.apiKey.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
  const ai = new GoogleGenAI({ apiKey: decryptSecret(Buffer.from(row.ciphertext)), httpOptions: { timeout: 60_000 } });
  for (const model of ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite"]) {
    const t0 = Date.now();
    try {
      const r = await ai.models.generateContent({ model, contents: "Trả JSON {\"ok\": true}", config: { responseMimeType: "application/json" } });
      console.log(model, Date.now() - t0, "ms", r.text);
    } catch (e) {
      console.log(model, Date.now() - t0, "ms ERR", (e as { status?: number }).status, String((e as Error).message).slice(0, 150));
    }
  }
}
main().then(() => process.exit(0));
