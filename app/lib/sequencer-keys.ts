import "server-only";
// The Instantly and OutFlo API keys an Owner saves on the Integrations page. Kept like the HubSpot connection: sealed with
// HUBSPOT_TOKEN_KEY (AES-GCM) in `integrations`, which no signed-in person can read. A key never goes back to the browser;
// the page shows its workspace, its last 4 characters, who saved it and when.
// A key in the app's settings (INSTANTLY_API_KEY, OUTFLO_API_KEY) still works when none is saved here.
import { adminClient } from "@/lib/supabase/admin";
import type { Destination } from "@/lib/export";
import { seal, unseal } from "@/lib/hubspot";
import { checkSequencerKey, sequencerHttp, type Http } from "@/lib/push";

export type SavedKey = { accountName: string | null; hint: string | null; savedBy: string; savedAt: string };
export type KeyStatus = { saved: SavedKey | null; fromSettings: boolean };

const ENV: Record<Destination, string> = { instantly: "INSTANTLY_API_KEY", outflo: "OUTFLO_API_KEY" };
const sealKey = () => process.env.HUBSPOT_TOKEN_KEY?.trim() || null; // seals every stored secret, not only HubSpot's
export const canSaveKeys = () => !!sealKey();

export async function keyStatus(): Promise<Record<Destination, KeyStatus>> {
  const { data, error } = await adminClient().from("integrations").select("provider, account_name, hint, connected_by, connected_at").in("provider", ["instantly", "outflo"]);
  if (error) throw new Error(error.message);
  const of = (d: Destination): KeyStatus => {
    const r = data?.find((x) => x.provider === d);
    return { saved: r ? { accountName: r.account_name, hint: r.hint, savedBy: r.connected_by, savedAt: r.connected_at } : null, fromSettings: !!process.env[ENV[d]]?.trim() };
  };
  return { instantly: of("instantly"), outflo: of("outflo") };
}

// The sequencer's API with the saved key, else the settings key, else null.
export async function sequencerApi(dest: Destination): Promise<Http | null> {
  const { data, error } = await adminClient().from("integrations").select("refresh_token").eq("provider", dest).maybeSingle();
  if (error) throw new Error(error.message);
  if (data) {
    const k = sealKey();
    let key: string;
    try { if (!k) throw new Error(); key = unseal(data.refresh_token, k); } catch {
      throw new Error(`Mud cannot read the saved ${dest === "instantly" ? "Instantly" : "OutFlo"} key (HUBSPOT_TOKEN_KEY changed?). An Owner saves it again on the Integrations page.`);
    }
    return sequencerHttp(dest, key);
  }
  const env = process.env[ENV[dest]]?.trim();
  return env ? sequencerHttp(dest, env) : null;
}

// Checks the key with the sequencer first; only a key that works is stored.
export async function saveKey(dest: Destination, key: string, by: string): Promise<{ error?: string; ok?: string }> {
  const k = sealKey();
  if (!k) return { error: "This app cannot store keys yet: HUBSPOT_TOKEN_KEY is not set in its settings." };
  const check = await checkSequencerKey(dest, sequencerHttp(dest, key));
  if ("error" in check) return check;
  const { error } = await adminClient().from("integrations").upsert({
    provider: dest, account_id: check.accountId, account_name: check.accountName, refresh_token: seal(key, k), hint: key.slice(-4),
    connected_by: by, connected_at: new Date().toISOString(),
  }, { onConflict: "provider" });
  if (error) throw new Error(error.message);
  return { ok: `Saved. It belongs to ${check.accountName}.` };
}

export async function removeKey(dest: Destination) {
  const { error } = await adminClient().from("integrations").delete().eq("provider", dest);
  if (error) throw new Error(error.message);
}
