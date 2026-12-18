// Next.js calls register() once per server process at startup.
// It starts the Slack outreach sender when SLACK_WORKER=on (see docs/slack.md), and the loop that
// sends Lite ships Ari doesn't have yet whenever Ari is configured (see docs/ari.md).

const INTERVAL_MS = 60_000;
const globalForWorker = globalThis as unknown as { __outreachTimer?: ReturnType<typeof setInterval>; __ariTimer?: ReturnType<typeof setInterval> };

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/lib/env");
  await startAriSender();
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

/** A submit sends its ship to Ari right away; this catches the ones that didn't get through. */
async function startAriSender() {
  if (globalForWorker.__ariTimer) return;
  const { ariSending } = await import("@/lib/lite/ari");
  if (!ariSending()) return;
  const { deliverDue } = await import("@/lib/lite/ari-review");
  const run = () =>
    deliverDue().catch((e: unknown) => {
      // Error name only: never a ship's contents, Ari's address or the secret.
      console.error("ari delivery tick failed:", e instanceof Error ? e.name : "unknown");
    });
  globalForWorker.__ariTimer = setInterval(run, INTERVAL_MS);
  globalForWorker.__ariTimer.unref?.();
  console.log("ari sender on: every 60s");
  void run();
}
