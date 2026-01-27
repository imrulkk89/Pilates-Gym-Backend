-- CreateEnum
CREATE TYPE "ResponsibleParty" AS ENUM ('US', 'THEM');

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "cancelled_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CancelReasonCategory" (
    "id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "responsible" "ResponsibleParty" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CancelReasonCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CancelReasonOption" (
    "id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CancelReasonOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CancelledSubscriptions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "studio_id" TEXT NOT NULL,
    "cancel_category_id" TEXT NOT NULL,
    "cancel_option_id" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CancelledSubscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CancelReasonCategory_slug_key" ON "CancelReasonCategory"("slug");

-- CreateIndex
CREATE INDEX "CancelReasonCategory_is_active_sort_order_idx" ON "CancelReasonCategory"("is_active", "sort_order");

-- CreateIndex
CREATE INDEX "CancelReasonOption_category_id_is_active_idx" ON "CancelReasonOption"("category_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "CancelReasonOption_category_id_name_key" ON "CancelReasonOption"("category_id", "name");

-- AddForeignKey
ALTER TABLE "CancelReasonOption" ADD CONSTRAINT "CancelReasonOption_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "CancelReasonCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CancelledSubscriptions" ADD CONSTRAINT "CancelledSubscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CancelledSubscriptions" ADD CONSTRAINT "CancelledSubscriptions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CancelledSubscriptions" ADD CONSTRAINT "CancelledSubscriptions_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CancelledSubscriptions" ADD CONSTRAINT "CancelledSubscriptions_cancel_category_id_fkey" FOREIGN KEY ("cancel_category_id") REFERENCES "CancelReasonCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CancelledSubscriptions" ADD CONSTRAINT "CancelledSubscriptions_cancel_option_id_fkey" FOREIGN KEY ("cancel_option_id") REFERENCES "CancelReasonOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
