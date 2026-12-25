/** Plain text with "## headings" and "- lists". Never HTML, so an admin's text can't break the page. */
export function RichText({ text }: { text: string }) {
  const blocks: { kind: "h" | "ul" | "p"; lines: string[] }[] = [];
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      open = false;
      continue;
    }
    const kind = line.startsWith("## ") ? "h" : line.startsWith("- ") ? "ul" : "p";
    const last = blocks.at(-1);
    const content = kind === "p" ? line : line.replace(/^(##|-) +/, "");
    if (open && last?.kind === kind && kind !== "h") last.lines.push(content);
    else blocks.push({ kind, lines: [content] });
    open = true;
  }
  return (
    <div className="space-y-4 text-lg leading-relaxed">
      {blocks.map((b, i) =>
        b.kind === "h" ? (
          <h2 key={i} className="font-display pt-4 text-2xl font-bold">
            {b.lines[0]}
          </h2>
        ) : b.kind === "ul" ? (
          <ul key={i} className="list-disc space-y-1 pl-6">
            {b.lines.map((l, j) => (
              <li key={j}>{l}</li>
            ))}
          </ul>
        ) : (
          <p key={i} className="whitespace-pre-line">
            {b.lines.join("\n")}
          </p>
        ),
      )}
    </div>
  );
}
