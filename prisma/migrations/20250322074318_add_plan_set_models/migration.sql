-- AlterTable
ALTER TABLE "HomeStudio" ADD COLUMN     "plan_set_id" TEXT;

-- CreateTable
CREATE TABLE "PlanSet" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "archived_at" TIMESTAMP(3),

    CONSTRAINT "PlanSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlanSetPrice" (
    "id" TEXT NOT NULL,
    "plan_set_id" TEXT NOT NULL,
    "price_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanSetPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanSet_name_key" ON "PlanSet"("name");

-- AddForeignKey
ALTER TABLE "HomeStudio" ADD CONSTRAINT "HomeStudio_plan_set_id_fkey" FOREIGN KEY ("plan_set_id") REFERENCES "PlanSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanSetPrice" ADD CONSTRAINT "PlanSetPrice_plan_set_id_fkey" FOREIGN KEY ("plan_set_id") REFERENCES "PlanSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlanSetPrice" ADD CONSTRAINT "PlanSetPrice_price_id_fkey" FOREIGN KEY ("price_id") REFERENCES "ChargebeeItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
