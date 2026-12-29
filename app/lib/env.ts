import path from "node:path";

// Server settings, read when the server runs (never inlined at build time): one Docker image serves any client, and no
// key is ever baked into an image. Nothing in the browser talks to Supabase, so no setting is public.
export function requireEnv(name: string, env: Record<string, string | undefined> = process.env): string {
  const v = env[name]?.trim();
  if (!v) throw new Error(`${name} is not set. Run scripts/setup_client.py, or set it in app/.env.local (local) or in the container's environment.`);
  return v;
}

// The engine root, where prompts/ lives: ENGINE_ROOT (absolute, or relative to the working directory), else the parent of app/.
export function resolveEngineRoot(env: Record<string, string | undefined>, cwd: string): string {
  return path.resolve(/* turbopackIgnore: true */ cwd, env.ENGINE_ROOT?.trim() || "..");
}


// The database must be this client's: its stamp is "product: <name>" (scripts/seed_from_config.py). No stamp = new database.
export function stampProblem(stamp: string | null, product: string): string | null {
  if (!stamp || stamp === `product: ${product}`) return null;
  return `This app's Supabase settings point at the database of "${stamp.replace(/^product: /, "")}", not "${product}". Fix SUPABASE_* in clients/<client>/.env.app (or app/.env.local).`;
}
