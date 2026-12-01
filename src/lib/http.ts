import type { User } from "@/generated/prisma/client";
import { userFromRequest } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export const jsonError = (error: string, status: number) => Response.json({ error }, { status });
export const unauthorized = () => jsonError("Vui lòng đăng nhập", 401);
export const notFound = () => jsonError("Không tìm thấy", 404);

/** Runs `fn` with the logged-in user, or returns 401. */
export async function withUser(req: Request, fn: (user: User) => Promise<Response>): Promise<Response> {
  const user = await userFromRequest(req);
  return user ? fn(user) : unauthorized();
}

/** The scene if its project belongs to the user, else null. */
export const getOwnedScene = (userId: string, sceneId: string) =>
  db.scene.findFirst({ where: { id: sceneId, project: { userId } } });

/** 400 response if the user has not saved a Google key yet, else null. Lets routes fail fast before queueing work. */
export async function requireApiKey(userId: string): Promise<Response | null> {
  if (env.MEDIA_MODE === "offline") return null;
  const key = await db.apiKey.findUnique({ where: { userId_provider: { userId, provider: "google" } }, select: { id: true } });
  return key ? null : jsonError("Bạn chưa nhập API key", 400);
}

/** 400 if the project's video source needs an OpenRouter key the user has not saved. */
export async function requireVideoKey(userId: string, projectConfig: unknown): Promise<Response | null> {
  const provider = (projectConfig as { videoProvider?: string } | null)?.videoProvider;
  if (provider !== "openrouter") return null;
  const key = await db.apiKey.findUnique({ where: { userId_provider: { userId, provider: "openrouter" } }, select: { id: true } });
  return key ? null : jsonError("Bạn chưa nhập API key OpenRouter", 400);
}

export const isBusy = (status: string) => status === "queued" || status === "running";

/** The project if it belongs to the user, else null (callers answer 404 — never reveal other users' projects). */
export const getOwnedProject = (userId: string, projectId: string) =>
  db.project.findFirst({ where: { id: projectId, userId } });

/** True while this scene's image/video is being made or a merge of its project is running. */
export async function sceneMediaBusy(scene: { projectId: string; imageStatus: string; videoStatus: string }): Promise<boolean> {
  if (isBusy(scene.imageStatus) || isBusy(scene.videoStatus)) return true;
  return (await db.render.count({ where: { projectId: scene.projectId, status: { in: ["queued", "running"] } } })) > 0;
}
