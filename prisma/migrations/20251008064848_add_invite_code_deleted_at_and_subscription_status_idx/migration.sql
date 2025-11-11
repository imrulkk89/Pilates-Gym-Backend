-- CreateIndex
CREATE INDEX "idx_subscription_user_status" ON "Subscription"("user_id", "status");

-- CreateIndex
CREATE INDEX "idx_user_invite_deleted" ON "User"("invite_code", "deleted_at");
