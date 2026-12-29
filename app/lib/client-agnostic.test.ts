import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { parse } from "yaml";

// This repo holds the system and no client: everything it tracks can serve any client. A client's folder is its own private
// repo, cloned into clients/ and ignored here, so on a machine with a client this reads that client's names and looks for them.
const root = fileURLToPath(new URL("../..", import.meta.url));
const clientsDir = path.join(root, "clients");

function clientNames(client: string) {
  const dir = path.join(clientsDir, client);
  const config = (name: string) => parse(readFileSync(path.join(dir, "config", name), "utf8"));
  const proofs = config("proof_bank.yaml") as { never_reference_as_customers?: string[] };
  const history = config("campaign_history.yaml") as { campaigns?: { sender?: string | null }[] };
  const owner = readFileSync(path.join(dir, "CLAUDE.md"), "utf8").match(/Owner: ([^.\n]+)\./)?.[1];
  return [
    client, (config("pain_library.yaml") as { product: string }).product, ...(owner ? [owner] : []),
    ...(config("exclusions.yaml") as { exclusions: { company: string }[] }).exclusions.map((e) => e.company),
    ...(proofs.never_reference_as_customers ?? []), ...(history.campaigns ?? []).flatMap((c) => (c.sender ? [c.sender] : [])),
  ];
}

const tracked = () => execSync("git ls-files", { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);

test("no client's files are tracked here", () => {
  expect(tracked().filter((f) => f.startsWith("clients/") && f !== "clients/README.md")).toEqual([]);
});

test("no client's name is in anything this repo tracks", () => {
  const product = (dir: string) => {
    const f = path.join(root, dir, "config", "pain_library.yaml");
    return existsSync(f) ? (parse(readFileSync(f, "utf8")) as { product: string }).product : null;
  };
  // clients/rotabell copied from examples/ to try Mud is public already: same folder name and same product
  const isExample = (d: string) => product(`examples/clients/${d}`) !== null && product(`examples/clients/${d}`) === product(`clients/${d}`);
  const clients = existsSync(clientsDir) ? readdirSync(clientsDir).filter((d) => statSync(path.join(clientsDir, d)).isDirectory() && !isExample(d)) : [];
  const names = [...new Set(clients.flatMap(clientNames))];
  const matches = (text: string, n: string) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text);
  const found = tracked().filter((f) => existsSync(path.join(root, f))).flatMap((file) => {
    const body = readFileSync(path.join(root, file), "utf8");
    const text = body.includes("\0") ? file : `${file}\n${body}`; // a binary file's bytes match by chance
    return names.filter((n) => matches(text, n)).map((n) => `${file}: ${n}`);
  });
  expect(found).toEqual([]);
});
