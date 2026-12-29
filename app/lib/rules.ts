import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseClientConfig, type ClientConfig } from "@/lib/client-config";
import { resolveEngineRoot } from "@/lib/env";
import { adminClient } from "@/lib/supabase/admin";

// A client's rules live in its own private repo, never in this one or its image: the seed copies them to client_files, so
// one image serves any client and an edit shows with no deploy. Read at most once a minute, so a page rarely adds a round trip.
const FRESH_MS = 60_000;
let held: { at: number; config: Promise<ClientConfig> } | null = null;

async function readConfig() {
  const { data, error } = await adminClient().from("client_files").select("name, body");
  if (error) throw new Error(error.message);
  return parseClientConfig(new Map((data ?? []).map((f) => [f.name, f.body])));
}

export function loadClientConfig(): Promise<ClientConfig> {
  if (!held || Date.now() - held.at > FRESH_MS) {
    const mine = { at: Date.now(), config: readConfig() };
    held = mine;
    mine.config.catch(() => { if (held === mine) held = null; }); // a failed read is never kept
  }
  return held.config;
}

// The drafting rules Claude Code and the app both follow: the same for every client, so they ship with the app.
export const loadDraftingRules = () =>
  readFileSync(path.join(/* turbopackIgnore: true */ resolveEngineRoot(process.env, process.cwd()), "prompts", "drafting.md"), "utf8");
