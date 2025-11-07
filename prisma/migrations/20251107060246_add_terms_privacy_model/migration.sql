-- DropIndex
DROP INDEX "Invite_inviter_id_invitee_id_key";

-- CreateTable
CREATE TABLE "TermsPrivacy" (
    "id" TEXT NOT NULL,
    "terms_url" TEXT NOT NULL,
    "privacy_url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermsPrivacy_pkey" PRIMARY KEY ("id")
);
