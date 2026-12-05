CREATE TABLE "admin_audit_logs" (
 "id" UUID NOT NULL,
 "actorId" INTEGER NOT NULL,
 "action" TEXT NOT NULL,
 "changes" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "admin_audit_logs_createdAt_id_idx" ON "admin_audit_logs"("createdAt", "id");
CREATE INDEX "admin_audit_logs_actorId_createdAt_idx" ON "admin_audit_logs"("actorId", "createdAt");
CREATE INDEX "admin_audit_logs_action_createdAt_idx" ON "admin_audit_logs"("action", "createdAt");
