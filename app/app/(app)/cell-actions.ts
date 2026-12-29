"use server";
import { requireMember } from "@/lib/auth";
import { supabaseCellStore } from "@/lib/cell-store";
import { editCompanyCell, editContactCell } from "@/lib/cells";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

type ActionResult = { error?: string; ok?: string };
const str = (v: unknown) => (typeof v === "string" ? v : "");
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

// The tables' spreadsheet edits. The caller says live.changed(): the open sheet reloads the changed rows (lib/live.ts).
function done(r: { error?: string }): ActionResult {
  if (r.error) return { error: r.error };
  return { ok: "Saved." };
}

export async function editCompanyCellAction(input: { campaign: string; companyId: string; field: string; value: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  return done(await editCompanyCell(supabaseCellStore(), me,
    { campaign: str(input?.campaign), companyId: str(input?.companyId), field: str(input?.field), value: str(input?.value) }));
}

export async function editContactCellAction(input: { contactIds: string[]; field: string; value: string }): Promise<ActionResult> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireMember();
  return done(await editContactCell(supabaseCellStore(), me, { contactIds: ids(input?.contactIds), field: str(input?.field), value: str(input?.value) }));
}
