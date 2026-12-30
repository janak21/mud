"use server";
import { unstable_rethrow } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { defaultModel } from "@/lib/llm";
import { buildMessages } from "@/lib/run-prompt";
import { loadItem, stepSettings } from "@/lib/run-store";

const UUID = /^[0-9a-f-]{36}$/i;
export type PromptResult = { error: string } | { model: string | null; messages: { role: string; content: string }[] };

// What a run sends for this company and step right now, with the current settings. Nothing is sent to the model here.
export async function showPromptAction(input: { campaign: string; companyId: string; step: number }): Promise<PromptResult> {
  try {
    await requireMember();
    const campaign = typeof input?.campaign === "string" ? input.campaign : "", companyId = typeof input?.companyId === "string" ? input.companyId : "";
    const step = Number(input?.step);
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(campaign) || !UUID.test(companyId) || ![1, 2, 3].includes(step)) return { error: "Could not read that request." };
    const settings = await stepSettings(campaign, step);
    if (!settings) return { error: "This is not an email step." };
    const item = await loadItem(campaign, step, companyId);
    if ("error" in item) return { error: item.error };
    return { model: settings.model ?? defaultModel(), messages: buildMessages(item.input).map((m) => ({ role: m.role, content: m.content })) };
  } catch (e) {
    unstable_rethrow(e);
    console.error(e);
    return { error: `Couldn't load the prompt: ${e instanceof Error ? e.message : String(e)}` };
  }
}
