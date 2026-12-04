import sharp from "sharp";
import { db } from "@/lib/db";
import { putObject, projectKey } from "@/lib/storage";
import { saveUserKey } from "@/lib/apikey";

export const validConfig = {
  templateId: "review",
  faceMode: "lo_mat",
  visualStyle: "Vlog thực tế",
  mood: "Vui tươi, năng lượng",
  idea: "",
  productName: "Dê nỉ",
  dialogue: true,
  region: "nam",
  voice: "nu",
  speechRate: 1,
  speechMode: "tu_nhien",
  sceneCount: 4,
} as const;

export const jpeg = (color = "#0a0") =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: color } }).jpeg().toBuffer();

type Status = "idle" | "queued" | "running" | "done" | "failed";

let seq = 0;

/** User + configured project with one character and one product image stored in (fake) S3. */
export async function seedProject(opts: { sceneCount?: number; withAssets?: boolean; withKey?: boolean } = {}) {
  const user = await db.user.create({ data: { email: `u${++seq}-${Date.now()}@b.vn`, passwordHash: "x" } });
  if (opts.withKey !== false) await saveUserKey(user.id, "AIzaSyTESTKEY000000000000000000000000");
  const project = await db.project.create({
    data: { userId: user.id, title: "P", config: { ...validConfig, sceneCount: opts.sceneCount ?? 4 } },
  });
  if (opts.withAssets !== false) {
    for (const kind of ["character", "product"] as const) {
      const storageKey = projectKey(user.id, project.id, `${kind}/0.jpg`);
      await putObject(storageKey, await jpeg(), "image/jpeg");
      await db.asset.create({ data: { projectId: project.id, kind, storageKey, mime: "image/jpeg", order: 0 } });
    }
  }
  return { user, project };
}

/** Adds `n` scenes to a project with the given statuses. */
export async function seedScenes(
  projectId: string,
  n: number,
  data: Partial<{ imageStatus: Status; imageKey: string; videoStatus: Status; videoKey: string; dialogue: string }> = {},
) {
  const rows = [];
  for (let index = 0; index < n; index++) {
    rows.push(
      await db.scene.create({
        data: { projectId, index, description: `cảnh ${index}`, camera: "c", action: "a", dialogue: "lời", ...data },
      }),
    );
  }
  return rows;
}
