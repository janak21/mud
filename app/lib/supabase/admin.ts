import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { supabaseFetch } from "@/lib/supabase/fetch";
import { requireEnv } from "@/lib/env";

// The secret key: bypasses row-level security. Server only; every caller checks the person's role first.
export function adminClient() {
  return createClient<Database>(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SECRET_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: supabaseFetch },
  });
}
