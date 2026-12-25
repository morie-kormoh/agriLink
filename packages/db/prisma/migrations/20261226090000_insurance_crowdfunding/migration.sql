-- CreateEnum
CREATE TYPE "InsuranceType" AS ENUM ('WEATHER_INDEX', 'AREA_YIELD');

-- CreateEnum
CREATE TYPE "SumInsuredRule" AS ENUM ('FIXED', 'LOAN_AMOUNT');

-- CreateEnum
CREATE TYPE "PremiumMode" AS ENUM ('SALES', 'LOAN');

-- CreateEnum
CREATE TYPE "PolicyStatus" AS ENUM ('QUOTED', 'ACTIVE', 'CLAIMED', 'EXPIRED', 'LAPSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID', 'REJECTED');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'LIVE', 'FUNDED', 'UNFUNDED', 'DEPLOYED', 'REPAYING', 'CLOSED');

-- CreateEnum
CREATE TYPE "PledgeStatus" AS ENUM ('PLEDGED', 'CONFIRMED', 'REFUNDED', 'CANCELLED', 'REPAID');

-- AlterEnum
ALTER TYPE "CollectionPurpose" ADD VALUE 'INSURANCE_PREMIUM';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrgType" ADD VALUE 'INSURER';
ALTER TYPE "OrgType" ADD VALUE 'CROWDFUND_PARTNER';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentType" ADD VALUE 'INSURANCE_PREMIUM';
ALTER TYPE "PaymentType" ADD VALUE 'PREMIUM_REFUND';
ALTER TYPE "PaymentType" ADD VALUE 'CLAIM_PAYOUT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'INSURER';
ALTER TYPE "Role" ADD VALUE 'FUNDING_PARTNER';

-- AlterTable
ALTER TABLE "Cooperative" ADD COLUMN     "defaultLocale" TEXT NOT NULL DEFAULT 'en';

