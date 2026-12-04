// Spike: one real Gemini Omni image-to-video call with the saved key. Writes spike/out/omni.mp4. Never prints the key.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { googleClient } from "@/lib/google/client";
import { generateSceneVideo } from "@/lib/google/video";
import { ProjectConfigSchema } from "@/lib/project/options";

async function main() {
  const row = await db.apiKey.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
  const key = decryptSecret(Buffer.from(row.ciphertext));
  const img = await sharp({ create: { width: 720, height: 1280, channels: 3, background: "#f3d9c4" } }).png().toBuffer();
  const config = ProjectConfigSchema.parse({ templateId: "review", faceMode: "lo_mat", visualStyle: "Vlog thực tế", mood: "Vui tươi, năng lượng", idea: "", productName: "Dê nỉ nhung", dialogue: true, region: process.argv[2] ?? "nam", voice: "nu", speechRate: 1, speechMode: "tu_nhien", sceneCount: 1 });
  const t0 = Date.now();
  try {
    const mp4 = await generateSceneVideo(googleClient(key), key, img, { description: "Cô gái Việt Nam cầm con dê nỉ trắng sừng vàng", camera: "trung cảnh", action: "giơ sản phẩm lên và nói", dialogue: "Mấy bạn ơi, con dê nỉ này xinh lắm luôn á!" }, config);
    writeFileSync(`spike/out/omni-${config.region}.mp4`, mp4);
    console.log(`OK ${Date.now() - t0} ms, ${mp4.length} bytes`);
  } catch (e) {
    console.log(`ERR after ${Date.now() - t0} ms:`, (e as { userMessage?: string }).userMessage ?? String((e as Error).message).slice(0, 300), (e as { cause?: unknown }).cause ?? "");
  }
}
main().then(() => process.exit(0));
