import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { loadRunView } from "@/lib/data";

// Polled every 2 seconds by the campaign sheets while a run is active, and after live.changed(). With ?since= (the view's
// `at`) it returns only the cells changed after it (RunViewDelta). The person is checked first: the read throws under
// row-level security for anyone signed out or not listed, which would be a 500 instead of a 401. The check and the read run
// at once (one round trip, not two); the read's result or error is used only once the check has passed.
export async function GET(req: Request, { params }: { params: Promise<{ campaign: string }> }) {
  const { campaign } = await params;
  const since = new URL(req.url).searchParams.get("since");
  const [me, view] = await Promise.all([getAppUser(), (since && !Number.isNaN(Date.parse(since))
    ? loadRunView(campaign, new Date(since).toISOString()) : loadRunView(campaign)).then((v) => ({ v }), (e: unknown) => ({ e }))]);
  if (!me || me.mustChangePassword) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  if ("e" in view) throw view.e;
  return NextResponse.json(view.v, { headers: { "Cache-Control": "no-store" } });
}
