import "dotenv/config";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { GoogleGenAI } from "@google/genai";

async function main() {
  const row = await db.apiKey.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
  const ai = new GoogleGenAI({ apiKey: decryptSecret(Buffer.from(row.ciphertext)), httpOptions: { apiVersion: "v1beta" } });
  for (const model of ["gemini-omni-1.2-flash", "gemini-omni-1.1-flash", "gemini-omni-flash-preview"]) {
    try {
      const r = await ai.interactions.create({ model, input: [{ type: "text", text: "A cat waves at the camera." }], response_format: { type: "video", aspect_ratio: "9:16", duration: "3s", resolution: "360p" } } as never, { timeout_ms: 120000 });
      console.log(model, "OK", JSON.stringify(r).slice(0, 200));
    } catch (e) {
      console.log(model, "ERR", (e as { status?: number }).status, String((e as Error).message).slice(0, 260));
    }
  }
}
main().then(() => process.exit(0));
