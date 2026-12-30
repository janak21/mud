// Runs the demo: Postgres, PostgREST and the app, in one container. One stops, all stop, and the host starts the container again.
//   node start.mjs           serve
//   node start.mjs --build   only the database and its API, with write rights, for demo/build.sh
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { chmodSync, cpSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";

const building = process.argv.includes("--build");
const DATA = building ? "/tmp/pgdata" : "/tmp/db", API = 54331, REST = 54332;
const GUEST = "00000000-0000-4000-8000-000000000001"; // readonly.sql, app/lib/demo.ts

// Some hosts run every container as root, and Postgres refuses that. Some make the image read only, so the database runs from a copy.
if (process.getuid() === 0) { process.setgroups([]); process.setgid("postgres"); process.setuid("postgres"); }
if (!building) {
  rmSync(DATA, { recursive: true, force: true });
  cpSync("/pgdata", DATA, { recursive: true, preserveTimestamps: true });
  chmodSync(DATA, 0o700); // Postgres starts on a private folder only, and Vercel's copy of the image opens it up
}

// Keys for this start only. Each names a database role, and the database decides what that role may do.
const secret = randomBytes(32).toString("hex");
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const key = (claims) => {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};

const running = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  // SIGINT is Postgres's clean and quick way out: it does not wait for clients to leave
  for (const p of running) if (p.exitCode === null) { p.once("exit", () => { if (running.every((x) => x.exitCode !== null || x.signalCode)) process.exit(code); }); p.kill("SIGINT"); }
  setTimeout(() => process.exit(code || 1), 8000);
}
function start(name, cmd, args, env = {}) {
  const p = spawn(cmd, args, { stdio: ["ignore", "inherit", "inherit"], env: { PATH: process.env.PATH, HOME: "/tmp", ...env } });
  p.on("exit", (code) => { if (!stopping) { console.error(`${name} stopped (${code})`); stop(1); } });
  running.push(p);
}
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => stop(0));

const psql = (...args) => spawnSync("psql", ["-h", "/tmp", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-q", ...args], { encoding: "utf8" });
async function until(what, test) {
  for (let i = 0; i < 150; i++) { if (await test()) return; await new Promise((r) => setTimeout(r, 100)); }
  console.error(`${what} did not start`);
  stop(1);
  throw new Error(what);
}

start("postgres", "postgres", ["-D", DATA]);
await until("postgres", () => psql("-c", "select 1").status === 0);
if (building) {
  const r = psql("-f", "/demo/roles.sql");
  if (r.status) { console.error(r.stderr); process.exit(1); }
}
const freshen = () => { const r = psql("-f", "/demo/dates.sql"); if (r.status) console.error(`dates not moved: ${r.stderr}`); };
if (!building) { freshen(); setInterval(freshen, 24 * 3600_000).unref(); }

start("postgrest", "postgrest", [], {
  PGRST_DB_URI: `postgresql://${building ? "postgres" : "demo_api"}@/postgres?host=/tmp`, PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "anon",
  PGRST_JWT_SECRET: secret, PGRST_SERVER_HOST: "127.0.0.1", PGRST_SERVER_PORT: String(REST), PGRST_DB_POOL: "6", PGRST_LOG_LEVEL: "error",
});
// Supabase serves PostgREST under /rest/v1
http.createServer((req, res) => {
  if (!req.url.startsWith("/rest/v1/")) { res.writeHead(200).end("{}"); return; } // the app's warm-up call to /auth/v1/health
  const up = http.request({ host: "127.0.0.1", port: REST, method: req.method, path: req.url.slice(8), headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on("error", (e) => { if (!res.headersSent) res.writeHead(502); res.end(JSON.stringify({ message: e.message })); });
  req.pipe(up);
}).listen(API, "127.0.0.1");
await until("postgrest", () => fetch(`http://127.0.0.1:${REST}/`).then((r) => r.status < 500, () => false));

const url = `http://127.0.0.1:${API}`;
if (building) {
  writeFileSync("/tmp/demo-ready.part", `SUPABASE_URL=${url}\nSUPABASE_SERVICE_ROLE_KEY=${key({ role: "service_role" })}\n`);
  spawnSync("mv", ["/tmp/demo-ready.part", "/tmp/demo-ready"]);
} else {
  const { NODE_ENV, NEXT_TELEMETRY_DISABLED, PORT, ENGINE_ROOT, MUD_DEMO } = process.env; // nothing else the host sets reaches the app
  start("app", "node", ["/app/server.js"], {
    NODE_ENV, NEXT_TELEMETRY_DISABLED, PORT, HOSTNAME: "0.0.0.0", ENGINE_ROOT, MUD_DEMO, SUPABASE_URL: url,
    SUPABASE_PUBLISHABLE_KEY: key({ role: "authenticated", sub: GUEST }), SUPABASE_SECRET_KEY: key({ role: "demo_server" }),
  });
}
