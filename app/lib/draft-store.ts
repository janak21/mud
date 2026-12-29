import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import type { DraftStore, StoredDraft } from "@/lib/drafts";

// One string literal, so supabase-js can type the rows from the column list.
const COLS = "draft_id, campaign_id, company_id, contact_id, step, channel, subject, body, proof_id, human_edited, suggested_subject, suggested_body, suggested_proof_id, suggested_recipe_hash";

// Writes with the secret key: the caller (a server action) has already checked who is asking.
export function supabaseDraftStore(): DraftStore {
  const db = adminClient();
  return {
    async getDraft(id) {
      const { data } = await db.from("drafts").select(COLS).eq("draft_id", id).maybeSingle();
      return (data as StoredDraft | null) ?? null; // a malformed id is an error from PostgREST: treated as not found
    },
    async followingCopies(d) {
      // inner join: only copies whose contact is still in the campaign (a removed contact's copy is left alone)
      const { data, error } = await db.from("drafts").select(`${COLS}, contacts!inner(removed_at)`).eq("campaign_id", d.campaign_id)
        .eq("company_id", d.company_id).eq("step", d.step).eq("channel", d.channel).not("contact_id", "is", null)
        .eq("human_edited", false).is("contacts.removed_at", null);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as StoredDraft[]; // the joined contacts field rides along unused
    },
    async update(ids, patch) {
      const { error } = await db.from("drafts").update(patch).in("draft_id", ids);
      return error ? { error: error.message } : {};
    },
    async updateFollowing(ids, patch) {
      // the same filter as followingCopies, applied again in the write itself (as cmd_drafts does)
      const { data, error } = await db.from("drafts").update(patch).in("draft_id", ids)
        .eq("human_edited", false).select("draft_id");
      return error ? { error: error.message } : { ids: (data ?? []).map((r) => r.draft_id) };
    },
    async updateIfUnchanged(d, patch, following) {
      let q = db.from("drafts").update(patch).eq("draft_id", d.draft_id).eq("body", d.body);
      q = d.subject === null ? q.is("subject", null) : q.eq("subject", d.subject);
      q = d.proof_id === null ? q.is("proof_id", null) : q.eq("proof_id", d.proof_id);
      if (following) q = q.eq("human_edited", false);
      const { data, error } = await q.select("draft_id");
      return error ? { error: error.message } : { ids: (data ?? []).map((r) => r.draft_id) };
    },
    async suggestOnCopies(d, patch) {
      const { error } = await db.from("drafts").update(patch).eq("campaign_id", d.campaign_id).eq("company_id", d.company_id)
        .eq("step", d.step).eq("channel", d.channel).not("contact_id", "is", null).eq("human_edited", true);
      return error ? { error: error.message } : {};
    },
    async addRevisions(rows) {
      const { error } = await db.from("draft_revisions").insert(rows);
      return error ? { error: error.message } : {};
    },
  };
}
