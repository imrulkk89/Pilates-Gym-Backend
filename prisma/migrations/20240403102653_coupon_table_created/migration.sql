-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "chargebee_id" TEXT NOT NULL,
    "discount_type" TEXT NOT NULL,
    "discount_value" DOUBLE PRECISION NOT NULL,
    "duration_type" TEXT NOT NULL,
    "valid_till" TIMESTAMP(3),
    "redemptions" INTEGER NOT NULL DEFAULT 0,
    "apply_on" TEXT NOT NULL,
    "applicable_items" TEXT[],
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_chargebee_id_key" ON "Coupon"("chargebee_id");
