import { parse } from "yaml";
import type { Scoring } from "@/lib/pains";
import type { VoiceRules } from "@/lib/qa";

export type ClientConfig = {
  voice: VoiceRules; voiceText: string; painText: string; clientRules: string;
  scoring: Scoring; product: string; forkOptions: Record<string, number[]>;
};

// The client's three files as the seed stored them (client_files), turned into what the app uses.
export function parseClientConfig(files: Map<string, string>): ClientConfig {
  const read = (name: string) => {
    const body = files.get(name);
    if (!body) throw new Error(`${name} is missing from client_files. Run scripts/seed_from_config.py for this client and apply its seed.sql.`);
    return body;
  };
  const voiceText = read("voice_rules"), painText = read("pain_library");
  const pain = parse(painText) as { scoring: Scoring; product?: string; fork_options?: Record<string, number[]> };
  return {
    voice: parse(voiceText) as VoiceRules, voiceText, painText, clientRules: read("client_rules"),
    scoring: pain.scoring, product: pain.product?.trim() || "the product", forkOptions: pain.fork_options ?? {},
  };
}
