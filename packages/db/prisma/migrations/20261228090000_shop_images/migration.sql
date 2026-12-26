-- CreateEnum
CREATE TYPE "ShopImageKind" AS ENUM ('LOGO', 'COVER');

-- AlterTable
ALTER TABLE "MarketSeller" ADD COLUMN     "coverAt" TIMESTAMP(3),
ADD COLUMN     "logoAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MarketShopImage" (
    "sellerId" TEXT NOT NULL,
    "kind" "ShopImageKind" NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "MarketShopImage_pkey" PRIMARY KEY ("sellerId","kind")
);

-- AddForeignKey
ALTER TABLE "MarketShopImage" ADD CONSTRAINT "MarketShopImage_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "MarketSeller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
