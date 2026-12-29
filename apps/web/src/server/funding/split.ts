/**
 * Share an amount by weight, in whole cents, never giving anyone more than they have left. What a
 * full one can't take goes to the others. The shares always add up to `total` when it fits.
 */
export function splitByWeight(total: bigint, rows: { weight: bigint; left: bigint }[]): bigint[] {
  const out = rows.map(() => 0n);
  let rest = total;
  let open = rows.map((_, i) => i).filter((i) => rows[i]!.left > 0n && rows[i]!.weight > 0n);
  while (rest > 0n && open.length) {
    const sum = open.reduce((s, i) => s + rows[i]!.weight, 0n);
    const pot = rest;
    const full = open.filter((i) => pot * rows[i]!.weight >= rows[i]!.left * sum);
    if (full.length) {
      for (const i of full) {
        out[i] = rows[i]!.left;
        rest -= rows[i]!.left;
      }
      open = open.filter((i) => !full.includes(i));
      continue;
    }
    for (const i of open) {
      out[i] = (pot * rows[i]!.weight) / sum;
      rest -= out[i]!;
    }
    // The last cents go to those who lost most by rounding down.
    const lost = (i: number) => (pot * rows[i]!.weight) % sum;
    const order = [...open].sort((a, b) =>
      lost(b) > lost(a) ? 1 : lost(b) < lost(a) ? -1 : a - b,
    );
    for (const i of order) {
      if (rest === 0n) break;
      out[i]! += 1n;
      rest -= 1n;
    }
    break;
  }
  return out;
}
