import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { linkedinKey, type Destination, type ExportCandidate, type ExportRow, type ExportStore, type Touch } from "@/lib/export";
import { fetchAll, painLabel } from "@/lib/rows";

// Reads and writes with the secret key: historical_touches has no read policy for the app, and the caller (a server action,
// or the push) has already checked who is asking.
export function supabaseExportStore(): ExportStore {
  const db = adminClient();
  return {
    async candidates(campaign) {
      const [contacts, cc, dx, pains, ev, sent] = await Promise.all([
        fetchAll((a, b) => db.from("contacts")
          .select("contact_id, company_id, full_name, title, persona, email, email_status, linkedin_url, removed_at, drafts(draft_id, step, channel, subject, body, proof_id)")
          .eq("campaign_id", campaign).order("contact_id").range(a, b)),
        fetchAll((a, b) => db.from("campaign_companies").select("company_id, status, companies(domain, name)").eq("campaign_id", campaign).order("company_id").range(a, b)),
        fetchAll((a, b) => db.from("diagnoses").select("company_id, tier, pain_id, score, lead_persona, evidence_ids").eq("campaign_id", campaign).order("company_id").range(a, b)),
        fetchAll((a, b) => db.from("pain_library").select("pain_id, name").order("pain_id").range(a, b)),
        fetchAll((a, b) => db.from("evidence").select("evidence_id, url").eq("campaign_id", campaign).order("evidence_id").range(a, b)),
        // who already went to which sequencer in this campaign (a row the sequencer rejected doesn't count)
        fetchAll((a, b) => db.from("export_rows").select("row_id, contact_id, export_batches!inner(campaign_id, destination)")
          .eq("export_batches.campaign_id", campaign).is("push_error", null).order("row_id").range(a, b)),
      ]);
      const pushed = new Map<string, Destination[]>();
      for (const r of sent) {
        const d = (r.export_batches as { destination: string } | null)?.destination as Destination | undefined;
        if (r.contact_id && d) pushed.set(r.contact_id, [...(pushed.get(r.contact_id) ?? []), d]);
      }
      const company = new Map(cc.map((c) => [c.company_id, c]));
      const diag = new Map(dx.map((d) => [d.company_id, d]));
      const names = new Map(pains.map((p) => [p.pain_id, p.name]));
      const url = new Map(ev.map((e) => [e.evidence_id, e.url]));
      return contacts.map((k): ExportCandidate => {
        const c = company.get(k.company_id);
        const co = c?.companies as { domain: string; name: string | null } | null | undefined;
        const d = diag.get(k.company_id);
        return {
          contactId: k.contact_id, companyId: k.company_id, name: k.full_name, title: k.title, persona: k.persona, email: k.email, emailStatus: k.email_status,
          linkedin: k.linkedin_url, removed: !!k.removed_at, pushedTo: pushed.get(k.contact_id) ?? [],
          company: co?.name ?? co?.domain ?? "?", domain: co?.domain ?? "?", companyStatus: c?.status ?? "UNKNOWN",
          tier: d?.tier ?? null, pain: d ? painLabel(d.pain_id, names) : null, points: d?.score ?? null, leadPersona: d?.lead_persona ?? null,
          evidenceLinks: [...new Set((d?.evidence_ids ?? []).map((id: string) => url.get(id)).filter((u): u is string => !!u))],
          drafts: (k.drafts ?? []).filter((x) => x.channel === "email").map((x) => ({
            draftId: x.draft_id, step: x.step, subject: x.subject, body: x.body, proofId: x.proof_id,
          })),
        };
      });
    },
    async touches(campaign, emails, linkedins, sinceIso) {
      const chunks = Array.from({ length: Math.ceil(emails.length / 100) }, (_, i) => emails.slice(i * 100, i * 100 + 100));
      const fromHistory = (rows: { email: string | null; linkedin_url: string | null; campaign_name: string; last_sent_at: string | null; first_sent_at: string | null; imported_at: string }[]) =>
        rows.map((t): Touch => ({ email: t.email, linkedin: t.linkedin_url, campaign: t.campaign_name, at: t.last_sent_at ?? t.first_sent_at ?? t.imported_at }));
      // every source is read at the same time: one round trip, not one per source and chunk
      const [history, sent, exported, li] = await Promise.all([
        Promise.all(chunks.map(async (chunk) => {
          const h = await db.from("historical_touches").select("email, linkedin_url, campaign_name, last_sent_at, first_sent_at, imported_at").in("email", chunk);
          if (h.error) throw new Error(h.error.message);
          return fromHistory(h.data ?? []);
        })),
        // the engine's own sends in other campaigns (stage 8 imports them into outcomes)
        Promise.all(chunks.map(async (chunk) => {
          const o = await db.from("outcomes").select("campaign_id, sent_at, contacts!inner(email)").neq("campaign_id", campaign)
            .gte("sent_at", sinceIso).in("contacts.email", chunk);
          if (o.error) throw new Error(o.error.message);
          return (o.data ?? []).filter((t) => t.sent_at).map((t): Touch => ({
            email: (t.contacts as { email: string | null } | null)?.email ?? null, linkedin: null, campaign: t.campaign_id, at: t.sent_at!,
          }));
        })),
        // contacts exported from other campaigns, not yet imported as sent (stage 8): they count as touched too
        (async () => {
          const batches = await db.from("export_batches").select("batch_id, campaign_id, created_at").neq("campaign_id", campaign).gte("created_at", sinceIso);
          if (batches.error) throw new Error(batches.error.message);
          const when = new Map((batches.data ?? []).map((b) => [b.batch_id, b]));
          const ids = [...when.keys()];
          const pages = await Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
            fetchAll((a, z) => db.from("export_rows").select("batch_id, row").in("batch_id", ids.slice(i * 100, i * 100 + 100)).is("push_error", null).order("row_id").range(a, z))));
          return pages.flat().map((r): Touch => {
            const b = when.get(r.batch_id)!;
            const row = r.row as { email?: string | null; linkedin?: string | null };
            return { email: row.email ?? null, linkedin: row.linkedin ?? null, campaign: b.campaign_id, at: b.created_at };
          });
        })(),
        // LinkedIn history for these people only: the database applies the same key rule as linkedinKey (linkedin_touches in the
        // migrations; a parity test checks the two on every stored URL), and planExport still matches with linkedinKey
        (async () => {
          const keys = [...new Set(linkedins.map(linkedinKey).filter((k): k is string => !!k))];
          if (!keys.length) return [];
          const r = await db.rpc("linkedin_touches", { p_keys: keys });
          if (r.error) throw new Error(r.error.message);
          return fromHistory(r.data ?? []);
        })(),
      ]);
      return [...history.flat(), ...sent.flat(), ...exported, ...li];
    },
    async cooldownDays(campaign) {
      const { data } = await db.from("campaigns").select("config").eq("campaign_id", campaign).single();
      const days = (data?.config as { dedupe?: { cooldown_days?: number } } | null)?.dedupe?.cooldown_days;
      return typeof days === "number" && days > 0 ? days : 45;
    },
    async saveBatch(batch, rows) {
      // One transaction in the database: the batch and its rows, or nothing (export_batch).
      const { data, error } = await db.rpc("export_batch", {
        p_campaign: batch.campaign, p_by: batch.by, p_left_out: batch.leftOut, p_rows: rows, p_destination: batch.destination, p_status: batch.status,
      });
      if (error) return { error: error.message.includes("export_conflict") ? "Some contacts changed meanwhile (another push, an edit or a removal). Nothing was sent. Reload and try again." : error.message };
      return { batchId: data as string };
    },
    async finishBatch(batchId, target, results) {
      const { error } = await db.rpc("finish_push", { p_batch: batchId, p_target_id: target.id as string, p_target_name: target.name, p_results: results });
      if (error) throw new Error(`The push went through but its result was not saved: ${error.message}`);
    },
  };
}

// The stored rows of one batch: the exact values that went into its files.
export async function batchRows(batchId: string, campaign: string): Promise<ExportRow[] | null> {
  const db = adminClient();
  const b = await db.from("export_batches").select("batch_id").eq("batch_id", batchId).eq("campaign_id", campaign).maybeSingle();
  if (b.error || !b.data) return null;
  const rows = await fetchAll((a, z) => db.from("export_rows").select("row").eq("batch_id", batchId).order("row_id").range(a, z));
  return rows.map((r) => r.row as ExportRow);
}
