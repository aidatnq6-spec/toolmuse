import { notFound, withUser } from "@/lib/http";
import { getProjectStatus } from "@/lib/project/status";

type Ctx = { params: Promise<{ id: string }> };

/** Full wizard status; the UI polls this every 3 s while anything is queued or running. */
export const GET = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const status = await getProjectStatus(user.id, (await params).id);
    return status ? Response.json(status) : notFound();
  });
