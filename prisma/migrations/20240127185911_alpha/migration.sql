-- CreateTable
CREATE TABLE "Survey" (
    "id" SERIAL NOT NULL,
    "option" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "enable" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Survey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HomeStudio" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "seat" INTEGER NOT NULL,
    "occupied" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeStudio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChargebeeInfo" (
    "id" SERIAL NOT NULL,
    "item_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "family_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "price_id" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "pricing_model" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "period" INTEGER,
    "period_unit" TEXT,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChargebeeInfo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "password" TEXT NOT NULL,
    "refresh_token" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChargebeeInfo_item_id_key" ON "ChargebeeInfo"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
