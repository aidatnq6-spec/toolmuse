import "dotenv/config";
import { db } from "@/lib/db";
import { createSession, SESSION_COOKIE } from "@/lib/auth/session";

async function main() {
  const projectId = process.argv[2];
  const project = await db.project.findUniqueOrThrow({ where: { id: projectId }, include: { renders: { orderBy: { createdAt: "desc" }, take: 1 } } });
  const cookie = `${SESSION_COOKIE}=${await createSession(project.userId)}`;
  const res = await fetch(`http://localhost:3100/api/renders/${project.renders[0].id}/caption`, { method: "POST", headers: { cookie } });
  const body = await res.json();
  console.log(res.status, body.caption ?? body.error);
  console.log((body.hashtags ?? []).join(" "));
}
main().then(() => process.exit(0));
