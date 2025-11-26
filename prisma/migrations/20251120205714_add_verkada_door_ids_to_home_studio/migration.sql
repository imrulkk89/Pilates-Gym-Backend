-- AlterTable
ALTER TABLE "HomeStudio" ADD COLUMN     "verkadaDoorIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
