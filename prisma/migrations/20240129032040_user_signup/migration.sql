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
    "chargebee_id" TEXT NOT NULL,
    "phone" TEXT,
    "password" TEXT NOT NULL,
    "refresh_token" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" SERIAL NOT NULL,
    "chargebee_id" TEXT NOT NULL,
    "survey_id" INTEGER NOT NULL,
    "studio_id" INTEGER NOT NULL,
    "user_email" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "price_ids" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChargebeeInfo_item_id_key" ON "ChargebeeInfo"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_user_email_key" ON "Subscription"("user_email");

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_user_email_fkey" FOREIGN KEY ("user_email") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_item_fkey" FOREIGN KEY ("item") REFERENCES "ChargebeeInfo"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
