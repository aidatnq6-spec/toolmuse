-- CreateEnum
CREATE TYPE "ImagePurpose" AS ENUM ('post', 'ad', 'thumbnail');

-- CreateEnum
CREATE TYPE "ImageAssetKind" AS ENUM ('character', 'product', 'logo');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "JobType" ADD VALUE 'image_ideas';
ALTER TYPE "JobType" ADD VALUE 'image_gen';
ALTER TYPE "JobType" ADD VALUE 'image_text';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "imageId" TEXT,
ADD COLUMN     "imageSetId" TEXT,
ALTER COLUMN "projectId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ImageSet" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" "ImagePurpose" NOT NULL,
    "prompt" TEXT NOT NULL,
    "aspectRatio" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "withText" BOOLEAN NOT NULL,
    "textPosition" TEXT NOT NULL DEFAULT 'duoi',
    "status" "StepStatus" NOT NULL DEFAULT 'queued',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImageSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImageSetAsset" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "kind" "ImageAssetKind" NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "ImageSetAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeneratedImage" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "idea" TEXT NOT NULL,
    "headline" TEXT,
    "subline" TEXT,
    "textPosition" TEXT,
    "status" "StepStatus" NOT NULL DEFAULT 'queued',
    "baseKey" TEXT,
    "outputKey" TEXT,
    "error" TEXT,

    CONSTRAINT "GeneratedImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GeneratedImage_setId_index_key" ON "GeneratedImage"("setId", "index");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_imageSetId_fkey" FOREIGN KEY ("imageSetId") REFERENCES "ImageSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "GeneratedImage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageSet" ADD CONSTRAINT "ImageSet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageSetAsset" ADD CONSTRAINT "ImageSetAsset_setId_fkey" FOREIGN KEY ("setId") REFERENCES "ImageSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneratedImage" ADD CONSTRAINT "GeneratedImage_setId_fkey" FOREIGN KEY ("setId") REFERENCES "ImageSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
