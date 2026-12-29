import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import type { CellStore } from "@/lib/cells";

// Writes with the secret key: the caller (a server action) has already checked who is asking.
export function supabaseCellStore(): CellStore {
  const db = adminClient();
  const ok = ({ error }: { error: { message: string } | null }) => (error ? { error: error.message } : {});
  return {
    async companyRow(campaign, companyId) {
      const [cc, dx] = await Promise.all([
        db.from("campaign_companies").select("status").eq("campaign_id", campaign).eq("company_id", companyId).maybeSingle(),
        db.from("diagnoses").select("tier, pain_id").eq("campaign_id", campaign).eq("company_id", companyId).maybeSingle(),
      ]);
      return cc.data ? { status: cc.data.status, diagnosis: dx.data ? { tier: dx.data.tier, painId: dx.data.pain_id } : null } : null;
    },
    async pains() {
      return (await db.from("pain_library").select("pain_id, name")).data ?? [];
    },
    async contacts(ids) {
      return (await db.from("contacts").select("contact_id, removed_at").in("contact_id", ids)).data ?? [];
    },
    async setStatus(campaign, companyId, from, to, detail) {
      const { data, error } = await db.from("campaign_companies").update({ status: to, status_detail: detail })
        .eq("campaign_id", campaign).eq("company_id", companyId).eq("status", from).select("company_id");
      return error ? { error: error.message } : { changed: data?.length ?? 0 };
    },
    async updateDiagnosis(campaign, companyId, patch) {
      return ok(await db.from("diagnoses").update(patch).eq("campaign_id", campaign).eq("company_id", companyId));
    },
    async updateCompany(companyId, patch) {
      return ok(await db.from("companies").update(patch).eq("company_id", companyId));
    },
    async updateContacts(ids, patch) {
      return ok(await db.from("contacts").update(patch).in("contact_id", ids).is("removed_at", null));
    },
  };
}
