import { PassThrough, type Readable } from "node:stream";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";

let client: S3Client | undefined;
const s3 = () =>
  (client ??= new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    // Default "WHEN_SUPPORTED" signs a CRC32 of an empty body into presigned PUT URLs, so real S3/R2 refuse the actual file.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  }));

/** Key layout helper: u/<userId>/p/<projectId>/<rest> */
export const projectKey = (userId: string, projectId: string, rest: string) => `u/${userId}/p/${projectId}/${rest}`;

/** Key layout helper for "Tạo Ảnh" sets: u/<userId>/img/<setId>/<rest> */
export const imageSetKey = (userId: string, setId: string, rest: string) => `u/${userId}/img/${setId}/${rest}`;

/** Key layout helper for brand kits (logo, uploaded fonts): u/<userId>/brand/<rest> */
export const brandKey = (userId: string, rest: string) => `u/${userId}/brand/${rest}`;

export async function putObject(key: string, body: Buffer, mime: string): Promise<void> {
  await s3().send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: body, ContentType: mime }));
}

export async function getObject(key: string): Promise<Buffer> {
  const res = await s3().send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  return Buffer.from(await res.Body!.transformToByteArray());
}

/** RFC 5987 attachment header so Vietnamese filenames survive. */
export function contentDisposition(name: string): string {
  const ascii = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\x20-\x7e]|"/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

const SIGN_WINDOW_SEC = 30 * 60;

/**
 * Presigned GET URL valid for at least `seconds`. The signing time is rounded down to a 30-minute window,
 * so repeated calls (the wizard polls every 3 s) return the same URL and the browser does not reload media.
 */
export async function signedUrl(key: string, seconds = 3600, downloadName?: string): Promise<string> {
  const cmd = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: key,
    ResponseContentDisposition: downloadName ? contentDisposition(downloadName) : undefined,
  });
  const windowMs = SIGN_WINDOW_SEC * 1000;
  const signingDate = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  return getSignedUrl(s3(), cmd, { expiresIn: seconds + SIGN_WINDOW_SEC, signingDate });
}

/** Download name for a finished video. */
export const videoFileName = (title: string) => `${title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "video"}.mp4`;

/** Presigned PUT URL: the browser or Claude uploads straight to storage, never through Muse. */
export async function signedPutUrl(key: string, contentType: string, seconds = 3600, size?: number): Promise<string> {
  // With `size`, the exact byte count is signed: storage refuses a PUT of any other size.
  return getSignedUrl(s3(), new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, ContentType: contentType, ContentLength: size }), { expiresIn: seconds });
}

/** Size and type of an object, or null when it does not exist. */
export async function headObject(key: string): Promise<{ size: number; contentType?: string } | null> {
  try {
    const res = await s3().send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return { size: Number(res.ContentLength ?? 0), contentType: res.ContentType };
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || (e as Error).name === "NotFound" || (e as Error).name === "NoSuchKey") return null;
    throw e;
  }
}

/** Bytes start..end (inclusive) of an object. */
export async function readRange(key: string, start: number, end: number): Promise<Buffer> {
  const res = await s3().send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Range: `bytes=${start}-${end}` }));
  return Buffer.from(await res.Body!.transformToByteArray());
}

/** The object (or bytes from `start`, `length` of them) as a stream, without holding it in memory. */
export function objectStream(key: string, start = 0, length?: number): Readable {
  const out = new PassThrough();
  const range = `bytes=${start}-${length === undefined ? "" : start + length - 1}`;
  s3()
    .send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Range: range }))
    .then((res) => (res.Body as Readable).on("error", (e) => out.destroy(e)).pipe(out))
    .catch((e) => out.destroy(e));
  return out;
}

export async function copyObject(from: string, to: string): Promise<void> {
  await s3().send(new CopyObjectCommand({ Bucket: env.S3_BUCKET, CopySource: `${env.S3_BUCKET}/${from.split("/").map(encodeURIComponent).join("/")}`, Key: to }));
}

export async function deleteObject(key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
}

export async function listOlderThan(prefix: string, date: Date): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const res = await s3().send(
      new ListObjectsV2Command({ Bucket: env.S3_BUCKET, Prefix: prefix, ContinuationToken: token }),
    );
    for (const o of res.Contents ?? []) if (o.Key && o.LastModified && o.LastModified < date) keys.push(o.Key);
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}
