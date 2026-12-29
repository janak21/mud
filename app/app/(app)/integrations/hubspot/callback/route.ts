import { NextResponse, type NextRequest } from "next/server";
import { getAppUser } from "@/lib/auth";
import { errorText, reportError, stackOf } from "@/lib/app-errors";
import { hubspotSettings } from "@/lib/hubspot";
import { connectHubspot } from "@/lib/hubspot-store";

// HubSpot sends the Owner back here with a code. Only the Owner who started it (same state cookie) can finish it.
export async function GET(req: NextRequest) {
  const me = await getAppUser();
  const s = hubspotSettings();
  // back to the Integrations page on this app's public address (the redirect URI), not the proxy's inner one
  const back = (outcome: string) => {
    const res = NextResponse.redirect(new URL(`/integrations?hubspot=${outcome}`, s?.redirectUri ?? req.url));
    res.cookies.delete({ name: "hubspot_state", path: "/integrations/hubspot" });
    return res;
  };
  if (!me || me.role !== "owner") return NextResponse.redirect(new URL("/", req.url));
  if (!s) return back("settings");
  const q = req.nextUrl.searchParams, code = q.get("code"), state = q.get("state");
  if (q.get("error")) return back("denied");
  if (!code || !state || state !== req.cookies.get("hubspot_state")?.value) return back("expired");
  try {
    await connectHubspot(s, code, me.email);
  } catch (e) {
    await reportError({ source: "route", message: errorText(e), detail: stackOf(e), path: "/integrations/hubspot/callback" });
    return back("failed");
  }
  return back("connected");
}
