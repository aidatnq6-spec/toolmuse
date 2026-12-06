import { brandResponse } from "@/lib/brand/respond";
import { deleteFont } from "@/lib/brand/uploads";
import { withUser } from "@/lib/http";

export const DELETE = (req: Request, { params }: { params: Promise<{ id: string }> }) =>
  withUser(req, (user) =>
    brandResponse(async () => {
      await deleteFont(user.id, (await params).id);
      return Response.json({ ok: true });
    }),
  );
