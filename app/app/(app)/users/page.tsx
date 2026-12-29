import { redirect } from "next/navigation";
import { PageHeader, Stat } from "@/components/page-header";
import { StatusBadge } from "@/components/status";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAppUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AddPerson, PersonMenu } from "./user-forms";

export default async function UsersPage() {
  // the check and the read at once (one round trip): the read runs as the person (row-level security) and shows only to an Owner
  const supabase = await createClient();
  const [me, { data: people }] = await Promise.all([getAppUser(),
    supabase.from("app_users").select("email, name, role, must_change_password, disabled_at, created_at").order("created_at")]);
  if (!me || me.role !== "owner") redirect("/");
  const list = people ?? [];
  return (
    <>
      <PageHeader title="Team">
        <Stat label="Owners" value={list.filter((p) => p.role === "owner" && !p.disabled_at).length} />
        <Stat label="Editors" value={list.filter((p) => p.role !== "owner" && !p.disabled_at).length} />
        <Stat label="Turned off" value={list.filter((p) => p.disabled_at).length} tone="muted" />
        <AddPerson />
      </PageHeader>
      <div className="px-6 pb-12">
        <div className="overflow-hidden rounded-xl bg-surface-3 shadow-2">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Person</TableHead><TableHead className="max-sm:hidden">Email</TableHead><TableHead>Role</TableHead><TableHead>State</TableHead>
                <TableHead><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((p) => (
                <TableRow key={p.email}>
                  <TableCell>
                    <span className="flex items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-active text-xs font-semibold uppercase max-sm:hidden">{(p.name ?? p.email)[0]}</span>
                      {p.name ? <span className="font-[550]">{p.name}</span> : <span className="text-faint">No name yet</span>}
                      {p.email === me.email ? <span className="text-xs text-muted-foreground max-sm:hidden">You</span> : null}
                    </span>
                  </TableCell>
                  <TableCell className="text-muted-foreground max-sm:hidden">{p.email}</TableCell>
                  <TableCell><Badge variant={p.role === "owner" ? "violet" : "teal"}>{p.role === "owner" ? "Owner" : "Editor"}</Badge></TableCell>
                  <TableCell>
                    <StatusBadge hue={p.disabled_at ? "grey" : p.must_change_password ? "amber" : "green"}
                               label={p.disabled_at ? "Turned off" : p.must_change_password ? "Must set a password" : "Active"} />
                  </TableCell>
                  <TableCell className="w-10 text-right">
                    <PersonMenu person={{ email: p.email, name: p.name, owner: p.role === "owner", off: !!p.disabled_at }} self={p.email === me.email} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </>
  );
}
