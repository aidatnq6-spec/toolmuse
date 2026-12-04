// Local fake S3 for development on machines without Docker/MinIO. Credentials: S3RVER / S3RVER.
import S3rver from "s3rver";

const server = new S3rver({
  port: 9000,
  address: "127.0.0.1",
  directory: "storage-dev/s3",
  configureBuckets: [{ name: "muse", configs: [] }],
  allowMismatchedSignatures: false,
});
server.run().then(() => console.log("fake S3 on http://127.0.0.1:9000 (bucket: muse)"));
