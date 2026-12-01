-- AlterEnum
ALTER TYPE "AssetKind" ADD VALUE 'logo';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "attempt" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "globalStyle" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Render" ADD COLUMN     "progress" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "progressText" TEXT;

-- AlterTable
ALTER TABLE "Scene" ADD COLUMN     "hasProduct" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "muteOnMerge" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "title" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "UserPreset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserPreset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserPreset_userId_name_key" ON "UserPreset"("userId", "name");

-- AddForeignKey
ALTER TABLE "UserPreset" ADD CONSTRAINT "UserPreset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
