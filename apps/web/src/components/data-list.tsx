import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@agrilink/ui/components/table";

/** A plain table in a card: heads, rows of cells, and a line when there is nothing to show. */
export function DataList({
  heads,
  rows,
  empty,
}: {
  /** `true` as second value: numbers, aligned right */
  heads: [React.ReactNode, boolean?][];
  rows: { key: string; cells: React.ReactNode[] }[];
  empty: React.ReactNode;
}) {
  const align = (i: number) => (heads[i]?.[1] ? "text-right tabular-nums" : undefined);
  return (
    <div className="bg-card overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            {heads.map(([h], i) => (
              <TableHead key={i} className={align(i)}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length ? (
            rows.map((r) => (
              <TableRow key={r.key}>
                {r.cells.map((c, i) => (
                  <TableCell key={i} className={align(i)}>
                    {c}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={heads.length} className="text-muted-foreground py-8 text-center">
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
