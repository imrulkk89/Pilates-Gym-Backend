-- CreateTable
CREATE TABLE "UserMeta" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "has_reformer_pilates_experience" BOOLEAN NOT NULL DEFAULT false,
    "fitness_level" INTEGER,
    "onboarding_completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserMeta_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserMeta_user_id_key" ON "UserMeta"("user_id");

-- CreateIndex
CREATE INDEX "UserMeta_has_reformer_pilates_experience_idx" ON "UserMeta"("has_reformer_pilates_experience");

-- CreateIndex
CREATE INDEX "UserMeta_user_id_idx" ON "UserMeta"("user_id");

-- AddForeignKey
ALTER TABLE "UserMeta" ADD CONSTRAINT "UserMeta_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
