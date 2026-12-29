import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { searchTerm } from "@/lib/commands";
import { createClient } from "@/lib/supabase/server";

// The command palette's company search: names and domains of companies in a campaign, read as the signed-in person.
export async function GET(req: Request) {
  const q = searchTerm(new URL(req.url).searchParams.get("q") ?? "");
  const headers = { "Cache-Control": "no-store" };
  if (q.length < 2) return NextResponse.json({ companies: [] }, { headers });
  const supabase = await createClient();
  const [me, { data, error }] = await Promise.all([getAppUser(), supabase.from("companies").select("company_id, name, domain, campaign_companies!inner(campaign_id)")
    .or(`name.ilike.%${q}%,domain.ilike.%${q}%`).order("name").limit(6)]);
  if (!me || me.mustChangePassword) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (error) throw new Error(error.message);
  return NextResponse.json({ companies: data.map((c) => ({ id: c.company_id, name: c.name ?? c.domain, domain: c.domain, campaigns: c.campaign_companies.map((x) => x.campaign_id) })) }, { headers });
}
