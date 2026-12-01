import { getPhoto } from "@/server/market/products";

/** Product photos (stored in Postgres, compressed in the browser). Cached by browsers and the CDN. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ productId: string; n: string }> },
) {
  const { productId, n } = await params;
  const sort = Number(n);
  if (!Number.isInteger(sort) || sort < 0 || sort > 10) return new Response(null, { status: 404 });
  const photo = await getPhoto(productId, sort);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "content-type": photo.mime,
      "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
      etag: `"${productId}-${sort}-${photo.createdAt.getTime()}"`,
    },
  });
}
