import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { getPublishTargets } from "@/lib/publish/settings";

/**
 * After approval: one Post + one publish job per connected channel. Posts are unique per render and channel and
 * only rows this call inserted get a job, so approving twice (or twice at once) never posts twice.
 * Returns how many posts were queued.
 */
export async function startPublishing(render: { id: string; projectId: string; outputKey: string | null }, userId: string): Promise<number> {
  if (!render.outputKey) return 0;
  const targets = await getPublishTargets(userId);
  if (!targets.length) return 0;
  const created = await db.post.createManyAndReturn({
    data: targets.map((platform) => ({ renderId: render.id, platform })),
    skipDuplicates: true,
  });
  for (const post of created) await enqueue({ userId, projectId: render.projectId, type: "publish", postId: post.id });
  return created.length;
}
