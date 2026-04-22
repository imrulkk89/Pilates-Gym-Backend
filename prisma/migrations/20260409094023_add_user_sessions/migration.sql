-- CreateTable
CREATE TABLE "UserSessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "refresh_token" TEXT NOT NULL,
    "previous_refresh_token" TEXT,
    "token_rotated_at" TIMESTAMP(3),
    "device_name" TEXT,
    "ip_address" TEXT,
    "last_active_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserSessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserSessions_userId_idx" ON "UserSessions"("user_id");

-- CreateIndex
CREATE INDEX "UserSessions_expiresAt_idx" ON "UserSessions"("expires_at");

-- AddForeignKey
ALTER TABLE "UserSessions" ADD CONSTRAINT "UserSessions_userId_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CopyData: migrate existing refresh token hashes into UserSessions
INSERT INTO "UserSessions" (id, "user_id", "refresh_token", "expires_at", "last_active_at", "created_at")
SELECT gen_random_uuid(), id, refresh_token, NOW() + INTERVAL '30 days', NOW(), NOW()
FROM "User"
WHERE refresh_token IS NOT NULL;
