import { POST as startUpload } from "@/app/api/library/uploads/route";
import { POST as confirmUpload } from "@/app/api/library/uploads/confirm/route";
import { conceptJson, makeZip, skillMd } from "./zip";

export const json = (cookie: string, method: string, body?: unknown) =>
  new Request("http://localhost/x", { method, headers: { cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** Start an upload, PUT the zip to the signed URL, confirm. Returns the confirm response. */
export async function uploadZip(cookie: string, scope: "shared" | "mine", zip: Buffer): Promise<Response> {
  const start = await startUpload(json(cookie, "POST", { scope, size: zip.length }));
  if (!start.ok) return start;
  const { key, uploadUrl } = (await start.json()) as { key: string; uploadUrl: string };
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "application/zip" }, body: new Uint8Array(zip) });
  if (!put.ok) throw new Error(`PUT ${put.status}`);
  return confirmUpload(json(cookie, "POST", { scope, key }));
}

export const conceptZip = (over: Record<string, unknown> = {}) => makeZip({ "concept.json": conceptJson(over), "SKILL.md": skillMd(), "scripts/a.py": "print(1)" });
