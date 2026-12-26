import { getShopImage } from "@/server/market/images";

const KINDS = { logo: "LOGO", cover: "COVER" } as const;

/** A shop's logo or cover. The address carries `?v=`, which changes with every new picture. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sellerId: string; kind: string }> },
) {
  const { sellerId, kind } = await params;
  const image = Object.hasOwn(KINDS, kind)
    ? await getShopImage(sellerId, KINDS[kind as keyof typeof KINDS])
    : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: { "content-type": image.mime, "cache-control": "public, max-age=604800" },
  });
}
