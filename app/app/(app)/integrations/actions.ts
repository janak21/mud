"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { errorText, reportError, stackOf } from "@/lib/app-errors";
import type { Destination } from "@/lib/export";
import { disconnectHubspot } from "@/lib/hubspot-store";
import { removeKey, saveKey } from "@/lib/sequencer-keys";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

// Mud forgets the connection. HubSpot still lists the app until someone removes it there (Settings → Connected apps).
export async function disconnectHubspotAction() {
  if (isDemo()) redirect("/integrations");
  await requireOwner();
  await disconnectHubspot();
  redirect("/integrations?hubspot=disconnected");
}

type State = { error?: string; ok?: string };
const dest = (v: FormDataEntryValue | null): Destination | null => (v === "instantly" || v === "outflo" ? v : null);

async function safely(path: string, f: () => Promise<State>): Promise<State> {
  try { const r = await f(); if (r.ok) revalidatePath("/integrations"); return r; } catch (e) {
    // the message comes from Supabase or the sequencer, never the key itself
    await reportError({ source: "action", message: errorText(e), detail: stackOf(e), path });
    return { error: `The server failed: ${errorText(e)}` };
  }
}

// Owners only. The key is checked with the sequencer, then stored sealed; it is never sent back to the browser.
export async function saveSequencerKeyAction(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  const me = await requireOwner();
  const d = dest(f.get("dest")), key = String(f.get("key") ?? "").trim();
  if (!d) return { error: "Unknown service." };
  if (key.length < 10 || key.length > 500 || /\s/.test(key)) return { error: "That does not look like an API key. Paste the whole key and nothing else." };
  return safely("integrations: save key", () => saveKey(d, key, me.email));
}

export async function removeSequencerKeyAction(_p: State, f: FormData): Promise<State> {
  if (isDemo()) return { error: DEMO_NOTE };
  await requireOwner();
  const d = dest(f.get("dest"));
  if (!d) return { error: "Unknown service." };
  return safely("integrations: remove key", async () => { await removeKey(d); return { ok: "Removed." }; });
}
