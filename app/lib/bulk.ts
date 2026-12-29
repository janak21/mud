// One message for an action run over many rows: how many changed, and why the rest were skipped.
export function tally(verb: string, done: number, errors: string[]): { ok?: string; error?: string } {
  const why = [...new Set(errors)].slice(0, 2).join(" ");
  if (!errors.length) return { ok: `${verb} ${done} ${done === 1 ? "row" : "rows"}.` };
  if (!done) return { error: why };
  return { ok: `${verb} ${done} ${done === 1 ? "row" : "rows"}. ${errors.length} skipped: ${why}` };
}

// Runs one row at a time, so two edits to the same record never race, and collects every refusal.
export async function eachRow<T>(rows: T[], one: (row: T) => Promise<{ error?: string }>): Promise<{ done: number; errors: string[] }> {
  let done = 0; const errors: string[] = [];
  for (const row of rows) {
    let r: { error?: string };
    try { r = await one(row); } catch { r = { error: "Could not reach the app." }; }
    if (r.error) errors.push(r.error); else done++;
  }
  return { done, errors };
}
