import "server-only";
import { Agent, fetch as undiciFetch } from "undici";

// Every server-side Supabase call shares one HTTP/2 connection that stays open between clicks, and a page's queries go over
// it side by side (up to 100 at once). Without it, each page opened several new connections at once; on networks that let
// new connections through only one per second (measured on the operator's Mac: 7 at once took 3 to 6 s), every click after
// a pause waited seconds. Measured: a panel's 8 queries after a 12 s pause, 3.3 to 4.3 s before, 60 to 120 ms now.
// A self-hosted Supabase on plain http:// (no HTTP/2) gets kept-alive ordinary connections instead.
// shortcut: an https endpoint without HTTP/2 would get HTTP/1.1 pipelining on the one connection; give it the http:// options.
const h2 = (process.env.SUPABASE_URL ?? "").startsWith("https://");
const g = globalThis as { supabaseAgent?: Agent };
const agent = (g.supabaseAgent ??= new Agent(h2
  ? { allowH2: true, connections: 1, pipelining: 100, keepAliveTimeout: 60_000, keepAliveMaxTimeout: 600_000 }
  : { keepAliveTimeout: 60_000, keepAliveMaxTimeout: 600_000 }));

export const supabaseFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  undiciFetch(input as never, { ...(init as object), dispatcher: agent })) as unknown as typeof fetch;
