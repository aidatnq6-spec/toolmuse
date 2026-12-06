import { db } from "@/lib/db";
import { notFound, withUser } from "@/lib/http";
import { getImageSet } from "@/lib/images/status";
import { deleteObject, imageSetKey, listOlderThan } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

/** The set and its images; the page polls this while any image is being made. */
export const GET = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const set = await getImageSet(user.id, (await params).id);
    return set ? Response.json(set) : notFound();
  });

/** Deletes the set (images, photos and jobs cascade) and every stored file. Jobs still running finish quietly. */
export const DELETE = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const id = (await params).id;
    const { count } = await db.imageSet.deleteMany({ where: { id, userId: user.id } });
    if (!count) return notFound();
    try {
      const tomorrow = new Date(Date.now() + 86_400_000); // "older than tomorrow" = every file
      for (const key of await listOlderThan(imageSetKey(user.id, id, ""), tomorrow)) await deleteObject(key);
    } catch (err) {
      // The set is already gone for the user; leftover files only cost storage.
      console.error(`[image-sets] files of deleted set ${id} not fully removed:`, err);
    }
    return Response.json({ ok: true });
  });
