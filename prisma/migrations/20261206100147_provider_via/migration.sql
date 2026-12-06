-- AlterTable
ALTER TABLE "GeneratedImage" ADD COLUMN     "via" TEXT;

-- AlterTable
ALTER TABLE "Scene" ADD COLUMN     "imageVia" TEXT,
ADD COLUMN     "videoVia" TEXT;
