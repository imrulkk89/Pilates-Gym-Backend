-- CreateEnum
CREATE TYPE "LegalDocumentType" AS ENUM ('TERMS_CONDITIONS', 'WAIVER');

-- CreateTable
CREATE TABLE "DocumentAcceptance" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "LegalDocumentType" NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "details" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentAcceptance_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "DocumentAcceptance" ADD CONSTRAINT "DocumentAcceptance_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
