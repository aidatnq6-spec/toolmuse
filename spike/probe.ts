// Spike: count all models, and probe Veo + TTS + JSON script on the saved key. Never prints the key.
import "dotenv/config";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { googleClient } from "@/lib/google/client";

async function main() {
  const row = await db.apiKey.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
  const ai = googleClient(decryptSecret(Buffer.from(row.ciphertext)));
  const names: string[] = [];
  for await (const m of await ai.models.list({ config: { pageSize: 100 } })) names.push((m.name ?? "").replace("models/", ""));
  console.log(`total models: ${names.length}`);
  console.log("other (non-gemini):", names.filter((n) => !/^gemini/.test(n)).join(", "));
  for (const model of ["veo-3.1-generate-preview", "veo-3.0-generate-001", "veo-3.1-fast-generate-preview"]) {
    try {
      await ai.models.get({ model });
      console.log(`${model}: available`);
    } catch (e) {
      console.log(`${model}: ${(e as { status?: number }).status ?? "?"} ${String((e as Error).message).slice(0, 120)}`);
    }
  }
  const t0 = Date.now();
  const r = await ai.models.generateContent({
    model: process.argv[2] ?? "gemini-3.5-flash",
    contents: "Viết 1 câu thoại ngắn giọng miền Nam (Sài Gòn) review con dê nỉ trang trí Tết. Trả JSON {\"dialogue\": string}.",
    config: { responseMimeType: "application/json" },
  });
  console.log(`${process.argv[2] ?? "gemini-3.5-flash"} (${Date.now() - t0} ms):`, r.text);
}
main().then(() => process.exit(0), (e) => { console.error("ERR", (e as { status?: number }).status, String(e?.message ?? e).slice(0, 300)); process.exit(1); });
