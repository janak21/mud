import { expect, test } from "vitest";
import { parseClientConfig } from "./client-config";

const files = new Map([
  ["voice_rules", "banned_words: [nice]\n"],
  ["pain_library", "product: Acme # the name\nscoring: {strong: 2}\nfork_options: {small_team: [1, 2]}\n"],
  ["client_rules", "# Acme: client rules\n"],
]);

test("reads one client's files into what the app uses", () => {
  const c = parseClientConfig(files);
  expect(c.product).toBe("Acme");
  expect(c.voice.banned_words).toEqual(["nice"]);
  expect(c.forkOptions).toEqual({ small_team: [1, 2] });
  expect(c.clientRules).toContain("Acme");
});

test("a client with no product line or fork options still reads", () => {
  const c = parseClientConfig(new Map([...files, ["pain_library", "scoring: {strong: 2}\n"]]));
  expect(c.product).toBe("the product");
  expect(c.forkOptions).toEqual({});
});

test("a file the seed never wrote says how to fix it", () => {
  expect(() => parseClientConfig(new Map([...files].slice(0, 2)))).toThrow(/client_rules is missing.*seed_from_config/);
});
