import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { env } from "@/lib/env";
import { jsonError } from "@/lib/http";
import { SOON } from "@/lib/library/access";
import { userFromMcpToken } from "@/lib/mcp/auth";
import { museMcpServer } from "@/lib/mcp/server";

/** Claude Code connects here (Streamable HTTP, stateless): a fresh server and transport per request. */
export async function POST(req: Request) {
  const user = await userFromMcpToken(req.headers.get("authorization"));
  if (!user) return jsonError("Mã kết nối Claude không hợp lệ", 401);
  if (user === "denied") return jsonError(SOON, 403);
  const baseUrl = env.MUSE_PUBLIC_URL ?? new URL(req.url).origin;
  const server = museMcpServer(user, baseUrl);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    void server.close();
  }
}

const notAllowed = () => new Response(null, { status: 405, headers: { allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
