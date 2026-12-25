-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('SMS', 'IN_APP');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SUPPRESSED');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('TRANSACTIONAL', 'REMINDER');

-- AlterTable
ALTER TABLE "MarketOrderItem" ADD COLUMN     "restockedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "UssdSessionLog" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "stepCount" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT,
    "lastState" TEXT,
    "durationMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UssdSessionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UssdSessionState" (
    "key" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UssdSessionState_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "InboundSms" (
    "id" TEXT NOT NULL,
    "from" TEXT NOT NULL,
    "to" TEXT,
    "text" TEXT NOT NULL,
    "providerRef" TEXT,
    "handledAs" TEXT,
    "processedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundSms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketStockAlert" (
    "productId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketStockAlert_pkey" PRIMARY KEY ("productId","userId")
);

-- CreateTable
CREATE TABLE "MarketAddress" (
    "userId" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketAddress_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "NotificationTemplate" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "phone" TEXT,
    "channel" "NotificationChannel" NOT NULL,
    "category" "NotificationCategory" NOT NULL DEFAULT 'TRANSACTIONAL',
    "templateKey" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "renderedBody" TEXT NOT NULL,
    "sensitive" BOOLEAN NOT NULL DEFAULT false,
    "href" TEXT,
    "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
    "segments" INTEGER,
    "provider" TEXT,
    "providerRef" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "dedupeKey" TEXT,
    "sendAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UssdSessionLog_sessionId_key" ON "UssdSessionLog"("sessionId");

-- CreateIndex
CREATE INDEX "UssdSessionLog_phone_idx" ON "UssdSessionLog"("phone");

-- CreateIndex
CREATE INDEX "UssdSessionLog_createdAt_idx" ON "UssdSessionLog"("createdAt");

-- CreateIndex
CREATE INDEX "UssdSessionLog_outcome_updatedAt_idx" ON "UssdSessionLog"("outcome", "updatedAt");

-- CreateIndex
CREATE INDEX "UssdSessionState_expiresAt_idx" ON "UssdSessionState"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "InboundSms_providerRef_key" ON "InboundSms"("providerRef");

-- CreateIndex
CREATE INDEX "InboundSms_from_receivedAt_idx" ON "InboundSms"("from", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationTemplate_key_locale_key" ON "NotificationTemplate"("key", "locale");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- CreateIndex
CREATE INDEX "Notification_status_sendAfter_idx" ON "Notification"("status", "sendAfter");

-- CreateIndex
CREATE INDEX "Notification_userId_channel_createdAt_idx" ON "Notification"("userId", "channel", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_phone_createdAt_idx" ON "Notification"("phone", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_provider_providerRef_idx" ON "Notification"("provider", "providerRef");

-- AddForeignKey
ALTER TABLE "MarketStockAlert" ADD CONSTRAINT "MarketStockAlert_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketStockAlert" ADD CONSTRAINT "MarketStockAlert_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketAddress" ADD CONSTRAINT "MarketAddress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

