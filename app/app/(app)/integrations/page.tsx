import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Help } from "@/components/help";
import { PageHeader } from "@/components/page-header";
import { HubspotIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAppUser } from "@/lib/auth";
import { hubspotSettings } from "@/lib/hubspot";
import { hubspotConnection } from "@/lib/hubspot-store";
import { shortDate } from "@/lib/utils";
import { canSaveKeys, keyStatus, type KeyStatus } from "@/lib/sequencer-keys";
import { disconnectHubspotAction } from "./actions";
import { KeyForm, RemoveKeyButton } from "./key-form";

const OUTCOME: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: "HubSpot connected." },
  disconnected: { text: "HubSpot disconnected. To revoke access, remove Mud from Connected apps in HubSpot." },
  denied: { text: "HubSpot wasn't connected. Access was declined.", bad: true },
  expired: { text: "The HubSpot sign-in expired. Connect again.", bad: true },
  failed: { text: "HubSpot wasn't connected. See Errors.", bad: true },
  settings: { text: "HubSpot isn't set up on this server.", bad: true },
};

// Owners connect the services Mud sends data to. Everyone can push once a service is connected.
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ hubspot?: string }> }) {
  const me = await getAppUser();
  if (!me || me.role !== "owner") redirect("/");
  const [conn, q, keys] = await Promise.all([hubspotConnection(), searchParams, keyStatus()]);
  const ready = !!hubspotSettings(), outcome = q.hubspot ? OUTCOME[q.hubspot] : undefined;
  return (
    <>
      <PageHeader title="Integrations" />
      <div className="space-y-4 px-6 pb-12">
        {outcome ? <p role="status" className={outcome.bad ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{outcome.text}</p> : null}
        <section className="max-w-2xl space-y-3 rounded-xl bg-surface-3 p-5 shadow-2">
          <div className="flex items-center gap-3">
            <HubspotIcon className="size-6 shrink-0" />
            <h2 className="flex items-center gap-1.5 text-base font-semibold">HubSpot<Help text="Pushes companies and people. Fills blanks and never overwrites what your team typed." /></h2>
            {conn ? <Badge variant="green">Connected</Badge> : <Badge variant="grey">Not connected</Badge>}
          </div>
          {conn ? (
            <p className="text-sm" title={`Connected by ${conn.connectedBy} on ${shortDate(conn.connectedAt)}`}>{conn.accountName ?? `Account ${conn.accountId}`}</p>
          ) : null}
          {!ready ? (
            <p role="alert" className="rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
              HubSpot isn&apos;t set up on this server.
            </p>
          ) : (
            <div className="flex gap-2">
              <Button asChild size="sm" variant={conn ? "outline" : "default"}>
                <Link href="/integrations/hubspot/connect" prefetch={false}>{conn ? "Reconnect HubSpot" : "Connect HubSpot"}</Link>
              </Button>
              {conn ? (
                <form action={disconnectHubspotAction}>
                  <Button size="sm" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive">Disconnect</Button>
                </form>
              ) : null}
            </div>
          )}
        </section>
        <SequencerSection dest="instantly" label="Instantly" status={keys.instantly} canSave={canSaveKeys()}
          what="The key needs permission to create campaigns and leads." />
        <SequencerSection dest="outflo" label="OutFlo" status={keys.outflo} canSave={canSaveKeys()}
          what="The key needs campaigns.write, leads.write and accounts.read." />
      </div>
    </>
  );
}

// One sequencer's key: where it comes from (saved here, the app's settings, or nowhere) and the form to save or replace it.
function SequencerSection({ dest, label, status, canSave, what }: { dest: "instantly" | "outflo"; label: string; status: KeyStatus; canSave: boolean; what: string }) {
  const k = status.saved;
  return (
    <section className="max-w-2xl space-y-3 rounded-xl bg-surface-3 p-5 shadow-2">
      <div className="flex items-center gap-3">
        <Image src={`/brands/${dest}.png`} alt="" width={24} height={24} className="size-6 shrink-0 rounded-full" />
        <h2 className="flex items-center gap-1.5 text-base font-semibold">{label}<Help text={what} /></h2>
        {k ? <Badge variant="green">Key saved</Badge> : status.fromSettings ? <Badge variant="green">Key saved</Badge> : <Badge variant="grey">No key</Badge>}
      </div>
      {k ? (
        <p className="flex gap-3 text-sm" title={`Saved by ${k.savedBy} on ${shortDate(k.savedAt)}`}>
          {k.accountName ?? label} <span className="text-muted-foreground">Key ending {k.hint}</span>
        </p>
      ) : null}
      {canSave ? (
        <div className="space-y-2">
          <KeyForm dest={dest} label={label} saved={!!k} />
          {k ? <RemoveKeyButton dest={dest} /> : null}
        </div>
      ) : (
        <p role="alert" className="rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
          Keys can&apos;t be saved on this server yet.
        </p>
      )}
    </section>
  );
}
