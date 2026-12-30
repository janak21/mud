import { readFile } from "node:fs/promises";
import path from "node:path";
import { notFound } from "next/navigation";
import { Help } from "@/components/help";
import { PageHeader } from "@/components/page-header";
import { isDemo } from "@/lib/demo";
import { resolveEngineRoot } from "@/lib/env";

// The demo only: what the engine printed while it made the data in this app (demo/build.sh keeps it).
export default async function EnginePage() {
  if (!isDemo()) notFound();
  const text = await readFile(path.join(/* turbopackIgnore: true */ resolveEngineRoot(process.env, process.cwd()), "demo-run.txt"), "utf8");
  // "4. Validate", a line that explains it, then what the engine printed
  const stages = [...text.matchAll(/^(\d+)\. (.+)\n {3}(.+)\n\n([\s\S]*?)(?=\n\d+\. .+\n {3}|$(?![\s\S]))/gm)];
  return (
    <>
      <PageHeader title="Example run" help="Real output for the companies in this demo. The AI answers in it are stored examples." />
      <ol className="space-y-3 px-6 pb-12">
        {stages.map(([, n, title, why, out]) => (
          <li key={n} className="max-w-[60rem] rounded-xl bg-surface-3 p-5 shadow-2">
            <h2 className="flex items-center gap-1.5 font-semibold">{title.replace(/^Pass [AB]: ./, (m) => m.slice(-1).toUpperCase())}<Help text={why} /></h2>
            <pre className="mt-3 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-5">
              {out.trimEnd().split("\n").map((l, i) => <span key={i} className={/\bFAIL\b|the agent wrote|banned word/.test(l) ? "block text-destructive" : "block"}>{l || " "}</span>)}
            </pre>
          </li>
        ))}
      </ol>
    </>
  );
}
