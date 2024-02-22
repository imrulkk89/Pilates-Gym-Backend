-- CreateTable
CREATE TABLE "StudioWaitlist" (
    "id" SERIAL NOT NULL,
    "studio_id" INTEGER NOT NULL,
    "user_email" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioWaitlist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudioWaitlist_user_email_key" ON "StudioWaitlist"("user_email");

-- AddForeignKey
ALTER TABLE "StudioWaitlist" ADD CONSTRAINT "StudioWaitlist_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "HomeStudio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudioWaitlist" ADD CONSTRAINT "StudioWaitlist_user_email_fkey" FOREIGN KEY ("user_email") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;
