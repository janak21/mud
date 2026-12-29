import { readFile } from "node:fs/promises";
import path from "node:path";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { isDemo, REPO_URL } from "@/lib/demo";
import { resolveEngineRoot } from "@/lib/env";

// The demo only: what the engine printed while it made the data in this app (demo/build.sh keeps it).
export default async function EnginePage() {
  if (!isDemo()) notFound();
  const text = await readFile(path.join(/* turbopackIgnore: true */ resolveEngineRoot(process.env, process.cwd()), "demo-run.txt"), "utf8");
  // "4. Validate", a line that explains it, then what the engine printed
  const stages = [...text.matchAll(/^(\d+)\. (.+)\n {3}(.+)\n\n([\s\S]*?)(?=\n\d+\. .+\n {3}|$(?![\s\S]))/gm)];
  return (
    <>
      <PageHeader title="The engine at work" description={<>
        The engine is a Python program that Claude Code runs. This is its real output for the seven companies in this demo; the agents&apos; answers it
        checks are stored examples. Run it yourself, with no keys: <code className="font-mono text-xs">python3 scripts/demo.py</code> in <a href={REPO_URL} className="underline underline-offset-2">the repository</a>.
      </>} />
      <ol className="space-y-3 px-6 pb-12">
        {stages.map(([, n, title, why, out]) => (
          <li key={n} className="max-w-[60rem] rounded-xl bg-surface-3 p-5 shadow-2">
            <h2 className="font-semibold"><span className="num mr-2 text-faint">{n}</span>{title}</h2>
            <p className="mt-0.5 text-muted-foreground">{why}</p>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-5">
              {out.trimEnd().split("\n").map((l, i) => <span key={i} className={/\bFAIL\b|the agent wrote|banned word/.test(l) ? "block text-destructive" : "block"}>{l || " "}</span>)}
            </pre>
          </li>
        ))}
      </ol>
    </>
  );
}
