/*
  Warnings:

  - A unique constraint covering the columns `[id]` on the table `ScheduledJob` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "ScheduledJob_id_key" ON "ScheduledJob"("id");
