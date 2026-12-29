"use server";
// A table's saved views. Owners and Editors alike: a view changes what a person sees, never a row.
import { unstable_rethrow } from "next/navigation";
import { errorText, reportError, stackOf } from "@/lib/app-errors";
import { requireMember } from "@/lib/auth";
import type { Json } from "@/lib/database.types";
import { adminClient } from "@/lib/supabase/admin";
import { cleanState, cleanViewName, isViewTable, type SavedView, type ViewState } from "@/lib/views";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

type Saved = { view: SavedView } | { error: string };
const UUID = /^[0-9a-f-]{36}$/i;

async function reported<T>(f: () => Promise<T>): Promise<T | { error: string }> {
  try { return await f(); } catch (e) {
    unstable_rethrow(e);
    await reportError({ source: "action", message: errorText(e), detail: stackOf(e), path: "view actions" });
    return { error: `The server failed: ${errorText(e)}` };
  }
}

const asView = (r: { view_id: string; name: string; state: Json }): SavedView => ({ id: r.view_id, name: r.name, state: r.state as unknown as ViewState });
const asJson = (s: ViewState) => s as unknown as Json; // a grid's filters and columns, already checked by cleanState

export async function saveViewAction(input: { table: string; name: string; state: ViewState }): Promise<Saved> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(async () => {
    const me = await requireMember();
    const name = cleanViewName(input?.name), state = cleanState(input?.state);
    if (!isViewTable(input?.table)) return { error: "This table has no saved views." };
    if (!name) return { error: "Give the view a name of up to 40 characters." };
    if (!state) return { error: "This view could not be saved." };
    const { data, error } = await adminClient().from("table_views")
      .insert({ table_key: input.table, name, state: asJson(state), created_by: me.email }).select("view_id, name, state").single();
    if (error?.code === "23505") return { error: `There is already a view called ${name}.` };
    if (error) throw new Error(error.message);
    return { view: asView(data) };
  });
}

export async function updateViewAction(input: { id: string; state: ViewState }): Promise<Saved> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(async () => {
    await requireMember();
    const state = cleanState(input?.state);
    if (!UUID.test(String(input?.id)) || !state) return { error: "This view could not be saved." };
    const { data, error } = await adminClient().from("table_views")
      .update({ state: asJson(state), updated_at: new Date().toISOString() }).eq("view_id", input.id).select("view_id, name, state").maybeSingle();
    if (error) throw new Error(error.message);
    return data ? { view: asView(data) } : { error: "This view was deleted. Save it as a new one." };
  });
}

export async function deleteViewAction(input: { id: string }): Promise<{ ok: true } | { error: string }> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(async () => {
    await requireMember();
    if (!UUID.test(String(input?.id))) return { error: "This view could not be deleted." };
    const { error } = await adminClient().from("table_views").delete().eq("view_id", input.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
}
