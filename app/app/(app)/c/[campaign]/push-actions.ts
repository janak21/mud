"use server";
import { unstable_rethrow } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { draftQa } from "@/lib/draft-qa";
import { supabaseExportStore } from "@/lib/export-store";
import { loadQaContext } from "@/lib/qa-context";
import { destinationOf, outfloSenders, previewPush, push, type PushMode, type PushOutcome, type PushPreview, type Scope, type Sender } from "@/lib/push";
import { sequencerApi } from "@/lib/sequencer-keys";
import { errorText, reportError, stackOf } from "@/lib/app-errors";
import { DEMO_NOTE, isDemo } from "@/lib/demo";

const UUID = /^[0-9a-f-]{36}$/i;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && UUID.test(x)))].slice(0, 10000) : []);
const mode = (v: unknown): PushMode | null => (v === "instantly" || v === "outflo" || v === "instantly-csv" ? v : null);
const scope = (v: unknown): Scope => ({ contactIds: ids((v as Scope | null)?.contactIds), companyIds: ids((v as Scope | null)?.companyIds) });

async function reported<T>(f: () => Promise<T>): Promise<T | { error: string }> {
  try { return await f(); } catch (e) {
    unstable_rethrow(e);
    await reportError({ source: "action", message: errorText(e), detail: stackOf(e), path: "push actions" });
    return { error: `The server failed: ${errorText(e)}` };
  }
}

async function qaFor(campaign: string) {
  const ctx = await loadQaContext(campaign);
  return (d: Parameters<typeof draftQa>[0]) => draftQa(d, ctx);
}

export type PushSetup = PushPreview & { keyReady: boolean; senders?: Sender[] };

// What the confirm dialog needs: who goes and who is left out, and for OutFlo the LinkedIn accounts that can send.
export async function previewPushAction(input: { campaign: string; mode: PushMode; scope: Scope }): Promise<PushSetup | { error: string }> {
  return reported(async () => {
    await requireMember();
    const m = mode(input?.mode), campaign = str(input?.campaign);
    if (!m) return { error: "Unknown sequencer." };
    const http = m === "instantly-csv" ? null : await sequencerApi(destinationOf(m));
    const [preview, senders] = await Promise.all([
      previewPush(supabaseExportStore(), await qaFor(campaign), { campaign, mode: m, scope: scope(input?.scope), now: new Date() }),
      m === "outflo" && http ? outfloSenders(http) : Promise.resolve(undefined),
    ]);
    return { ...preview, keyReady: m === "instantly-csv" || !!http, senders };
  });
}

// Owners and Editors alike: the confirm dialog is the gate, and the campaign always lands as a draft.
export async function pushAction(input: { campaign: string; mode: PushMode; scope: Scope; expect: string[]; name: string; senderId?: string }): Promise<PushOutcome> {
  if (isDemo()) return { error: DEMO_NOTE };
  return reported(async () => {
    const me = await requireMember();
    const m = mode(input?.mode), campaign = str(input?.campaign);
    if (!m) return { error: "Unknown sequencer." };
    const http = m === "instantly-csv" ? null : await sequencerApi(destinationOf(m));
    return push(supabaseExportStore(), await qaFor(campaign), http, me, {
      campaign, mode: m, scope: scope(input?.scope), expect: ids(input?.expect), name: str(input?.name), senderId: UUID.test(str(input?.senderId)) ? str(input?.senderId) : undefined, now: new Date(),
    });
  });
}
