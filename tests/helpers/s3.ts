import S3rver from "s3rver";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Starts an in-process fake S3 on port 9100 (dev uses 9000) with bucket `muse`. Returns a stop function. */
export async function startFakeS3(port = 9100): Promise<() => Promise<void>> {
  const server = new S3rver({
    port,
    address: "127.0.0.1",
    silent: true,
    directory: mkdtempSync(join(tmpdir(), "muse-s3-")),
    configureBuckets: [{ name: "muse", configs: [] }],
  });
  await server.run();
  return () => server.close();
}
