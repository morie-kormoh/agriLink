-- CreateEnum
CREATE TYPE "SellerKind" AS ENUM ('COOPERATIVE', 'AGRO_DEALER');

-- CreateEnum
CREATE TYPE "SellerStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ProductKind" AS ENUM ('INPUT', 'PRODUCE');

-- CreateEnum
CREATE TYPE "Fulfilment" AS ENUM ('PICKUP', 'DELIVERY');

-- CreateEnum
CREATE TYPE "MarketPayMethod" AS ENUM ('TENKIPAY', 'CASH_ON_PICKUP');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_PAYMENT', 'PLACED', 'PAID', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "StockMove" AS ENUM ('FROM_BATCH', 'RESTOCK', 'ADJUST', 'HOLD', 'RELEASE', 'SALE');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'CUSTOMER';

-- AlterEnum
ALTER TYPE "CollectionPurpose" ADD VALUE 'MARKET_ORDER';

-- CreateTable
CREATE TABLE "MarketSeller" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "kind" "SellerKind" NOT NULL,
    "slug" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "about" TEXT,
    "districtId" TEXT NOT NULL,
    "pickupAddress" TEXT NOT NULL,
    "pickupHours" TEXT,
    "phone" TEXT NOT NULL,
    "deliversTo" TEXT[],
    "deliveryFeeLe" DECIMAL(14,2),
    "acceptsCash" BOOLEAN NOT NULL DEFAULT true,
    "status" "SellerStatus" NOT NULL DEFAULT 'PENDING',
    "statusReason" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketSeller_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCategory" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "kind" "ProductKind" NOT NULL,
    "nameKey" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "restricted" BOOLEAN NOT NULL DEFAULT false,
    "sort" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MarketCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketProduct" (
    "id" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "kind" "ProductKind" NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "unit" TEXT NOT NULL,
    "unitSizeKg" DECIMAL(10,2),
    "priceLe" DECIMAL(14,2) NOT NULL,
    "minOrderQty" DECIMAL(12,2) NOT NULL DEFAULT 1,
    "stepQty" DECIMAL(12,2) NOT NULL DEFAULT 1,
    "stockQty" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "heldQty" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "photoCount" INTEGER NOT NULL DEFAULT 0,
    "cropId" TEXT,
    "grade" TEXT,
    "dealerItemId" TEXT,
    "sourceSummary" JSONB,
    "status" "ProductStatus" NOT NULL DEFAULT 'DRAFT',
    "hiddenReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketPhoto" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "sort" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketStockMove" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" "StockMove" NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "batchId" TEXT,
    "kg" DECIMAL(12,2),
    "orderId" TEXT,
    "note" TEXT,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketStockMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCart" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "guestToken" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "priceLe" DECIMAL(14,2) NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrder" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "groupRef" TEXT NOT NULL,
    "sellerId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "customerOrgId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "fulfilment" "Fulfilment" NOT NULL,
    "deliveryDistrictId" TEXT,
    "deliveryAddress" TEXT,
    "payMethod" "MarketPayMethod" NOT NULL,
    "subtotalLe" DECIMAL(14,2) NOT NULL,
    "deliveryFeeLe" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalLe" DECIMAL(14,2) NOT NULL,
    "collectionId" TEXT,
    "pickupCodeHash" TEXT NOT NULL,
    "codeFailedCount" INTEGER NOT NULL DEFAULT 0,
    "codeLockedUntil" TIMESTAMP(3),
    "holdExpiresAt" TIMESTAMP(3),
    "idempotencyKey" TEXT NOT NULL,
    "cancelReason" TEXT,
    "flagged" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "MarketOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "priceLe" DECIMAL(14,2) NOT NULL,
    "qty" DECIMAL(12,2) NOT NULL,
    "totalLe" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "MarketOrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "note" TEXT,
    "byId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketOrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketSeller_orgId_key" ON "MarketSeller"("orgId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketSeller_slug_key" ON "MarketSeller"("slug");

-- CreateIndex
CREATE INDEX "MarketSeller_status_idx" ON "MarketSeller"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCategory_slug_key" ON "MarketCategory"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "MarketProduct_slug_key" ON "MarketProduct"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "MarketProduct_dealerItemId_key" ON "MarketProduct"("dealerItemId");

-- CreateIndex
CREATE INDEX "MarketProduct_status_categoryId_idx" ON "MarketProduct"("status", "categoryId");

-- CreateIndex
CREATE INDEX "MarketProduct_sellerId_status_idx" ON "MarketProduct"("sellerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MarketPhoto_productId_sort_key" ON "MarketPhoto"("productId", "sort");

-- CreateIndex
CREATE INDEX "MarketStockMove_productId_createdAt_idx" ON "MarketStockMove"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketStockMove_batchId_idx" ON "MarketStockMove"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCart_userId_key" ON "MarketCart"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCart_guestToken_key" ON "MarketCart"("guestToken");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCartItem_cartId_productId_key" ON "MarketCartItem"("cartId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_ref_key" ON "MarketOrder"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_collectionId_key" ON "MarketOrder"("collectionId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketOrder_idempotencyKey_key" ON "MarketOrder"("idempotencyKey");

-- CreateIndex
CREATE INDEX "MarketOrder_customerId_createdAt_idx" ON "MarketOrder"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "MarketOrder_sellerId_status_idx" ON "MarketOrder"("sellerId", "status");

-- CreateIndex
CREATE INDEX "MarketOrder_status_holdExpiresAt_idx" ON "MarketOrder"("status", "holdExpiresAt");

-- CreateIndex
CREATE INDEX "MarketOrder_groupRef_idx" ON "MarketOrder"("groupRef");

-- CreateIndex
CREATE INDEX "MarketOrderEvent_orderId_createdAt_idx" ON "MarketOrderEvent"("orderId", "createdAt");

-- AddForeignKey
ALTER TABLE "MarketSeller" ADD CONSTRAINT "MarketSeller_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketSeller" ADD CONSTRAINT "MarketSeller_districtId_fkey" FOREIGN KEY ("districtId") REFERENCES "District"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProduct" ADD CONSTRAINT "MarketProduct_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "MarketSeller"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProduct" ADD CONSTRAINT "MarketProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "MarketCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketProduct" ADD CONSTRAINT "MarketProduct_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "Crop"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketPhoto" ADD CONSTRAINT "MarketPhoto_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketStockMove" ADD CONSTRAINT "MarketStockMove_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCartItem" ADD CONSTRAINT "MarketCartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "MarketCart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCartItem" ADD CONSTRAINT "MarketCartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "MarketSeller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrderItem" ADD CONSTRAINT "MarketOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrderItem" ADD CONSTRAINT "MarketOrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MarketProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrderEvent" ADD CONSTRAINT "MarketOrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Guards (module 14 §6)
ALTER TABLE "MarketProduct" ADD CONSTRAINT "MarketProduct_stock_nonneg" CHECK ("stockQty" >= 0 AND "heldQty" >= 0);
ALTER TABLE "MarketProduct" ADD CONSTRAINT "MarketProduct_price_positive" CHECK ("priceLe" > 0);
ALTER TABLE "MarketProduct" ADD CONSTRAINT "MarketProduct_qty_rules" CHECK ("minOrderQty" > 0 AND "stepQty" > 0);
ALTER TABLE "MarketCartItem" ADD CONSTRAINT "MarketCartItem_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "MarketOrderItem" ADD CONSTRAINT "MarketOrderItem_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_total_matches" CHECK ("totalLe" = "subtotalLe" + "deliveryFeeLe");

-- Search (pg_trgm is already enabled)
CREATE INDEX "MarketProduct_title_trgm" ON "MarketProduct" USING GIN ("title" gin_trgm_ops);

-- Categories (reference data, so every environment has them)
INSERT INTO "MarketCategory" ("id", "slug", "kind", "nameKey", "icon", "restricted", "sort") VALUES
  ('mcat_seed', 'seed', 'INPUT', 'seed', 'Sprout', false, 10),
  ('mcat_fertiliser', 'fertiliser', 'INPUT', 'fertiliser', 'FlaskConical', false, 20),
  ('mcat_crop_protection', 'crop-protection', 'INPUT', 'cropProtection', 'ShieldCheck', true, 30),
  ('mcat_tools', 'tools', 'INPUT', 'tools', 'Hammer', false, 40),
  ('mcat_rice', 'rice', 'PRODUCE', 'rice', 'Wheat', false, 110),
  ('mcat_cassava', 'cassava', 'PRODUCE', 'cassava', 'Carrot', false, 120),
  ('mcat_cocoa', 'cocoa', 'PRODUCE', 'cocoa', 'Bean', false, 130),
  ('mcat_palm_oil', 'palm-oil', 'PRODUCE', 'palmOil', 'Droplet', false, 140),
  ('mcat_groundnut', 'groundnut', 'PRODUCE', 'groundnut', 'Nut', false, 150),
  ('mcat_coffee', 'coffee', 'PRODUCE', 'coffee', 'Coffee', false, 160),
  ('mcat_vegetables', 'vegetables', 'PRODUCE', 'vegetables', 'Salad', false, 170),
  ('mcat_other_produce', 'other-produce', 'PRODUCE', 'otherProduce', 'Package', false, 190)
ON CONFLICT ("slug") DO NOTHING;
