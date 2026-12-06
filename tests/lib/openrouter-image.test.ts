import { describe, it, expect, vi } from "vitest";
import { generateImageOpenRouter } from "@/lib/openrouter/image";
import { OR_MSG } from "@/lib/openrouter/video";
import { MSG } from "@/lib/google/errors";
import { NO_IMAGE } from "@/lib/google/image";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 7, 7]);
type Call = { url: string; init?: RequestInit };

function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}
const answer = (images: unknown[], finish = "stop") => ({ choices: [{ finish_reason: finish, message: { role: "assistant", content: "", images } }] });

describe("generateImageOpenRouter", () => {
  it("sends refs, prompt and aspect, returns the decoded image", async () => {
    const { fetch, calls } = fakeFetch(200, answer([{ type: "image_url", image_url: { url: `data:image/png;base64,${png.toString("base64")}` } }]));
    const out = await generateImageOpenRouter("sk-or-x", [Buffer.from("a"), Buffer.from("b")], "Cô gái cầm ly nước", "4:5", { fetchImpl: fetch });
    expect(out.equals(png)).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/\/api\/v1\/chat\/completions$/);
    expect((calls[0].init!.headers as Record<string, string>).Authorization).toBe("Bearer sk-or-x");
    const body = JSON.parse(String(calls[0].init!.body));
    expect(body.model).toBe("google/gemini-2.5-flash-image");
    expect(body.modalities).toEqual(["image", "text"]);
    expect(body.image_config).toEqual({ aspect_ratio: "4:5" });
    const content = body.messages[0].content as { type: string; text?: string; image_url?: { url: string } }[];
    expect(content.map((c) => c.type)).toEqual(["image_url", "image_url", "text"]);
    expect(content[0].image_url!.url).toBe(`data:image/jpeg;base64,${Buffer.from("a").toString("base64")}`);
    expect(content[2].text).toBe("Cô gái cầm ly nước");
  });

  it("maps 402 to the OpenRouter no-credit message and 401 to the invalid-key one", async () => {
    await expect(generateImageOpenRouter("k", [], "p", "1:1", { fetchImpl: fakeFetch(402, { error: { message: "Insufficient credits" } }).fetch })).rejects.toMatchObject({
      userMessage: OR_MSG.noCredit,
    });
    await expect(generateImageOpenRouter("k", [], "p", "1:1", { fetchImpl: fakeFetch(401, {}).fetch })).rejects.toMatchObject({ userMessage: OR_MSG.invalidKey });
  });

  it("content filter without an image is a blocked scene; an empty answer is NO_IMAGE", async () => {
    await expect(generateImageOpenRouter("k", [], "p", "1:1", { fetchImpl: fakeFetch(200, answer([], "content_filter")).fetch })).rejects.toMatchObject({
      userMessage: MSG.blockedScene,
    });
    await expect(generateImageOpenRouter("k", [], "p", "1:1", { fetchImpl: fakeFetch(200, answer([])).fetch })).rejects.toMatchObject({ userMessage: NO_IMAGE });
  });

  it("a network failure is a user-facing network error", async () => {
    const boom = (async () => {
      throw new Error("ECONNRESET sk-or-x");
    }) as unknown as typeof fetch;
    await expect(generateImageOpenRouter("sk-or-x", [], "p", "1:1", { fetchImpl: boom })).rejects.toMatchObject({ userMessage: OR_MSG.network });
  });

  it("names OpenRouter, not Google, when OpenRouter is busy or lacks the model", async () => {
    await expect(generateImageOpenRouter("k", [], "p", "1:1", { fetchImpl: fakeFetch(503, {}).fetch })).rejects.toMatchObject({ userMessage: OR_MSG.busy });
    await expect(generateImageOpenRouter("k", [], "p", "1:1", { fetchImpl: fakeFetch(404, {}).fetch })).rejects.toMatchObject({ userMessage: OR_MSG.noModel });
  });
});
