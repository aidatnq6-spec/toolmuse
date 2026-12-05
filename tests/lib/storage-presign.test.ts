import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { headObject, putObject, readRange, signedPutUrl } from "@/lib/storage";
import { startFakeS3 } from "../helpers/s3";

let stop: () => Promise<void>;
beforeAll(async () => void (stop = await startFakeS3()));
afterAll(() => stop());

describe("presigned uploads", () => {
  it("a PUT to the signed URL lands in storage", async () => {
    const url = await signedPutUrl("lib/incoming/u1/a.zip", "application/zip");
    const res = await fetch(url, { method: "PUT", headers: { "content-type": "application/zip" }, body: new TextEncoder().encode("hello zip") });
    expect(res.ok).toBe(true);
    expect(await headObject("lib/incoming/u1/a.zip")).toMatchObject({ size: 9 });
  });

  it("signs the exact size, so storage refuses a PUT of any other size", async () => {
    // s3rver does not check signatures against the body; S3/R2 do, so assert the size is part of the signature.
    const url = new URL(await signedPutUrl("lib/incoming/u1/c.zip", "application/zip", 3600, 9));
    expect(url.searchParams.get("X-Amz-SignedHeaders")?.split(";")).toContain("content-length");
    const unsized = new URL(await signedPutUrl("lib/incoming/u1/d.zip", "application/zip"));
    expect(unsized.searchParams.get("X-Amz-SignedHeaders")?.split(";")).not.toContain("content-length");
  });

  it("signs no checksum of an empty body (real S3/R2 would refuse the real file)", async () => {
    const url = new URL(await signedPutUrl("lib/incoming/u1/b.zip", "application/zip"));
    expect([...url.searchParams.keys()].filter((k) => /checksum/i.test(k))).toEqual([]);
  });

  it("headObject answers null for a missing key; readRange reads bytes start..end", async () => {
    expect(await headObject("lib/khong-co.zip")).toBeNull();
    await putObject("lib/r.bin", Buffer.from("0123456789"), "application/octet-stream");
    expect((await readRange("lib/r.bin", 2, 4)).toString()).toBe("234");
  });
});
