import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { startFakeS3 } from "../helpers/s3";
import { putObject, getObject, signedUrl, deleteObject, listOlderThan } from "@/lib/storage";

let stop: () => Promise<void>;
beforeAll(async () => {
  stop = await startFakeS3();
});
afterAll(() => stop());

describe("storage", () => {
  const key = "u/user1/p/proj1/test/file.bin";
  const bytes = Buffer.from([1, 2, 3, 250]);

  it("put then get returns the same bytes", async () => {
    await putObject(key, bytes, "application/octet-stream");
    expect((await getObject(key)).equals(bytes)).toBe(true);
  });

  it("signed URL serves the same bytes", async () => {
    const res = await fetch(await signedUrl(key));
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
  });

  it("signed URL with a Vietnamese download name uses an RFC 5987 UTF-8 filename", async () => {
    const res = await fetch(await signedUrl(key, 600, "Video Tết đẹp.mp4"));
    const cd = res.headers.get("content-disposition") ?? "";
    expect(cd).toContain("filename*=UTF-8''Video%20T%E1%BA%BFt%20%C4%91%E1%BA%B9p.mp4");
  });

  it("listOlderThan finds objects under a prefix last modified before a date", async () => {
    expect(await listOlderThan("u/user1/", new Date(Date.now() + 60_000))).toContain(key);
    expect(await listOlderThan("u/user1/", new Date(Date.now() - 60_000))).not.toContain(key);
  });

  it("returns the same signed URL for calls seconds apart so polling does not reload media", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-01T10:15:03Z"));
      const first = await signedUrl(key);
      vi.setSystemTime(new Date("2026-12-01T10:15:08Z"));
      expect(await signedUrl(key)).toBe(first);
    } finally {
      vi.useRealTimers();
    }
  });

  it("get after delete throws", async () => {
    await deleteObject(key);
    await expect(getObject(key)).rejects.toThrow();
  });
});
