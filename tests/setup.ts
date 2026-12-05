// Test defaults so modules importing `env` can load. Real values come from .env in dev/prod.
process.env.DATABASE_URL ??= "postgresql://muse@localhost:5433/muse_test";
process.env.MUSE_MASTER_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.SESSION_SECRET ??= "test-session-secret-at-least-32-chars!!";
process.env.S3_ENDPOINT ??= "http://localhost:9100";
process.env.S3_REGION ??= "auto";
process.env.S3_BUCKET ??= "muse";
process.env.S3_ACCESS_KEY_ID ??= "S3RVER";
process.env.S3_SECRET_ACCESS_KEY ??= "S3RVER";
process.env.GEMINI_TEXT_MODEL ??= "test-text";
process.env.GEMINI_IMAGE_MODEL ??= "test-image";
process.env.VIDEO_MODEL ??= "test-video";
process.env.GEMINI_TTS_MODEL ??= "test-tts";
process.env.AUDIO_MODE ??= "veo";
process.env.SCENE_SECONDS ??= "8";
process.env.ADMIN_EMAILS ??= "boss@muse.vn";
process.env.LIBRARY_EMAILS ??= "thu@muse.vn, Khach@Muse.vn";
