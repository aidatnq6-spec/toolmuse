-- AlterEnum
ALTER TYPE "JobType" ADD VALUE 'render_sheet';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "renderId" TEXT;

-- AlterTable
ALTER TABLE "Render" ADD COLUMN     "sheetKey" TEXT,
ADD COLUMN     "sheetLayout" JSONB;

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_renderId_fkey" FOREIGN KEY ("renderId") REFERENCES "Render"("id") ON DELETE CASCADE ON UPDATE CASCADE;
