-- AlterTable
ALTER TABLE "User" ADD COLUMN "verkada_id" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "User_verkada_id_key" ON "User"("verkada_id");

