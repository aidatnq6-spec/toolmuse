import { describe, it, expect, beforeEach } from "vitest";
import { GET, POST } from "@/app/api/mcp-key/route";
import { db } from "@/lib/db";
import { newMcpToken, userFromMcpToken } from "@/lib/mcp/auth";
import { resetDb } from "../helpers/db";
import { authedUser } from "../helpers/auth";
import { member } from "../helpers/billing";

beforeEach(resetDb);
const req = (cookie: string, method = "GET") => new Request("http://muse.local:3100/api/mcp-key", { method, headers: { cookie } });

describe("Claude connection codes", () => {
  it("look like mc_ + 43 base64url characters", () => {
    expect(newMcpToken().token).toMatch(/^mc_[A-Za-z0-9_-]{43}$/);
  });

  it("are shown once with the command; only the hash is stored; a new one replaces the old", async () => {
    const { user, cookie } = await member("thu@muse.vn");
    expect(await (await GET(req(cookie))).json()).toEqual({ allowed: true, hasKey: false, lastUsedAt: null, mcpUrl: "http://muse.local:3100/api/mcp" });
    const first = (await (await POST(req(cookie, "POST"))).json()) as { token: string; command: string };
    expect(first.command).toBe(`claude mcp add --scope user --transport http muse http://muse.local:3100/api/mcp --header "Authorization: Bearer ${first.token}"`);
    expect(JSON.stringify(await db.mcpKey.findMany())).not.toContain(first.token);
    expect((await userFromMcpToken(`Bearer ${first.token}`)) as { id: string }).toMatchObject({ id: user.id });
    expect((await db.mcpKey.findUniqueOrThrow({ where: { userId: user.id } })).lastUsedAt).not.toBeNull();

    const second = (await (await POST(req(cookie, "POST"))).json()) as { token: string };
    expect(await userFromMcpToken(`Bearer ${first.token}`)).toBeNull();
    expect(await userFromMcpToken(`Bearer ${second.token}`)).toMatchObject({ id: user.id });
    expect((await (await GET(req(cookie))).json()).hasKey).toBe(true);
  });

  it("are refused without a subscription; an existing code still names its owner (tools check access)", async () => {
    const la = await authedUser("la@muse.vn");
    const res = await POST(req(la.cookie, "POST"));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cần thuê bao Muse để dùng tính năng này" });
    expect((await (await GET(req(la.cookie))).json()).allowed).toBe(false);

    const { token, hash } = newMcpToken();
    await db.mcpKey.create({ data: { userId: la.user.id, tokenHash: hash } });
    expect(await userFromMcpToken(`Bearer ${token}`)).toMatchObject({ id: la.user.id });
    expect(await userFromMcpToken(null)).toBeNull();
    expect(await userFromMcpToken("Bearer mc_wrong")).toBeNull();
  });
});
