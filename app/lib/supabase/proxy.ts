import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEMO_COOKIE, isDemo } from "@/lib/demo";
import { requireEnv } from "@/lib/env";

const OPEN = ["/login", "/health"]; // /health: Railway and the uptime monitor call it signed out

// Refreshes the session cookie on every request and sends signed-out people to /login.
export async function updateSession(request: NextRequest) {
  if (isDemo()) {
    const open = [...OPEN, "/demo"].some((p) => request.nextUrl.pathname.startsWith(p)) || request.cookies.has(DEMO_COOKIE);
    return open ? NextResponse.next({ request }) : NextResponse.redirect(new URL("/login", request.nextUrl));
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v as string));
      },
    },
  });
  const { data } = await supabase.auth.getClaims(); // nothing may run between createServerClient and this call
  if (!data?.claims && !OPEN.some((p) => request.nextUrl.pathname.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}