-- AlterTable
ALTER TABLE "Loan" ADD COLUMN     "campaignId" TEXT,
ADD COLUMN     "premiumLe" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "PartnerProfile" (
    "orgId" TEXT NOT NULL,
    "licenceNo" TEXT,
    "licenceVerifiedAt" TIMESTAMP(3),
    "fundingProvider" "MobileMoneyProvider",
    "fundingAccount" TEXT,
    "checkoutUrl" TEXT,
    "webhookSecretEnc" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PartnerProfile_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "InsuranceProduct" (
    "id" TEXT NOT NULL,
    "insurerOrgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" "InsuranceType" NOT NULL,
    "cropIds" TEXT[],
    "districtIds" TEXT[],
    "premiumPct" DECIMAL(5,2) NOT NULL,
    "sumInsuredRule" "SumInsuredRule" NOT NULL,
    "fixedSumLe" DECIMAL(14,2),
    "triggerSpec" JSONB NOT NULL,
    "enrolBy" TIMESTAMP(3) NOT NULL,
    "coverFrom" TIMESTAMP(3) NOT NULL,
    "coverTo" TIMESTAMP(3) NOT NULL,
    "bundleWithLoanProductIds" TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InsuranceProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Policy" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "farmerId" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "loanId" TEXT,
    "sumInsuredLe" DECIMAL(14,2) NOT NULL,
    "premiumLe" DECIMAL(14,2) NOT NULL,
    "premiumPaidLe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "refundedLe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "premiumMode" "PremiumMode" NOT NULL,
    "status" "PolicyStatus" NOT NULL DEFAULT 'QUOTED',
    "coverFrom" TIMESTAMP(3) NOT NULL,
    "coverTo" TIMESTAMP(3) NOT NULL,
    "disclosure" JSONB NOT NULL,
    "disclosureAcceptedAt" TIMESTAMP(3) NOT NULL,
    "acceptedVia" TEXT NOT NULL,
    "activatedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "splitRuleId" TEXT,
    "insurerPolicyNo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PremiumPayment" (
    "id" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "amountLe" DECIMAL(14,2) NOT NULL,
    "source" TEXT NOT NULL,
    "paymentId" TEXT,
    "splitId" TEXT,
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PremiumPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TriggerEvent" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "data" JSONB NOT NULL,
    "triggered" BOOLEAN NOT NULL,
    "payoutPct" DECIMAL(5,2),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TriggerEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Claim" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "policyId" TEXT NOT NULL,
    "triggerEventId" TEXT NOT NULL,
    "amountLe" DECIMAL(14,2) NOT NULL,
    "status" "ClaimStatus" NOT NULL DEFAULT 'PENDING',
    "paymentId" TEXT,
    "note" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "cooperativeId" TEXT NOT NULL,
    "partnerOrgId" TEXT NOT NULL,
    "loanProductId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "story" TEXT NOT NULL,
    "targetLe" DECIMAL(14,2) NOT NULL,
    "raisedLe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "expectedReturnPct" DECIMAL(5,2),
    "riskDisclosure" TEXT NOT NULL,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "reviewNote" TEXT,
    "partnerApprovedAt" TIMESTAMP(3),
    "lenderApprovedAt" TIMESTAMP(3),
    "opensAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "deployedAt" TIMESTAMP(3),
    "deployReference" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Pledge" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "backerName" TEXT NOT NULL,
    "backerContact" TEXT NOT NULL,
    "amountLe" DECIMAL(14,2) NOT NULL,
    "partnerRef" TEXT,
    "repaidLe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "riskAcceptedAt" TIMESTAMP(3) NOT NULL,
    "status" "PledgeStatus" NOT NULL DEFAULT 'PLEDGED',
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pledge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerEvent" (
    "id" TEXT NOT NULL,
    "partnerOrgId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "body" JSONB NOT NULL,
    "error" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InsuranceProduct_insurerOrgId_active_idx" ON "InsuranceProduct"("insurerOrgId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Policy_ref_key" ON "Policy"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "Policy_loanId_key" ON "Policy"("loanId");

-- CreateIndex
CREATE UNIQUE INDEX "Policy_splitRuleId_key" ON "Policy"("splitRuleId");

-- CreateIndex
CREATE INDEX "Policy_productId_status_idx" ON "Policy"("productId", "status");

-- CreateIndex
CREATE INDEX "Policy_farmerId_status_idx" ON "Policy"("farmerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PremiumPayment_splitId_key" ON "PremiumPayment"("splitId");

-- CreateIndex
CREATE UNIQUE INDEX "PremiumPayment_reference_key" ON "PremiumPayment"("reference");

-- CreateIndex
CREATE INDEX "PremiumPayment_policyId_idx" ON "PremiumPayment"("policyId");

-- CreateIndex
CREATE UNIQUE INDEX "TriggerEvent_productId_districtId_period_key" ON "TriggerEvent"("productId", "districtId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "Claim_ref_key" ON "Claim"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "Claim_paymentId_key" ON "Claim"("paymentId");

-- CreateIndex
CREATE INDEX "Claim_status_idx" ON "Claim"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Claim_policyId_triggerEventId_key" ON "Claim"("policyId", "triggerEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_ref_key" ON "Campaign"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_slug_key" ON "Campaign"("slug");

-- CreateIndex
CREATE INDEX "Campaign_status_closesAt_idx" ON "Campaign"("status", "closesAt");

-- CreateIndex
CREATE INDEX "Campaign_cooperativeId_idx" ON "Campaign"("cooperativeId");

-- CreateIndex
CREATE INDEX "Campaign_partnerOrgId_idx" ON "Campaign"("partnerOrgId");

-- CreateIndex
CREATE UNIQUE INDEX "Pledge_ref_key" ON "Pledge"("ref");

-- CreateIndex
CREATE INDEX "Pledge_campaignId_status_idx" ON "Pledge"("campaignId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerEvent_partnerOrgId_eventId_key" ON "PartnerEvent"("partnerOrgId", "eventId");

-- CreateIndex
CREATE INDEX "Loan_campaignId_idx" ON "Loan"("campaignId");

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerProfile" ADD CONSTRAINT "PartnerProfile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsuranceProduct" ADD CONSTRAINT "InsuranceProduct_insurerOrgId_fkey" FOREIGN KEY ("insurerOrgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Policy" ADD CONSTRAINT "Policy_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InsuranceProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Policy" ADD CONSTRAINT "Policy_farmerId_fkey" FOREIGN KEY ("farmerId") REFERENCES "Farmer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Policy" ADD CONSTRAINT "Policy_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PremiumPayment" ADD CONSTRAINT "PremiumPayment_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "Policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriggerEvent" ADD CONSTRAINT "TriggerEvent_productId_fkey" FOREIGN KEY ("productId") REFERENCES "InsuranceProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TriggerEvent" ADD CONSTRAINT "TriggerEvent_districtId_fkey" FOREIGN KEY ("districtId") REFERENCES "District"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "Policy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_triggerEventId_fkey" FOREIGN KEY ("triggerEventId") REFERENCES "TriggerEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_cooperativeId_fkey" FOREIGN KEY ("cooperativeId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_partnerOrgId_fkey" FOREIGN KEY ("partnerOrgId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_loanProductId_fkey" FOREIGN KEY ("loanProductId") REFERENCES "LoanProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pledge" ADD CONSTRAINT "Pledge_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Guards
CREATE UNIQUE INDEX "Policy_one_live_per_product" ON "Policy"("farmerId", "productId") WHERE "status" IN ('QUOTED', 'ACTIVE', 'CLAIMED');
ALTER TABLE "Policy" ADD CONSTRAINT "Policy_amounts_check" CHECK ("sumInsuredLe" > 0 AND "premiumLe" > 0 AND "refundedLe" >= 0 AND "refundedLe" <= "premiumPaidLe");
ALTER TABLE "InsuranceProduct" ADD CONSTRAINT "InsuranceProduct_dates_check" CHECK ("enrolBy" <= "coverFrom" AND "coverFrom" < "coverTo");
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_amount_check" CHECK ("amountLe" > 0);
ALTER TABLE "Pledge" ADD CONSTRAINT "Pledge_amount_check" CHECK ("amountLe" > 0);
