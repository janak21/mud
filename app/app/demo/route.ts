import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEMO_COOKIE, isDemo } from "@/lib/demo";

// "Open the demo" on the sign-in page. Anywhere else than in the demo this address leads to the sign-in page.
export async function GET() {
  if (!isDemo()) redirect("/login");
  (await cookies()).set(DEMO_COOKIE, "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 7 * 86_400 });
  redirect("/");
}
