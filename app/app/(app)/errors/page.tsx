import { PageHeader } from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import { ErrorsTable, type ErrorRow } from "./columns";

// The last 300 errors the app recorded (lib/app-errors.ts), newest first. Kept 30 days.
export default async function ErrorsPage() {
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_errors").select("error_id, at, source, message, detail, path, user_email")
    .order("at", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  const rows: ErrorRow[] = (data ?? []).map((e) => ({ id: String(e.error_id), at: e.at, source: e.source, message: e.message, detail: e.detail ?? "", path: e.path ?? "", user: e.user_email ?? "" }));
  return <ErrorsTable header={<PageHeader title="Errors" description="What failed in the app in the last 30 days, newest first. A run's own failures are on Runs." />} rows={rows} />;
}
