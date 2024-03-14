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
    "address_1" TEXT,
    "address_2" TEXT,
    "seat" INTEGER,
    "occupied" INTEGER,
    "machine" INTEGER,
    "lat" DOUBLE PRECISION,
    "long" DOUBLE PRECISION,
    "isLaunched" BOOLEAN NOT NULL DEFAULT false,
    "isWaitlisted" BOOLEAN NOT NULL DEFAULT false,
    "town_id" INTEGER,
    "state_id" INTEGER,
    "country_id" INTEGER,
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
    "total_class" INTEGER,
    "class_price" INTEGER,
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
    "birth_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "card_type" TEXT,
    "masked_card_number" TEXT,
    "card_exp_month" INTEGER,
    "card_exp_year" INTEGER,
    "address_line_1" TEXT,
    "address_line_2" TEXT,
    "town_suburb" TEXT,
    "state" TEXT,
    "postcode" TEXT,
    "emergency_name" TEXT,
    "emergency_phone" TEXT,
    "marketing_email" BOOLEAN NOT NULL DEFAULT false,
    "marketing_sms" BOOLEAN NOT NULL DEFAULT false,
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
    "usual_credits" INTEGER NOT NULL DEFAULT 0,
    "green_credits" INTEGER NOT NULL DEFAULT 0,
    "switch_item" TEXT,
    "switch_date" TIMESTAMP(3),
    "price_ids" TEXT[],
    "monthly_bill" INTEGER NOT NULL DEFAULT 0,
    "start_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activated_date" TIMESTAMP(3),
    "pause_date" TIMESTAMP(3),
    "resume_date" TIMESTAMP(3),
    "next_billing_date" TIMESTAMP(3),
    "meta_data" JSONB,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Country" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Country_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "State" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "postal" TEXT,
    "coordinates" JSONB,
    "country_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "State_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Town" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "coordinates" JSONB,
    "state_id" INTEGER NOT NULL,
    "country_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Town_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioWaitlist" (
    "id" SERIAL NOT NULL,
    "studio_id" INTEGER NOT NULL,
    "user_email" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioWaitlist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" SERIAL NOT NULL,
    "chargebee_id" TEXT NOT NULL,
    "user_email" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "price_ids" TEXT[],
    "sub_total" INTEGER NOT NULL,
    "description" TEXT,
    "masked_card_number" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "date_from" TIMESTAMP(3) NOT NULL,
    "date_to" TIMESTAMP(3) NOT NULL,
    "paid_date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChargebeeInfo_item_id_key" ON "ChargebeeInfo"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_chargebee_id_key" ON "User"("chargebee_id");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_chargebee_id_key" ON "Subscription"("chargebee_id");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_user_email_key" ON "Subscription"("user_email");

-- CreateIndex
CREATE UNIQUE INDEX "Country_name_key" ON "Country"("name");

-- CreateIndex
CREATE UNIQUE INDEX "StudioWaitlist_user_email_key" ON "StudioWaitlist"("user_email");

-- AddForeignKey
ALTER TABLE "HomeStudio" ADD CONSTRAINT "HomeStudio_town_id_fkey" FOREIGN KEY ("town_id") REFERENCES "Town"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeStudio" ADD CONSTRAINT "HomeStudio_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "State"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeStudio" ADD CONSTRAINT "HomeStudio_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_user_email_fkey" FOREIGN KEY ("user_email") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_item_fkey" FOREIGN KEY ("item") REFERENCES "ChargebeeInfo"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_switch_item_fkey" FOREIGN KEY ("switch_item") REFERENCES "ChargebeeInfo"("item_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "State" ADD CONSTRAINT "State_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Town" ADD CONSTRAINT "Town_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "State"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Town" ADD CONSTRAINT "Town_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "Country"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioWaitlist" ADD CONSTRAINT "StudioWaitlist_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioWaitlist" ADD CONSTRAINT "StudioWaitlist_user_email_fkey" FOREIGN KEY ("user_email") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_user_email_fkey" FOREIGN KEY ("user_email") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "Subscription"("chargebee_id") ON DELETE RESTRICT ON UPDATE CASCADE;
