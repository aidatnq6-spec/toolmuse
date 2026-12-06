import { ZodError } from "zod";
import { UserError } from "@/lib/google/errors";
import { jsonError } from "@/lib/http";

export const KIT_NOT_FOUND = "Không tìm thấy thương hiệu";
export const FONT_NOT_FOUND = "Không tìm thấy font";

/** Maps brand errors to JSON responses: not-found messages to 404, other user errors and bad input to 400; anything else is rethrown. */
export function brandError(e: unknown): Response {
  if (e instanceof UserError) return jsonError(e.message, e.message === KIT_NOT_FOUND || e.message === FONT_NOT_FOUND ? 404 : 400);
  if (e instanceof ZodError) return jsonError(e.issues[0]?.message ?? "Dữ liệu không hợp lệ", 400);
  throw e;
}

/** Runs `fn`, turning brand errors into responses. */
export async function brandResponse(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    return brandError(e);
  }
}
