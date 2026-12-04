-- One key per (user, provider): "google" (Gemini API) and "openrouter". Existing keys become "google".
ALTER TABLE "ApiKey" ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'google';
DROP INDEX "ApiKey_userId_key";
CREATE UNIQUE INDEX "ApiKey_userId_provider_key" ON "ApiKey"("userId", "provider");
