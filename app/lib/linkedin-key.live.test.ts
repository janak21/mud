import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { linkedinKey } from "@/lib/export";
import { fetchAll } from "@/lib/rows";

// The database's linkedin_key (used by the export's cooldown check) must give the same key as the app's linkedinKey, on every
// stored URL. Live: QA_LIVE=1 npx vitest run lib/linkedin-key.live.test.ts (reads only, with the secret key from .env.local).
const live = process.env.QA_LIVE === "1";
describe.skipIf(!live)("linkedin_key parity", () => {
  it("matches the app on every stored LinkedIn URL and on odd forms", async () => {
    process.loadEnvFile(fileURLToPath(new URL("../.env.local", import.meta.url)));
    const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
    const odd = [" https://KE.linkedin.com/in/Ana-Old/?x=1 ", "http://www.linkedin.com/in/ana//", "linkedin.com/in/ana#about",
      "https://tr.linkedin.com/in/b%C3%BC/", "https://www.linkedin.com/", "https://example.com/in/ana", "\thttps://ca.linkedin.com/in/x\n"];
    const stored = await fetchAll((a, b) => db.from("historical_touches").select("touch_id, linkedin_url").not("linkedin_url", "is", null).order("touch_id").range(a, b));
    const urls = [...new Set([...stored.map((r) => r.linkedin_url as string), ...odd])];
    const bad: string[] = [];
    for (let i = 0; i < urls.length; i += 500) {
      const chunk = urls.slice(i, i + 500);
      const { data, error } = await db.rpc("linkedin_keys_for_test", { p_urls: chunk });
      if (error) throw new Error(error.message);
      (data as (string | null)[]).forEach((k, j) => { if (k !== linkedinKey(chunk[j])) bad.push(`${JSON.stringify(chunk[j])}: db ${k} app ${linkedinKey(chunk[j])}`); });
    }
    expect(urls.length).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  }, 60_000);
});
