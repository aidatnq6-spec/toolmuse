import { describe, it, expect, vi } from "vitest";
import { getProfile, getUploadStatus, submitUpload, UploadPostError } from "@/lib/publish/uploadpost";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fake = (res: Response) => vi.fn<typeof fetch>().mockResolvedValue(res);

describe("getProfile", () => {
  it("splits connected channels from ones that need reconnecting", async () => {
    const f = fake(json(200, { success: true, profile: { username: "me", social_accounts: { tiktok: { handle: "a" }, youtube: { handle: "b" }, facebook: { reauth_required: true }, x: { handle: "c" }, instagram: null } } }));
    expect(await getProfile("k", "me", f)).toEqual({ connected: ["tiktok", "youtube"], reauth: ["facebook"] });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe("https://api.upload-post.com/api/uploadposts/users/me");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Apikey k");
  });

  it("says the profile was not found on 404", async () => {
    await expect(getProfile("k", "me", fake(json(404, { success: false })))).rejects.toThrow('Không tìm thấy hồ sơ "me" trên Upload-Post');
  });

  it("maps 401 to a bad key", async () => {
    await expect(getProfile("k", "me", fake(json(401, {})))).rejects.toThrow("Khóa Upload-Post không đúng hoặc đã bị thu hồi.");
  });
});

describe("submitUpload", () => {
  const input = { user: "me", platform: "tiktok" as const, video: Buffer.from("mp4"), fileName: "v.mp4", fields: { title: "Xin chào" }, idempotencyKey: "post1" };

  it("sends the video as a file, async, with the idempotency key", async () => {
    const f = fake(json(200, { success: true, request_id: "r1", total_platforms: 1 }));
    expect(await submitUpload("k", input, f)).toEqual({ requestId: "r1" });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe("https://api.upload-post.com/api/upload");
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("Idempotency-Key")).toBe("post1");
    expect(headers.get("Authorization")).toBe("Apikey k");
    const form = init?.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.getAll("platform[]")).toEqual(["tiktok"]);
    expect(form.get("user")).toBe("me");
    expect(form.get("async_upload")).toBe("true");
    expect(form.get("title")).toBe("Xin chào");
    expect(form.get("video")).toBeInstanceOf(Blob);
  });

  it("maps 403 to the plan not allowing that channel", async () => {
    await expect(submitUpload("k", { ...input, platform: "youtube" }, fake(json(403, {})))).rejects.toThrow("Gói Upload-Post hiện tại không cho đăng lên YouTube.");
  });

  it("maps 429 to the monthly limit", async () => {
    await expect(submitUpload("k", input, fake(json(429, {})))).rejects.toThrow("Đã hết lượt đăng trong tháng của gói Upload-Post.");
  });

  it("keeps Upload-Post's code but never its raw text", async () => {
    const err = await submitUpload("k", input, fake(json(400, { success: false, error_code: "tiktok_privacy_unavailable", message: "secret k" }))).catch((e) => e);
    expect(err).toBeInstanceOf(UploadPostError);
    expect(err.code).toBe("tiktok_privacy_unavailable");
    expect(err.message).toBe("Đăng lên TikTok không thành công, vui lòng thử lại.");
    expect(err.message).not.toContain("secret");
  });

  it("maps a network failure to the generic channel error", async () => {
    const f = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));
    await expect(submitUpload("k", input, f)).rejects.toThrow("Đăng lên TikTok không thành công, vui lòng thử lại.");
  });
});

describe("getUploadStatus", () => {
  it("is done with the post link", async () => {
    const f = fake(json(200, { status: "completed", results: [{ platform: "tiktok", success: true, url: "https://t/1" }] }));
    expect(await getUploadStatus("k", "r1", f)).toEqual({ state: "done", url: "https://t/1" });
    expect(String(f.mock.calls[0][0])).toBe("https://api.upload-post.com/api/uploadposts/status?request_id=r1");
  });

  it("reads post_url when url is missing", async () => {
    const f = fake(json(200, { status: "completed", results: [{ platform: "tiktok", success: true, post_url: "https://t/2" }] }));
    expect(await getUploadStatus("k", "r1", f)).toMatchObject({ state: "done", url: "https://t/2" });
  });

  it("is pending while processing", async () => {
    expect(await getUploadStatus("k", "r1", fake(json(200, { status: "processing", results: [] })))).toEqual({ state: "pending" });
  });

  it("is failed with the platform's code", async () => {
    const f = fake(json(200, { status: "completed", results: [{ platform: "tiktok", success: false, message: "x", error_code: "tiktok_privacy_unavailable" }] }));
    expect(await getUploadStatus("k", "r1", f)).toMatchObject({ state: "failed", code: "tiktok_privacy_unavailable" });
  });

  it("is failed when the whole request failed", async () => {
    expect(await getUploadStatus("k", "r1", fake(json(200, { status: "failed", message: "boom" })))).toMatchObject({ state: "failed" });
  });
});
