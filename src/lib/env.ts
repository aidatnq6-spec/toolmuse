import { z } from "zod";

const masterKey = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "MUSE_MASTER_KEY must be 32 bytes base64");

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  MUSE_MASTER_KEY: masterKey,
  SESSION_SECRET: z.string().min(32),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  GEMINI_TEXT_MODEL: z.string().min(1),
  GEMINI_IMAGE_MODEL: z.string().min(1),
  /** OpenRouter image model used when Google refuses an image (quota, key, credit). */
  OPENROUTER_IMAGE_MODEL: z.string().min(1).default("google/gemini-2.5-flash-image"),
  /** Gemini Omni video model(s), comma-separated fallbacks. Veo was shut down on the Gemini API on 2026-10-22. */
  VIDEO_MODEL: z.string().min(1),
  GEMINI_TTS_MODEL: z.string().min(1),
  AUDIO_MODE: z.enum(["veo", "tts"]),
  /** Gemini Omni clips are 3–15 s. */
  SCENE_SECONDS: z.coerce.number().int().min(3).max(15),
  /** "mock": scene images/videos made locally from the uploaded photos (script + caption still Gemini).
   *  "offline": like mock, and the script + caption come from local templates too (no Google call at all). */
  MEDIA_MODE: z.enum(["google", "mock", "offline"]).default("google"),
  /** Comma-separated emails allowed into /quan-tri (case-insensitive). Empty: nobody. */
  ADMIN_EMAILS: z.string().default(""),
  /** Public address of Muse (e.g. https://muse.example.vn) for the command that connects Claude. Unset: the request's own address. */
  MUSE_PUBLIC_URL: z.string().url().optional(),
  /** Bank receiving subscription transfers (code from vietqr.app/banks.json, e.g. MB, VCB). All three or nothing. */
  BANK_CODE: z.string().optional(),
  BANK_ACCOUNT: z.string().regex(/^[A-Za-z0-9]*$/).optional(),
  BANK_HOLDER: z.string().optional(),
  /** HMAC secret of the SePay webhook. Never print or log it. */
  SEPAY_WEBHOOK_SECRET: z.string().optional(),
  /** SePay API token for polling missed transactions. Optional: without it only the webhook is used. */
  SEPAY_API_TOKEN: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const fields = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${fields}`);
  }
  return result.data;
}

let cached: Env | undefined;
/** Lazily parsed so importing modules (and tests) don't fail before env is set. */
export const env: Env = new Proxy({} as Env, {
  get(_t, key: string) {
    cached ??= parseEnv(process.env);
    return cached[key as keyof Env];
  },
});
