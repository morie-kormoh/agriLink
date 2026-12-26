/** Pictures are made small in the browser, so uploads stay light on a slow phone connection. */

const MAX_BYTES = 290 * 1024;

function encode(
  bitmap: ImageBitmap,
  size: { w: number; h: number },
  from: { x: number; y: number; w: number; h: number },
): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.w);
  canvas.height = Math.round(size.h);
  const ctx = canvas.getContext("2d")!;
  // JPEG has no transparency: without this a clear logo background turns black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, from.x, from.y, from.w, from.h, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const q of [0.82, 0.7, 0.6, 0.5, 0.4]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if ((url.length * 3) / 4 < MAX_BYTES) return url;
  }
  throw new Error("too large");
}

/** The whole picture, longest side at most `maxSide`. */
export async function shrinkImage(file: Blob, maxSide = 1200): Promise<string> {
  const b = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(b.width, b.height));
  return encode(
    b,
    { w: b.width * scale, h: b.height * scale },
    { x: 0, y: 0, w: b.width, h: b.height },
  );
}

/** The middle of the picture, cut to the shape w × h (never enlarged). */
export async function cropImage(file: Blob, w: number, h: number): Promise<string> {
  const b = await createImageBitmap(file);
  const fit = Math.min(b.width / w, b.height / h);
  const cw = w * fit;
  const ch = h * fit;
  const scale = Math.min(1, w / cw);
  return encode(
    b,
    { w: cw * scale, h: ch * scale },
    { x: (b.width - cw) / 2, y: (b.height - ch) / 2, w: cw, h: ch },
  );
}
