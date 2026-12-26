import { getPhoto } from "@/server/market/products";

/** Product photos (stored in Postgres, compressed in the browser). Cached by browsers and the CDN. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ productId: string; n: string }> },
) {
  const { productId, n } = await params;
  const sort = Number(n);
  if (!Number.isInteger(sort) || sort < 0 || sort > 10) return new Response(null, { status: 404 });
  const photo = await getPhoto(productId, sort);
  if (!photo) return new Response(null, { status: 404 });
  // Photos can be removed or reordered, so browsers ask again after a few minutes.
  const headers = {
    "cache-control": "public, max-age=300, stale-while-revalidate=3600",
    etag: `"${productId}-${photo.createdAt.getTime()}"`,
  };
  if (req.headers.get("if-none-match")?.includes(headers.etag))
    return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(photo.data), {
    headers: { ...headers, "content-type": photo.mime },
  });
}
