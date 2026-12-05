import { notFound, withUser } from "@/lib/http";
import { getBuildView } from "@/lib/build/status";

type Ctx = { params: Promise<{ id: string }> };

/** The project's latest build, polled by its page. */
export const GET = (req: Request, { params }: Ctx) =>
  withUser(req, async (user) => {
    const view = await getBuildView(user.id, (await params).id);
    return view ? Response.json(view) : notFound();
  });
