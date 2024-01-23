-- CreateTable
CREATE TABLE "ChargebeeInfo" (
    "id" SERIAL NOT NULL,
    "chargebee_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "price" TEXT NOT NULL,
    "pricing_model" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "period" INTEGER NOT NULL,
    "period_unit" TEXT NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "ChargebeeInfo_pkey" PRIMARY KEY ("id")
);
