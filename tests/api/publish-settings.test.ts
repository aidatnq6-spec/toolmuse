import { describe, it, expect, vi, beforeEach } from "vitest";

const { getProfile } = vi.hoisted(() => ({ getProfile: vi.fn() }));
vi.mock("@/lib/publish/uploadpost", async (orig) => ({ ...(await orig<object>()), getProfile }));

import { GET, PUT } from "@/app/api/publish/settings/route";
import { POST as check } from "@/app/api/publish/settings/check/route";
import { getPublishTargets } from "@/lib/publish/settings";
import { getUserKey } from "@/lib/apikey";
import { UploadPostError } from "@/lib/publish/uploadpost";
import { db } from "@/lib/db";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";

const KEY = "upk_live_secret_key_9876";
const req = (cookie: string | null, method = "GET", body?: unknown) =>
  new Request("http://localhost/api/publish/settings", {
    method,
    headers: { ...(cookie ? { cookie } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(async () => {
  await resetDb();
  getProfile.mockReset();
});

describe("publish settings", () => {
  it("checks the profile, then saves key, profile and connected channels", async () => {
    const { user, cookie } = await authedUser();
    getProfile.mockResolvedValue({ connected: ["tiktok", "youtube"], reauth: ["facebook"] });
    const res = await PUT(req(cookie, "PUT", { apiKey: KEY, profile: "me", facebookPageId: "123" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ last4: "9876", profile: "me", facebookPageId: "123", platforms: ["tiktok", "youtube"], reauth: ["facebook"] });
    expect(getProfile).toHaveBeenCalledWith(KEY, "me");
    expect(await getUserKey(user.id, "uploadpost")).toBe(KEY);
    expect(await getPublishTargets(user.id)).toEqual(["tiktok", "youtube"]);
  });

  it("keeps the stored key when none is sent", async () => {
    const { user, cookie } = await authedUser();
    getProfile.mockResolvedValue({ connected: ["tiktok"], reauth: [] });
    await PUT(req(cookie, "PUT", { apiKey: KEY, profile: "me" }));
    getProfile.mockResolvedValue({ connected: ["tiktok", "facebook"], reauth: [] });
    const res = await PUT(req(cookie, "PUT", { profile: "me2" }));
    expect(res.status).toBe(200);
    expect(getProfile).toHaveBeenLastCalledWith(KEY, "me2");
    expect(await getPublishTargets(user.id)).toEqual(["tiktok", "facebook"]);
  });

  it("saves nothing when Upload-Post refuses the key", async () => {
    const { user, cookie } = await authedUser();
    getProfile.mockRejectedValue(new UploadPostError("Khóa Upload-Post không đúng hoặc đã bị thu hồi."));
    const res = await PUT(req(cookie, "PUT", { apiKey: KEY, profile: "me" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Khóa Upload-Post không đúng hoặc đã bị thu hồi.");
    expect(await db.apiKey.count({ where: { userId: user.id, provider: "uploadpost" } })).toBe(0);
    expect(await getPublishTargets(user.id)).toEqual([]);
  });

  it("rejects a profile name with spaces", async () => {
    const { cookie } = await authedUser();
    expect((await PUT(req(cookie, "PUT", { apiKey: KEY, profile: "a b" }))).status).toBe(400);
    expect(getProfile).not.toHaveBeenCalled();
  });

  it("needs a key before the first save", async () => {
    const { cookie } = await authedUser();
    const res = await PUT(req(cookie, "PUT", { profile: "me" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Bạn chưa nhập khóa Upload-Post");
  });

  it("check without a key says so", async () => {
    const { cookie } = await authedUser();
    const res = await check(req(cookie, "POST"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Bạn chưa nhập khóa Upload-Post");
  });

  it("check refreshes the connected channels", async () => {
    const { user, cookie } = await authedUser();
    getProfile.mockResolvedValue({ connected: ["tiktok"], reauth: [] });
    await PUT(req(cookie, "PUT", { apiKey: KEY, profile: "me" }));
    getProfile.mockResolvedValue({ connected: ["tiktok", "facebook", "youtube"], reauth: [] });
    const res = await check(req(cookie, "POST"));
    expect(await res.json()).toMatchObject({ platforms: ["tiktok", "facebook", "youtube"], reauth: [] });
    expect(await getPublishTargets(user.id)).toEqual(["tiktok", "facebook", "youtube"]);
  });

  it("GET shows settings without the full key", async () => {
    const { cookie } = await authedUser();
    getProfile.mockResolvedValue({ connected: ["youtube"], reauth: [] });
    await PUT(req(cookie, "PUT", { apiKey: KEY, profile: "me" }));
    const res = await GET(req(cookie));
    const text = await res.text();
    expect(text).not.toContain(KEY);
    expect(JSON.parse(text)).toMatchObject({ last4: "9876", profile: "me", facebookPageId: null, platforms: ["youtube"], reauth: [] });
  });

  it("GET before setup is empty", async () => {
    const { cookie } = await authedUser();
    expect(await (await GET(req(cookie))).json()).toEqual({ last4: null, profile: null, facebookPageId: null, platforms: [], reauth: [], checkedAt: null });
  });

  it("needs a login", async () => {
    expect((await GET(req(null))).status).toBe(401);
    expect((await PUT(req(null, "PUT", { profile: "me" }))).status).toBe(401);
    expect((await check(req(null, "POST"))).status).toBe(401);
  });
});
