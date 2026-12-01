import { KeyError } from "@/lib/apikey";

export type UserFacing = Error & { userMessage: string };

export class UserError extends Error {
  constructor(readonly userMessage: string, cause?: unknown) {
    super(userMessage, { cause });
    this.name = "UserError";
  }
}

export const MSG = {
  badScript: "Kịch bản lỗi, vui lòng lập lại",
  blockedPrompt: "Google từ chối nội dung, hãy sửa ý tưởng hoặc ảnh",
  blockedScene: "Google từ chối nội dung cảnh này, hãy sửa mô tả",
  badRequest: "Google không nhận yêu cầu này, vui lòng thử lại",
  network: "Không kết nối được Google, vui lòng thử lại",
  busy: "Google đang quá tải, vui lòng thử lại sau ít phút",
  noCredit: "Tài khoản Google hết tiền trả trước, hãy nạp thêm trong AI Studio",
  noModel: "Mô hình Google này không dùng được với tài khoản của bạn",
} as const;

/** Converts any error from a Google call into a user-facing one. Never includes the original message (it may echo the key). */
export function mapGoogleError(err: unknown): UserFacing {
  if ((err as { userMessage?: string })?.userMessage) return err as UserFacing;
  const status = (err as { status?: number })?.status;
  const raw = String((err as Error)?.message ?? "");
  if (status === 401 || status === 403 || (status === 400 && /api[ _]?key/i.test(raw))) return new KeyError("invalid");
  if (status === 402) return new UserError(MSG.noCredit);
  if (status === 404) return new UserError(MSG.noModel);
  if (status === 429) return new KeyError("quota");
  if (status === 400) return new UserError(MSG.badRequest);
  if (status === 503 || status === 500) return new UserError(MSG.busy);
  return new UserError(MSG.network);
}
