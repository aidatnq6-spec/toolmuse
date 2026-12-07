import { enqueue } from "@/lib/jobs/queue";

/**
 * Queues the 20-frame contact sheet of a render that just became done. Never throws: the sheet is a nicety,
 * so a failed enqueue must not fail the render, the upload or the request that finished it.
 */
export async function enqueueRenderSheet(render: { id: string; projectId: string }, userId: string): Promise<void> {
  try {
    await enqueue({ userId, projectId: render.projectId, renderId: render.id, type: "render_sheet" });
  } catch (err) {
    console.error(`[render-sheet] could not queue the sheet for render ${render.id}:`, (err as Error)?.message);
  }
}
