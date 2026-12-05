// Local fake S3 for development on machines without Docker/MinIO. Credentials: S3RVER / S3RVER.
import S3rver from "s3rver";

// The browser PUTs template zips straight to storage (presigned URL), so the bucket must allow the dev origin,
// like the R2 CORS rule in docs/deploy.md. Without it s3rver refuses the preflight and the upload fails.
const CORS = `<CORSConfiguration>
  <CORSRule>
    <AllowedOrigin>http://localhost:3100</AllowedOrigin>
    <AllowedOrigin>http://127.0.0.1:3100</AllowedOrigin>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <MaxAgeSeconds>3600</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`;

const server = new S3rver({
  port: 9000,
  address: "127.0.0.1",
  directory: "storage-dev/s3",
  configureBuckets: [{ name: "muse", configs: [CORS] }],
  allowMismatchedSignatures: false,
});
server.run().then(() => console.log("fake S3 on http://127.0.0.1:9000 (bucket: muse)"));
