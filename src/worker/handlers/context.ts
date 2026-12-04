import { db } from "@/lib/db";
import { getObject } from "@/lib/storage";
import { ProjectConfigSchema, type ProjectConfig } from "@/lib/project/options";
import { UserError } from "@/lib/google/errors";
import type { RefImage } from "@/lib/google/script";
import { productCtx, type ProductCtx } from "@/lib/project/product";

export type ProjectContext = {
  project: { id: string; userId: string; status: string; globalStyle: string };
  config: ProjectConfig;
  refs: { character: RefImage[]; product: RefImage[] };
  /** Product name and which reference photos exist; decides the prompt mode. */
  product: ProductCtx;
};

/** Loads a project's validated config and its reference images (characters first, then products, by order). */
export async function loadProjectContext(projectId: string): Promise<ProjectContext> {
  const project = await db.project.findUniqueOrThrow({
    where: { id: projectId },
    include: { assets: { orderBy: { order: "asc" } } },
  });
  const parsed = ProjectConfigSchema.safeParse(project.config);
  if (!parsed.success) throw new UserError("Hãy hoàn tất phần cấu hình trước");

  const load = async (kind: "character" | "product") =>
    Promise.all(
      project.assets
        .filter((a) => a.kind === kind)
        .map(async (a) => ({ mime: a.mime, data: await getObject(a.storageKey) })),
    );

  return {
    project: { id: project.id, userId: project.userId, status: project.status, globalStyle: project.globalStyle },
    config: parsed.data,
    refs: { character: await load("character"), product: await load("product") },
    product: productCtx(parsed.data, project.assets),
  };
}
