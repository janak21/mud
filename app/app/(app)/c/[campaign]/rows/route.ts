import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { asOf, changedIds, loadCompanies, loadContacts, MAX_CHANGED } from "@/lib/data";

// A sheet's rows changed after `since` (lib/live.ts): { at, rows, gone }, or { at, full: true } when so much changed that
// the page should reload whole. The person check and the first read run at once, as in ../runs/route.ts: nothing read is
// used or sent until the check passes.
export async function GET(req: Request, { params }: { params: Promise<{ campaign: string }> }) {
  const { campaign } = await params;
  const url = new URL(req.url);
  const sheet = url.searchParams.get("sheet");
  const since = url.searchParams.get("since") ?? "";
  const ok = (sheet === "companies" || sheet === "contacts") && !Number.isNaN(Date.parse(since));
  const at = asOf();
  const [me, changed] = await Promise.all([getAppUser(), ok
    ? changedIds(campaign, sheet, new Date(since).toISOString()).then((v) => ({ v }), (e: unknown) => ({ e })) : null]);
  if (!me || me.mustChangePassword) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if (!changed) return NextResponse.json({ error: "Bad request." }, { status: 400 });
  if ("e" in changed) throw changed.e;
  const ids = changed.v;
  const headers = { "Cache-Control": "no-store" };
  if (ids.length > MAX_CHANGED) return NextResponse.json({ at, full: true }, { headers });
  const rows = !ids.length ? [] : sheet === "companies" ? await loadCompanies(campaign, ids) : await loadContacts(campaign, ids);
  const have = new Set(rows.map((r) => ("contactId" in r ? r.contactId : r.companyId)));
  return NextResponse.json({ at, rows, gone: ids.filter((id) => !have.has(id)) }, { headers });
}
