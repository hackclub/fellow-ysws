// Next.js calls register() once per server process at startup.
// It starts the Slack outreach sender when SLACK_WORKER=on (see docs/slack.md).

const INTERVAL_MS = 60_000;
const globalForWorker = globalThis as unknown as { __outreachTimer?: ReturnType<typeof setInterval> };

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/lib/env");
  if (env().SLACK_WORKER !== "on") return;
  // Hot reload can call register() again; keep a single interval per process.
  if (globalForWorker.__outreachTimer) return;
  const { tick } = await import("@/lib/outreach/worker");
  const run = () =>
    tick().catch((e: unknown) => {
      // Error name only: never message text, recipients or the token.
      console.error("outreach tick failed:", e instanceof Error ? e.name : "unknown");
    });
  globalForWorker.__outreachTimer = setInterval(run, INTERVAL_MS);
  globalForWorker.__outreachTimer.unref?.();
  console.log("outreach sender on: every 60s");
  void run();
}
