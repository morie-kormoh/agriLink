-- CreateEnum
CREATE TYPE "PaybackSource" AS ENUM ('PARTNER_SYSTEM', 'PARTNER_STAFF', 'EARLIER');

-- CreateEnum
CREATE TYPE "CorrectionStatus" AS ENUM ('WAITING', 'APPROVED', 'DECLINED');

-- CreateEnum
CREATE TYPE "PledgeProblemReason" AS ENUM ('NOT_CONFIRMED', 'PAYBACK_MISSING', 'WRONG_AMOUNT', 'OTHER');

-- CreateEnum
CREATE TYPE "PledgeProblemStatus" AS ENUM ('OPEN', 'ANSWERED', 'SOLVED');

-- CreateTable
CREATE TABLE "PledgePayback" (
    "id" TEXT NOT NULL,
    "pledgeId" TEXT NOT NULL,
    "amountLe" DECIMAL(14,2) NOT NULL,
    "reference" TEXT,
    "source" "PaybackSource" NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PledgePayback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaybackCorrection" (
    "id" TEXT NOT NULL,
    "paybackId" TEXT NOT NULL,
    "fromLe" DECIMAL(14,2) NOT NULL,
    "toLe" DECIMAL(14,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CorrectionStatus" NOT NULL DEFAULT 'WAITING',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaybackCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PledgeProblem" (
    "id" TEXT NOT NULL,
    "pledgeId" TEXT NOT NULL,
    "reason" "PledgeProblemReason" NOT NULL,
    "message" TEXT NOT NULL,
    "status" "PledgeProblemStatus" NOT NULL DEFAULT 'OPEN',
    "answer" TEXT,
    "answerReference" TEXT,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "resolution" TEXT,
    "solvedById" TEXT,
    "solvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PledgeProblem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PledgePayback_pledgeId_createdAt_idx" ON "PledgePayback"("pledgeId", "createdAt");

-- CreateIndex
CREATE INDEX "PaybackCorrection_paybackId_idx" ON "PaybackCorrection"("paybackId");

-- CreateIndex
CREATE INDEX "PaybackCorrection_status_createdAt_idx" ON "PaybackCorrection"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PledgeProblem_pledgeId_idx" ON "PledgeProblem"("pledgeId");

-- CreateIndex
CREATE INDEX "PledgeProblem_status_createdAt_idx" ON "PledgeProblem"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "PledgePayback" ADD CONSTRAINT "PledgePayback_pledgeId_fkey" FOREIGN KEY ("pledgeId") REFERENCES "Pledge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaybackCorrection" ADD CONSTRAINT "PaybackCorrection_paybackId_fkey" FOREIGN KEY ("paybackId") REFERENCES "PledgePayback"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PledgeProblem" ADD CONSTRAINT "PledgeProblem_pledgeId_fkey" FOREIGN KEY ("pledgeId") REFERENCES "Pledge"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- What was paid back before single paybacks were kept: one row for each pledge, so the rows add up.
INSERT INTO "PledgePayback" ("id", "pledgeId", "amountLe", "source", "createdAt")
SELECT 'earlier_' || "id", "id", "repaidLe", 'EARLIER', CURRENT_TIMESTAMP
FROM "Pledge" WHERE "repaidLe" > 0;
