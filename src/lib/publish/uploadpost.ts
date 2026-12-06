import { UserError } from "@/lib/google/errors";
import { PLATFORMS, PLATFORM_LABEL, type Platform } from "@/lib/publish/platforms";

/** Upload-Post (https://docs.upload-post.com): one API that posts to TikTok, Facebook Pages and YouTube for us. */
const BASE = "https://api.upload-post.com";

export { PLATFORMS, PLATFORM_LABEL, type Platform } from "@/lib/publish/platforms";

export const PUBLISH_MSG = {
  badKey: "Khóa Upload-Post không đúng hoặc đã bị thu hồi.",
  planBlocks: (p: Platform) => `Gói Upload-Post hiện tại không cho đăng lên ${PLATFORM_LABEL[p]}.`,
  monthlyLimit: "Đã hết lượt đăng trong tháng của gói Upload-Post.",
  reconnect: (p: Platform) => `${PLATFORM_LABEL[p]} cần kết nối lại trên Upload-Post.`,
  failed: (p: Platform) => `Đăng lên ${PLATFORM_LABEL[p]} không thành công, vui lòng thử lại.`,
  noKey: "Bạn chưa nhập khóa Upload-Post",
  videoGone: "Video đã hết hạn lưu trữ, hãy ghép lại.",
  timeout: "Upload-Post chưa báo kết quả sau 20 phút, hãy kiểm tra trên kênh trước khi thử lại.",
  notApproved: "Video chưa được duyệt nên không đăng",
  queueDown: "Chưa xếp được việc đăng, hãy bấm Thử lại",
  profileNotFound: (username: string) => `Không tìm thấy hồ sơ "${username}" trên Upload-Post`,
  unreachable: "Không kết nối được Upload-Post, vui lòng thử lại",
} as const;

/** A user-facing error that also carries Upload-Post's machine code (e.g. `tiktok_privacy_unavailable`). */
export class UploadPostError extends UserError {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "UploadPostError";
  }
}

type Body = Record<string, unknown>;
const codeOf = (body: Body | null) => {
  const c = body?.error_code ?? body?.code;
  return typeof c === "string" ? c : undefined;
};
const RECONNECT_CODES = /not_connected|reauth|no_account|account_not_found/i;

/** Message for a platform that refused a post (from its Upload-Post code). */
export const failureMessage = (platform: Platform, code?: string) =>
  code && RECONNECT_CODES.test(code) ? PUBLISH_MSG.reconnect(platform) : PUBLISH_MSG.failed(platform);

/** Non-2xx → Vietnamese error. Never copies Upload-Post's text (it could echo the key). */
function mapError(status: number, body: Body | null, platform?: Platform): UploadPostError {
  const code = codeOf(body);
  if (status === 401) return new UploadPostError(PUBLISH_MSG.badKey, code);
  if (status === 429) return new UploadPostError(PUBLISH_MSG.monthlyLimit, code);
  if (platform && status === 403) return new UploadPostError(PUBLISH_MSG.planBlocks(platform), code);
  return new UploadPostError(platform ? failureMessage(platform, code) : PUBLISH_MSG.unreachable, code);
}

/** Network or server trouble (no answer, 5xx, 429): the request may still be fine on Upload-Post's side. */
export const isTransient = (err: unknown) => {
  const status = (err as { status?: number }).status;
  return status === undefined || status >= 500 || status === 429;
};

const CALL_TIMEOUT_MS = 60_000;
const UPLOAD_TIMEOUT_MS = 10 * 60_000;

async function call(fetchImpl: typeof fetch, url: string, init: RequestInit, platform?: Platform, timeoutMs = CALL_TIMEOUT_MS): Promise<Body> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new UploadPostError(platform ? PUBLISH_MSG.failed(platform) : PUBLISH_MSG.unreachable);
  }
  const body = (await res.json().catch(() => null)) as Body | null;
  if (!res.ok) throw Object.assign(mapError(res.status, body, platform), { status: res.status });
  return body ?? {};
}

const auth = (apiKey: string) => ({ Authorization: `Apikey ${apiKey}` });

/** Which of our three channels the profile has connected, and which need reconnecting. */
export async function getProfile(apiKey: string, username: string, fetchImpl: typeof fetch = fetch): Promise<{ connected: Platform[]; reauth: Platform[] }> {
  let body: Body;
  try {
    body = await call(fetchImpl, `${BASE}/api/uploadposts/users/${encodeURIComponent(username)}`, { headers: auth(apiKey) });
  } catch (err) {
    if ((err as { status?: number }).status === 404) throw new UploadPostError(PUBLISH_MSG.profileNotFound(username));
    throw err;
  }
  const profile = (body.profile ?? body) as Body;
  const accounts = (profile.social_accounts ?? {}) as Record<string, unknown>;
  const connected: Platform[] = [];
  const reauth: Platform[] = [];
  for (const p of PLATFORMS) {
    const acc = accounts[p];
    if (!acc || typeof acc !== "object") continue;
    ((acc as Body).reauth_required ? reauth : connected).push(p);
  }
  return { connected, reauth };
}

export type UploadInput = {
  user: string;
  platform: Platform;
  video: Buffer;
  fileName: string;
  fields: Record<string, string>;
  idempotencyKey: string;
};

/** Sends the MP4 as a file (works even when our storage is not reachable from the internet), async. */
export async function submitUpload(apiKey: string, input: UploadInput, fetchImpl: typeof fetch = fetch): Promise<{ requestId: string }> {
  const form = new FormData();
  form.append("user", input.user);
  form.append("platform[]", input.platform);
  form.append("async_upload", "true");
  for (const [k, v] of Object.entries(input.fields)) form.append(k, v);
  form.append("video", new Blob([new Uint8Array(input.video)], { type: "video/mp4" }), input.fileName);
  const body = await call(
    fetchImpl,
    `${BASE}/api/upload`,
    { method: "POST", headers: { ...auth(apiKey), "Idempotency-Key": input.idempotencyKey }, body: form },
    input.platform,
    UPLOAD_TIMEOUT_MS,
  );
  const requestId = body.request_id;
  if (typeof requestId !== "string" || !requestId) throw new UploadPostError(PUBLISH_MSG.failed(input.platform), codeOf(body));
  return { requestId };
}

export type UploadStatus = { state: "pending" | "done" | "failed"; url?: string; code?: string; message?: string };

/** One poll of an async upload (a request we send always targets a single platform). */
export async function getUploadStatus(apiKey: string, requestId: string, fetchImpl: typeof fetch = fetch): Promise<UploadStatus> {
  const body = await call(fetchImpl, `${BASE}/api/uploadposts/status?request_id=${encodeURIComponent(requestId)}`, { headers: auth(apiKey) });
  const result = (Array.isArray(body.results) ? body.results[0] : undefined) as Body | undefined;
  if (result && result.success === false) return { state: "failed", code: codeOf(result), message: typeof result.message === "string" ? result.message : undefined };
  if (body.status === "failed") return { state: "failed", code: codeOf(body) };
  if (body.status === "completed" && result?.success) {
    const url = result.url ?? result.post_url;
    return typeof url === "string" ? { state: "done", url } : { state: "done" };
  }
  return { state: "pending" };
}
