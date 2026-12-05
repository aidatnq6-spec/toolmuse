import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { POST, GET } from "@/app/api/mcp/route";
import { db } from "@/lib/db";
import { newMcpToken } from "@/lib/mcp/auth";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { subscribe } from "../helpers/billing";
import { startFakeS3 } from "../helpers/s3";
import { conceptZip, uploadZip } from "../helpers/library";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());
beforeEach(resetDb);

const rpc = (token: string | null, method: string, params: object = {}) =>
  POST(
    new Request("http://muse.local/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
async function tokenFor(email: string, subscribed = true) {
  const { user, cookie } = await authedUser(email);
  if (subscribed) await subscribe(user.id);
  const { token, hash } = newMcpToken();
  await db.mcpKey.create({ data: { userId: user.id, tokenHash: hash } });
  return { token, cookie };
}
const result = async (res: Response) => ((await res.json()) as { result: Record<string, unknown> }).result;

describe("/api/mcp", () => {
  it("refuses a missing or wrong code", async () => {
    const none = await rpc(null, "tools/list");
    expect(none.status).toBe(401);
    expect(await none.json()).toEqual({ error: "Mã kết nối Claude không hợp lệ" });
    expect((await rpc("mc_wrong", "tools/list")).status).toBe(401);
    expect((await GET()).status).toBe(405);
  });

  it("an expired user's code still connects", async () => {
    const la = await tokenFor("la@muse.vn", false);
    expect((await rpc(la.token, "tools/list")).status).toBe(200);
  });

  it("introduces itself as muse, with instructions", async () => {
    const { token } = await tokenFor("thu@muse.vn");
    const r = await result(await rpc(token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } }));
    expect((r.serverInfo as { name: string }).name).toBe("muse");
    expect(r.instructions).toContain("bao_tien_do");
  });

  it("offers the six tools and runs them for the code's owner", async () => {
    const boss = await authedUser("boss@muse.vn");
    await uploadZip(boss.cookie, "shared", await conceptZip());
    const { token } = await tokenFor("thu@muse.vn");
    const tools = (await result(await rpc(token, "tools/list"))).tools as { name: string }[];
    expect(tools.map((t) => t.name).sort()).toEqual(["bao_loi", "bao_tien_do", "bat_dau_dung", "danh_sach_mau", "lay_link_gui_video", "xac_nhan_video"]);

    const list = await result(await rpc(token, "tools/call", { name: "danh_sach_mau", arguments: {} }));
    expect(JSON.parse((list.content as { text: string }[])[0].text).mau[0].slug).toBe("concept-02-lam-phat-long");

    const bad = await result(await rpc(token, "tools/call", { name: "bat_dau_dung", arguments: { mau: "khong-co" } }));
    expect(bad).toMatchObject({ isError: true, content: [{ type: "text", text: "Không tìm thấy mẫu" }] });

    const started = await result(await rpc(token, "tools/call", { name: "bat_dau_dung", arguments: { mau: "concept-02-lam-phat-long", thu_muc: "E:/x" } }));
    const data = JSON.parse((started.content as { text: string }[])[0].text) as { du_an_url: string };
    expect(data.du_an_url.startsWith("http://muse.local/du-an/")).toBe(true);
    expect(JSON.stringify(started)).not.toContain(token);
  });
});
