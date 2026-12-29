import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { reportError } from "@/lib/app-errors";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : null);

// A browser error (components/error-reporter.tsx, app/error.tsx) on its way to the Errors page. Members only.
export async function POST(req: Request) {
  const me = await getAppUser();
  if (!me) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const message = text(body?.message, 2000);
  if (!message) return NextResponse.json({ error: "No message." }, { status: 400 });
  await reportError({ source: "browser", message, detail: text(body?.detail, 4000), path: text(body?.path, 500), user: me.email });
  return NextResponse.json({ ok: true });
}
