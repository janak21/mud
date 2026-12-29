import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { loadCompanyPanel, loadContactPanel } from "@/lib/data";
import { loadQaContext } from "@/lib/qa-context";

// The side panel's data, read as the signed-in person (row-level security applies). The table page no longer re-renders
// when a panel opens: the panel asks here, so opening a row costs one small request, not a reload of every row.
export async function GET(req: Request, { params }: { params: Promise<{ campaign: string }> }) {
  const { campaign } = await params;
  const q = new URL(req.url).searchParams;
  const company = q.get("company"), contact = q.get("contact");
  if (!company === !contact) return NextResponse.json({ error: "Ask for one company or one contact." }, { status: 400 });
  // the person check and the reads run at once (one round trip, not two). The reads run as the signed-in person, so
  // row-level security returns nothing to anyone not listed; and nothing is sent unless the check passes.
  const [me, panel, qa] = await Promise.all([
    getAppUser(), company ? loadCompanyPanel(campaign, company) : loadContactPanel(campaign, contact!), loadQaContext(campaign),
  ]);
  if (!me || me.mustChangePassword) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  return NextResponse.json({ panel, qa, isOwner: me.role === "owner" }, { headers: { "Cache-Control": "no-store" } });
}
