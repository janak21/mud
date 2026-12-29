import "server-only";
// HubSpot's side of Supabase: the connection (integrations, read with the secret key only), a short-lived access token kept
// in memory, and the links that say what went to HubSpot (hubspot_links).
import { adminClient } from "@/lib/supabase/admin";
import { makeHttp, type Http } from "@/lib/push";
import { ensureMudFields, hubspotSettings, introspect, seal, tokenCall, unseal, type HubspotSettings, type Kind, type Link, type LinkStore } from "@/lib/hubspot";

export type Connection = { accountId: string; accountName: string | null; connectedBy: string; connectedAt: string };

const api = (token: string): Http => makeHttp("https://api.hubapi.com", { Authorization: `Bearer ${token}` });
// One access token per process, refreshed a little before HubSpot's 30 minutes run out.
type Cached = { sealed: string; token: string; until: number };
const g = globalThis as { __hubspotToken?: Cached };

export async function hubspotConnection(): Promise<Connection | null> {
  const { data, error } = await adminClient().from("integrations").select("account_id, account_name, connected_by, connected_at").eq("provider", "hubspot").maybeSingle();
  if (error) throw new Error(error.message);
  return data ? { accountId: data.account_id, accountName: data.account_name, connectedBy: data.connected_by, connectedAt: data.connected_at } : null;
}

// After an Owner says yes in HubSpot: trade the code for tokens, add Mud's fields to the account, and keep the connection.
export async function connectHubspot(s: HubspotSettings, code: string, by: string): Promise<Connection> {
  const t = await tokenCall(s, { code });
  const who = await introspect(s, t.access_token);
  const accountId = t.hub_id != null ? String(t.hub_id) : who.hubId;
  if (!accountId) throw new Error("HubSpot did not say which account was connected.");
  await ensureMudFields(api(t.access_token));
  const row = { provider: "hubspot", account_id: accountId, account_name: who.domain, refresh_token: seal(t.refresh_token, s.tokenKey), connected_by: by, connected_at: new Date().toISOString() };
  const { error } = await adminClient().from("integrations").upsert(row, { onConflict: "provider" });
  if (error) throw new Error(error.message);
  g.__hubspotToken = { sealed: row.refresh_token, token: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
  return { accountId, accountName: who.domain, connectedBy: by, connectedAt: row.connected_at };
}

export async function disconnectHubspot() {
  const { error } = await adminClient().from("integrations").delete().eq("provider", "hubspot");
  if (error) throw new Error(error.message);
  g.__hubspotToken = undefined;
}

// HubSpot's API as the connected account, or null when HubSpot is not set up or not connected.
export async function hubspotApi(): Promise<{ http: Http; portal: string } | null> {
  const s = hubspotSettings();
  if (!s) return null;
  const { data, error } = await adminClient().from("integrations").select("account_id, refresh_token").eq("provider", "hubspot").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  let c = g.__hubspotToken;
  if (!c || c.sealed !== data.refresh_token || c.until < Date.now()) {
    let refresh: string;
    try { refresh = unseal(data.refresh_token, s.tokenKey); } catch {
      throw new Error("Mud cannot read the saved HubSpot connection (HUBSPOT_TOKEN_KEY changed?). An Owner reconnects HubSpot on the Integrations page.");
    }
    const t = await tokenCall(s, { refresh_token: refresh });
    let sealed = data.refresh_token;
    if (t.refresh_token && t.refresh_token !== refresh) { // HubSpot may hand out a new refresh token: keep the newest
      sealed = seal(t.refresh_token, s.tokenKey);
      await adminClient().from("integrations").update({ refresh_token: sealed }).eq("provider", "hubspot");
    }
    c = g.__hubspotToken = { sealed, token: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
  }
  return { http: api(c.token), portal: data.account_id };
}

// Mud's fields are made on connect. A connection made before a field existed gets it before its next push, once per process.
const fieldsReady = ((globalThis as { __hubspotFields?: Set<string> }).__hubspotFields ??= new Set<string>());
export async function ensureFields(api: { http: Http; portal: string }) {
  if (fieldsReady.has(api.portal)) return;
  await ensureMudFields(api.http);
  fieldsReady.add(api.portal);
}

const chunks = <T,>(xs: T[], size: number) => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, i * size + size));

// What went to this HubSpot account before. Keys go in pieces: a long id list would make the request URL too long.
export function supabaseLinkStore(portal: string, by: string): LinkStore {
  const db = adminClient();
  return {
    async links(kind: Kind, keys: string[]) {
      const out = new Map<string, Link>();
      for (const part of chunks([...new Set(keys)], 150)) {
        const { data, error } = await db.from("hubspot_links").select("mud_key, hubspot_id, hash").eq("portal_id", portal).eq("kind", kind).in("mud_key", part);
        if (error) throw new Error(error.message);
        for (const r of data ?? []) out.set(r.mud_key, { hubspotId: r.hubspot_id, hash: r.hash });
      }
      return out;
    },
    async save(kind: Kind, rows) {
      for (const part of chunks(rows, 500)) {
        const { error } = await db.from("hubspot_links").upsert(part.map((r) => ({ portal_id: portal, kind, mud_key: r.key, hubspot_id: r.hubspotId, hash: r.hash,
          pushed_by: by, pushed_at: new Date().toISOString() })), { onConflict: "portal_id,kind,mud_key" });
        if (error) throw new Error(error.message);
      }
    },
  };
}
