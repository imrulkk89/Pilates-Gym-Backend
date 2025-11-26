-- AlterTable
ALTER TABLE "User" ADD COLUMN "verkada_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_verkada_id_key" ON "User"("verkada_id");

