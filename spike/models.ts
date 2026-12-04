// Spike (throwaway): list models the most recently saved key can use. Never prints the key.
import "dotenv/config";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { googleClient } from "@/lib/google/client";

async function main() {
  const row = await db.apiKey.findFirst({ orderBy: { createdAt: "desc" }, include: { user: { select: { email: true } } } });
  if (!row) throw new Error("no saved key");
  console.log(`key of ${row.user.email} (••••${row.last4})`);
  const ai = googleClient(decryptSecret(Buffer.from(row.ciphertext)));
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  const out: string[] = [];
  for await (const m of pager) {
    const name = (m.name ?? "").replace("models/", "");
    if (/gemini|veo|imagen/i.test(name)) out.push(`${name}\t${(m.supportedActions ?? []).join(",")}`);
  }
  console.log(out.sort().join("\n"));
}
main().then(() => process.exit(0), (e) => { console.error(String(e?.message ?? e).slice(0, 300)); process.exit(1); });
