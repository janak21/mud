import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getAppUser } from "@/lib/auth";
import { authorizeUrl, hubspotSettings } from "@/lib/hubspot";

// Connect HubSpot (Owners): off to HubSpot's consent screen, with a one-time state the callback checks.
export async function GET(req: NextRequest) {
  const me = await getAppUser();
  if (!me || me.role !== "owner") return NextResponse.redirect(new URL("/", req.url));
  const s = hubspotSettings();
  if (!s) return NextResponse.redirect(new URL("/integrations?hubspot=settings", req.url));
  const state = randomBytes(16).toString("hex");
  const res = NextResponse.redirect(authorizeUrl(s, state));
  res.cookies.set("hubspot_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/integrations/hubspot" });
  return res;
}
