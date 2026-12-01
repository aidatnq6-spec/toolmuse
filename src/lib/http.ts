import type { User } from "@/generated/prisma/client";
import { userFromRequest } from "@/lib/auth/session";
import { db } from "@/lib/db";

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

export const isBusy = (status: string) => status === "queued" || status === "running";

/** The project if it belongs to the user, else null (callers answer 404 — never reveal other users' projects). */
export const getOwnedProject = (userId: string, projectId: string) =>
  db.project.findFirst({ where: { id: projectId, userId } });
