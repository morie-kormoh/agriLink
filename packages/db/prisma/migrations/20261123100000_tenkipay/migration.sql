-- Module 04: TenkiPay aggregator (Orange Money, Africell Money, QMoney), per-organisation payment accounts, collections.
-- CreateEnum
CREATE TYPE "PaymentEnvironment" AS ENUM ('MOCK', 'SANDBOX', 'LIVE');

-- CreateEnum
CREATE TYPE "CollectionPurpose" AS ENUM ('LOAN_REPAYMENT', 'GROUP_CONTRIBUTION');

-- AlterEnum
ALTER TYPE "MobileMoneyProvider" ADD VALUE 'TENKIPAY';

-- AlterEnum
ALTER TYPE "TransferStatus" ADD VALUE 'REVERSED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ProviderCode" ADD VALUE 'TENKIPAY';
ALTER TYPE "ProviderCode" ADD VALUE 'INTERNAL';

-- AlterTable
ALTER TABLE "ProviderInstruction" ADD COLUMN     "environment" "PaymentEnvironment" NOT NULL DEFAULT 'MOCK',
ADD COLUMN     "network" "MobileMoneyProvider",
ADD COLUMN     "payerAccountId" TEXT,
ADD COLUMN     "providerFeeLe" DECIMAL(14,2),
ADD COLUMN     "providerStatus" TEXT;

-- AlterTable
ALTER TABLE "ProviderCallback" ADD COLUMN     "accountId" TEXT,
ADD COLUMN     "deliveryId" TEXT,
ADD COLUMN     "event" TEXT;

-- AlterTable
ALTER TABLE "ReconciliationRun" ADD COLUMN     "accountId" TEXT;

-- CreateTable
CREATE TABLE "OrgPaymentAccount" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "provider" "ProviderCode" NOT NULL DEFAULT 'TENKIPAY',
    "environment" "PaymentEnvironment" NOT NULL,
    "publicKey" TEXT NOT NULL,
    "secretKeyEnc" TEXT NOT NULL,
    "webhookSecretEnc" TEXT,
    "walletNumber" TEXT,
    "label" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgPaymentAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Collection" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "purpose" "CollectionPurpose" NOT NULL,
    "targetId" TEXT NOT NULL,
    "farmerId" TEXT,
    "payeeAccountId" TEXT NOT NULL,
    "amountLe" DECIMAL(14,2) NOT NULL,
    "sessionId" TEXT,
    "checkoutUrl" TEXT,
    "status" "TransferStatus" NOT NULL DEFAULT 'PENDING',
    "providerStatus" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "context" JSONB,
    "appliedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgPaymentAccount_orgId_provider_environment_key" ON "OrgPaymentAccount"("orgId", "provider", "environment");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_ref_key" ON "Collection"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_sessionId_key" ON "Collection"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "Collection_idempotencyKey_key" ON "Collection"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Collection_status_idx" ON "Collection"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderCallback_deliveryId_key" ON "ProviderCallback"("deliveryId");

-- AddForeignKey
ALTER TABLE "ProviderInstruction" ADD CONSTRAINT "ProviderInstruction_payerAccountId_fkey" FOREIGN KEY ("payerAccountId") REFERENCES "OrgPaymentAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgPaymentAccount" ADD CONSTRAINT "OrgPaymentAccount_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_payeeAccountId_fkey" FOREIGN KEY ("payeeAccountId") REFERENCES "OrgPaymentAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Guards
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_amount_positive" CHECK ("amountLe" > 0);
ALTER TABLE "OrgPaymentAccount" ADD CONSTRAINT "OrgPaymentAccount_key_env_matches"
  CHECK (("environment" = 'LIVE' AND "publicKey" LIKE 'pk\_live\_%') OR ("environment" = 'SANDBOX' AND "publicKey" LIKE 'pk\_test\_%') OR "environment" = 'MOCK');
