import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3471);
export const LITE_URL = `http://lite.localhost:${PORT}`;
/** What the e2e run signs Ari's decisions with. Not a real secret. */
export const ARI_OUTBOUND_SECRET = "whsec_e2e-outbound";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: {
      E2E_TEST_MODE: "1",
      APP_URL: `http://localhost:${PORT}`,
      // Fellows Lite's own host. Browsers resolve *.localhost to this machine.
      LITE_APP_URL: `http://lite.localhost:${PORT}`,
      HACKCLUB_AUTH_URL: `http://localhost:${PORT}/test-oauth/hackclub`,
      HACKATIME_URL: `http://localhost:${PORT}/test-oauth/hackatime`,
      YOUTUBE_OEMBED_URL: `http://localhost:${PORT}/test-oauth/youtube/oembed`,
      ADMIN_HACKCLUB_IDS: "ident!e2e-admin",
      // Override .env so e2e runs never touch the real Airtable base.
      AIRTABLE_API_URL: `http://localhost:${PORT}/test-oauth/airtable`,
      AIRTABLE_PAT: "pat-e2e",
      AIRTABLE_APP_NAME: "appE2E",
      AIRTABLE_TABLE_NAME: "tblE2E",
      // Override .env so e2e runs never query the real unified database. The mock answers on the
      // Airtable host: everyone has a record except ids starting "ident!new".
      UNIFIED_PAT_TOKEN: "pat-unified-e2e",
      UNIFIED_APP_NAME: "appUNIFIED",
      UNIFIED_TABLE_NAME: "tblUNIFIED",
      UNIFIED_EMAIL_FIELD: "Email",
      UNIFIED_PROGRAM_FIELD: "Program",
      R2_ACCOUNT_ID: "e2e",
      R2_ACCESS_KEY_ID: "e2e-access",
      R2_SECRET_ACCESS_KEY: "e2e-secret",
      R2_BUCKET: "test-bucket",
      R2_ENDPOINT: `http://localhost:${PORT}/test-oauth/r2`,
      R2_PUBLIC_URL: `http://localhost:${PORT}/test-oauth/r2/test-bucket`,
      // Override .env so e2e runs never post to the real Slack.
      SLACK_API_URL: `http://localhost:${PORT}/test-oauth/slack/api`,
      SLACK_USER_TOKEN: "xoxp-e2e",
      // The sender stays off in e2e (a local .env may turn it on); tests that need it run it directly.
      SLACK_WORKER: "off",
      HACKCLUB_AUTH_EXTRA_SCOPES: "",
      // Override .env so e2e runs never send a ship to the real Ari. Decisions are signed by e2e/helpers.ts.
      LITE_ARI_INGEST_URL: `http://localhost:${PORT}/test-oauth/ari/api/ingest/e2e`,
      LITE_ARI_SIGNING_SECRET: "whsec_e2e-signing",
      LITE_ARI_OUTBOUND_SECRET: ARI_OUTBOUND_SECRET,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://fellows:fellows@localhost:5443/fellows_test",
    },
  },
});
