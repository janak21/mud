import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { HubspotIcon } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAppUser } from "@/lib/auth";
import { hubspotSettings, SETTING_NAMES } from "@/lib/hubspot";
import { hubspotConnection } from "@/lib/hubspot-store";
import { shortDate } from "@/lib/utils";
import { canSaveKeys, keyStatus, type KeyStatus } from "@/lib/sequencer-keys";
import { disconnectHubspotAction } from "./actions";
import { KeyForm, RemoveKeyButton } from "./key-form";

const OUTCOME: Record<string, { text: string; bad?: boolean }> = {
  connected: { text: "HubSpot is connected. Mud added a Mud group of fields to companies and contacts there." },
  disconnected: { text: "HubSpot is disconnected. To revoke Mud's access in HubSpot too, remove the app under Settings → Connected apps there." },
  denied: { text: "HubSpot was not connected: access was not allowed on HubSpot's screen.", bad: true },
  expired: { text: "That sign-in to HubSpot ran out or was started elsewhere. Connect again.", bad: true },
  failed: { text: "HubSpot said yes, but Mud could not finish connecting. The reason is on the Errors page.", bad: true },
  settings: { text: "HubSpot is not set up in this app's settings yet.", bad: true },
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
            <h2 className="text-base font-semibold">HubSpot</h2>
            {conn ? <Badge variant="green">Connected</Badge> : <Badge variant="grey">Not connected</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">Push companies and people. Mud fills blanks and never overwrites what your team typed.</p>
          {conn ? (
            <p className="text-sm">
              {conn.accountName ?? `Account ${conn.accountId}`} <span className="text-muted-foreground">· connected by {conn.connectedBy} on {shortDate(conn.connectedAt)}</span>
            </p>
          ) : null}
          {!ready ? (
            <p role="alert" className="rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
              Add {SETTING_NAMES.join(", ")} to .env.app (on Railway, the service&apos;s variables), then restart the app.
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
          what="Creates a draft campaign. Use an API key that can create campaigns and leads." />
        <SequencerSection dest="outflo" label="OutFlo" status={keys.outflo} canSave={canSaveKeys()}
          what="Creates a draft campaign. Use an API key with campaigns.write, leads.write and accounts.read." />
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
        <h2 className="text-base font-semibold">{label}</h2>
        {k ? <Badge variant="green">Key saved</Badge> : status.fromSettings ? <Badge variant="blue">Key in app settings</Badge> : <Badge variant="grey">No key</Badge>}
      </div>
      <p className="text-sm text-muted-foreground" title={`Mud checks the key with ${label} before saving it, stores it encrypted, and never shows it again.`}>{what}</p>
      {k ? (
        <p className="text-sm">
          {k.accountName ?? label} <span className="text-muted-foreground">· key ending {k.hint} · saved by {k.savedBy} on {shortDate(k.savedAt)}</span>
        </p>
      ) : status.fromSettings ? <p className="text-sm text-muted-foreground">Pushes use the key in the app&apos;s settings. A key saved here takes its place.</p> : null}
      {canSave ? (
        <div className="space-y-2">
          <KeyForm dest={dest} label={label} saved={!!k} />
          {k ? <RemoveKeyButton dest={dest} /> : null}
        </div>
      ) : (
        <p role="alert" className="rounded-lg bg-(--tag-amber) px-3 py-2 text-xs text-(--tag-amber-ink)">
          This app cannot store keys yet: HUBSPOT_TOKEN_KEY, which encrypts them, is not set in its settings.
        </p>
      )}
    </section>
  );
}
