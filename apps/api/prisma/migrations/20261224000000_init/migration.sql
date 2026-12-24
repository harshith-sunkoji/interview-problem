-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('analyst', 'broker');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('PAID', 'REVERSED');

-- CreateEnum
CREATE TYPE "AlertStatus" AS ENUM ('open', 'acknowledged');

-- CreateTable
CREATE TABLE "groups" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policies" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "policy_start" DATE NOT NULL,
    "policy_end" DATE NOT NULL,
    "specific_deductible" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "members" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "relationship" TEXT NOT NULL,

    CONSTRAINT "members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lasers" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "policy_start" DATE NOT NULL,
    "specific_deductible" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "lasers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_groups" (
    "user_id" INTEGER NOT NULL,
    "group_id" TEXT NOT NULL,

    CONSTRAINT "user_groups_pkey" PRIMARY KEY ("user_id","group_id")
);

-- CreateTable
CREATE TABLE "claim_uploads" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "file_hash" TEXT NOT NULL,
    "layout_detected" TEXT NOT NULL,
    "uploaded_by_id" INTEGER NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rows_total" INTEGER NOT NULL DEFAULT 0,
    "rows_accepted" INTEGER NOT NULL DEFAULT 0,
    "rows_skipped_older" INTEGER NOT NULL DEFAULT 0,
    "rows_skipped_duplicate" INTEGER NOT NULL DEFAULT 0,
    "rows_rejected" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "claim_uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_upload_errors" (
    "id" SERIAL NOT NULL,
    "upload_id" INTEGER NOT NULL,
    "row_number" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "raw_row" JSONB NOT NULL,

    CONSTRAINT "claim_upload_errors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "claim_versions" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "member_id" TEXT NOT NULL,
    "service_date" DATE NOT NULL,
    "paid_date" DATE NOT NULL,
    "paid_amount" DECIMAL(14,2) NOT NULL,
    "effective_amount" DECIMAL(14,2) NOT NULL,
    "status" "ClaimStatus" NOT NULL,
    "diagnosis_code" TEXT,
    "upload_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "claim_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "current_claims" (
    "group_id" TEXT NOT NULL,
    "claim_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "member_id" TEXT NOT NULL,
    "policy_id" INTEGER,
    "service_date" DATE NOT NULL,
    "paid_date" DATE NOT NULL,
    "paid_amount" DECIMAL(14,2) NOT NULL,
    "effective_amount" DECIMAL(14,2) NOT NULL,
    "status" "ClaimStatus" NOT NULL,
    "diagnosis_code" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "current_claims_pkey" PRIMARY KEY ("group_id","claim_id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" SERIAL NOT NULL,
    "group_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "policy_id" INTEGER NOT NULL,
    "threshold_pct" INTEGER NOT NULL,
    "status" "AlertStatus" NOT NULL DEFAULT 'open',
    "spend_at_trigger" DECIMAL(14,2) NOT NULL,
    "deductible_at_trigger" DECIMAL(14,2) NOT NULL,
    "triggered_by_upload_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acknowledged_by_id" INTEGER,
    "acknowledged_at" TIMESTAMP(3),
    "ack_note" TEXT,

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "policies_group_id_policy_start_policy_end_idx" ON "policies"("group_id", "policy_start", "policy_end");

-- CreateIndex
CREATE UNIQUE INDEX "policies_group_id_policy_start_key" ON "policies"("group_id", "policy_start");

-- CreateIndex
CREATE INDEX "members_member_id_idx" ON "members"("member_id");

-- CreateIndex
CREATE UNIQUE INDEX "members_group_id_member_id_key" ON "members"("group_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "lasers_group_id_member_id_policy_start_key" ON "lasers"("group_id", "member_id", "policy_start");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "claim_uploads_group_id_uploaded_at_idx" ON "claim_uploads"("group_id", "uploaded_at");

-- CreateIndex
CREATE INDEX "claim_upload_errors_upload_id_idx" ON "claim_upload_errors"("upload_id");

-- CreateIndex
CREATE INDEX "claim_versions_group_id_member_id_idx" ON "claim_versions"("group_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "claim_versions_group_id_claim_id_version_key" ON "claim_versions"("group_id", "claim_id", "version");

-- CreateIndex
CREATE INDEX "current_claims_group_id_policy_id_member_id_idx" ON "current_claims"("group_id", "policy_id", "member_id");

-- CreateIndex
CREATE INDEX "alerts_group_id_status_created_at_idx" ON "alerts"("group_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_group_id_member_id_policy_id_threshold_pct_key" ON "alerts"("group_id", "member_id", "policy_id", "threshold_pct");

-- AddForeignKey
ALTER TABLE "policies" ADD CONSTRAINT "policies_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "members" ADD CONSTRAINT "members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lasers" ADD CONSTRAINT "lasers_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_groups" ADD CONSTRAINT "user_groups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_groups" ADD CONSTRAINT "user_groups_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_uploads" ADD CONSTRAINT "claim_uploads_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_uploads" ADD CONSTRAINT "claim_uploads_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_upload_errors" ADD CONSTRAINT "claim_upload_errors_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "claim_uploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_versions" ADD CONSTRAINT "claim_versions_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "claim_versions" ADD CONSTRAINT "claim_versions_upload_id_fkey" FOREIGN KEY ("upload_id") REFERENCES "claim_uploads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "current_claims" ADD CONSTRAINT "current_claims_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "current_claims" ADD CONSTRAINT "current_claims_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_triggered_by_upload_id_fkey" FOREIGN KEY ("triggered_by_upload_id") REFERENCES "claim_uploads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_acknowledged_by_id_fkey" FOREIGN KEY ("acknowledged_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
