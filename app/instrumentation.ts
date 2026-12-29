import type { Instrumentation } from "next";

// Runs once when the server starts. The work is Node only, so it lives in instrumentation-node.ts and is imported
// only under Node: Next.js also compiles this file for the Edge runtime, which has no process.exit.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await (await import("./instrumentation-node")).startNode();
}

// Every error a page, route handler or server action throws reaches the Errors page (lib/app-errors.ts).
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportError, errorText, stackOf } = await import("@/lib/app-errors");
  const digest = typeof err === "object" && err !== null && "digest" in err ? `digest ${String(err.digest)}` : null;
  const source = context.routeType === "action" ? "action" : context.routeType === "route" ? "route" : "server";
  await reportError({ source, message: errorText(err), detail: [digest, stackOf(err)].filter(Boolean).join("\n") || null, path: `${request.method} ${request.path}` });
};
