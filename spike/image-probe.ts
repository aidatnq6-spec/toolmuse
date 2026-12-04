// Spike: one 9:16 test image per candidate image model (no reference photos yet). Never prints the key.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { googleClient } from "@/lib/google/client";

async function main() {
  const row = await db.apiKey.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
  const ai = googleClient(decryptSecret(Buffer.from(row.ciphertext)));
  for (const model of process.argv.slice(2)) {
    const t0 = Date.now();
    try {
      const r = await ai.models.generateContent({
        model,
        contents: "Ảnh chụp chân thực khung dọc 9:16: cô gái Việt Nam 25 tuổi trong phòng khách ngày Tết, cầm con dê nhồi bông bằng nỉ nhung màu trắng sừng vàng, cười tươi nhìn camera, phong cách vlog.",
        config: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "9:16" } },
      });
      const part = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
      if (!part) { console.log(`${model}: no image (${r.candidates?.[0]?.finishReason})`); continue; }
      const file = `spike/out/${model}.png`;
      writeFileSync(file, Buffer.from(part.inlineData!.data!, "base64"));
      console.log(`${model}: OK ${Date.now() - t0} ms → ${file}`);
    } catch (e) {
      console.log(`${model}: ERR ${(e as { status?: number }).status} ${String((e as Error).message).slice(0, 160)}`);
    }
  }
}
main().then(() => process.exit(0));
