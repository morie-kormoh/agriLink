/** One CSV cell; text that a spreadsheet would run as a formula is made harmless. */
function cell(v: unknown) {
  if (typeof v === "number") return String(v);
  const s = v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function csvResponse(name: string, header: string[], rows: unknown[][]) {
  const day = new Date().toISOString().slice(0, 10);
  return new Response(
    [header, ...rows]
      .map((r) => r.map(cell).join(","))
      .join("\n")
      .concat("\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="salonefarm-${name}-${day}.csv"`,
      },
    },
  );
}
