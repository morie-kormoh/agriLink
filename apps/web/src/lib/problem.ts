/** The most useful message of a failed action: what is wrong with a field, or the error itself. */
export function problem(r: { error: string; fieldErrors?: Record<string, string[]> }) {
  return Object.values(r.fieldErrors ?? {})[0]?.[0] ?? r.error;
}
