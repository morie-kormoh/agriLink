import "server-only";
import { prisma } from "@agrilink/db";
import { marketAddressSchema } from "@agrilink/validation";
import { AppError } from "../errors";

/** The shopper's saved delivery address; it pre-fills checkout. */
export async function getAddress(userId: string) {
  return prisma.marketAddress.findUnique({ where: { userId } });
}

export async function saveAddress(userId: string, input: { districtId: string; address: string }) {
  const data = marketAddressSchema.parse(input);
  if (!(await prisma.district.findUnique({ where: { id: data.districtId } })))
    throw new AppError("VALIDATION", "Choose a district.");
  await prisma.marketAddress.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
  });
}

export async function deleteAddress(userId: string) {
  await prisma.marketAddress.deleteMany({ where: { userId } });
}
