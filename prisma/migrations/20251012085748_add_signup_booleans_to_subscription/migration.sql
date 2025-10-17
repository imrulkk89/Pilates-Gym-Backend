-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "future_at_signup" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trial_at_signup" BOOLEAN NOT NULL DEFAULT false;
