import type { Runner } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** The build this runner is working on, or null (another runner's, not running, or its project is gone). */
export const runningBuildOf = (runner: Runner, buildId: string) =>
  db.build.findFirst({ where: { id: buildId, runnerId: runner.id, status: "running" } });

/** A build ended without a video: its project is no longer busy. */
export const releaseProjects = (projectIds: string[]) =>
  db.project.updateMany({ where: { id: { in: projectIds }, status: "rendering" }, data: { status: "draft" } });
