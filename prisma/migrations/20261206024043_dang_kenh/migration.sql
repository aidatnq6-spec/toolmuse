-- CreateEnum
CREATE TYPE "SocialPlatform" AS ENUM ('tiktok', 'facebook', 'youtube');

-- AlterEnum
ALTER TYPE "JobType" ADD VALUE 'publish';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "postId" TEXT;

-- CreateTable
CREATE TABLE "Post" (
    "id" TEXT NOT NULL,
    "renderId" TEXT NOT NULL,
    "platform" "SocialPlatform" NOT NULL,
    "status" "StepStatus" NOT NULL DEFAULT 'queued',
    "visibility" TEXT,
    "requestId" TEXT,
    "url" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedAt" TIMESTAMP(3),

    CONSTRAINT "Post_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublishSettings" (
    "userId" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "facebookPageId" TEXT,
    "platforms" "SocialPlatform"[],
    "checkedAt" TIMESTAMP(3),

    CONSTRAINT "PublishSettings_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Post_renderId_platform_key" ON "Post"("renderId", "platform");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_renderId_fkey" FOREIGN KEY ("renderId") REFERENCES "Render"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublishSettings" ADD CONSTRAINT "PublishSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;
