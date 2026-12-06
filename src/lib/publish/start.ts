import { db } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { getPublishTargets } from "@/lib/publish/settings";
import { PUBLISH_MSG } from "@/lib/publish/uploadpost";

/**
 * After approval: one Post + one publish job per connected channel. Posts are unique per render and channel and
 * only rows this call inserted get a job, so approving twice (or twice at once) never posts twice.
 * Returns how many posts were queued; ones the queue refused are failed so they can be retried.
 */
export async function startPublishing(render: { id: string; projectId: string; outputKey: string | null }, userId: string): Promise<number> {
  if (!render.outputKey) return 0;
  const targets = await getPublishTargets(userId);
  if (!targets.length) return 0;
  const created = await db.post.createManyAndReturn({
    data: targets.map((platform) => ({ renderId: render.id, platform })),
    skipDuplicates: true,
  });
  let queued = 0;
  for (const post of created) {
    try {
      await enqueue({ userId, projectId: render.projectId, type: "publish", postId: post.id });
      queued++;
    } catch (err) {
      // Without a job the post would wait forever: fail it so "Thử lại" can queue it again.
      console.error(`[publish] enqueue failed for post ${post.id}:`, (err as Error).message);
      await db.post.update({ where: { id: post.id }, data: { status: "failed", error: PUBLISH_MSG.queueDown } });
    }
  }
  return queued;
}
