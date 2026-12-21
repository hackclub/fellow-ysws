import { z } from "zod";

const base64Key = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded");

const blankAsUnset = <T extends z.ZodType>(inner: T) => z.preprocess((value) => (value === "" ? undefined : value), inner);

const schema = z
  .object({
    DATABASE_URL: z.string().url(),
    APP_URL: z.string().url(),
    /** Fellows Lite's own address (e.g. https://lite.fellows.hackclub.com). Unset: Lite is off. */
    LITE_APP_URL: z.preprocess((value) => (value === "" ? undefined : value), z.string().url().optional()),
    /** Comma-separated hosts a Lapse link may be on. */
    LITE_LAPSE_HOSTS: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z
        .string()
        .regex(/^[a-z0-9.-]+(\s*,\s*[a-z0-9.-]+)*$/i, "must be a comma-separated list of hosts")
        .default("lapse.hackclub.com"),
    ),
    /** Ari's ingest endpoint for the Lite program (docs/ari.md). Unset: ships are not sent anywhere. */
    LITE_ARI_INGEST_URL: blankAsUnset(z.string().url().optional()),
    /** Signs what Lite sends to Ari. */
    LITE_ARI_SIGNING_SECRET: blankAsUnset(z.string().min(16).optional()),
    /** Verifies what Ari sends to Lite. Unset: the decision webhook is not found. */
    LITE_ARI_OUTBOUND_SECRET: blankAsUnset(z.string().min(16).optional()),
    HACKCLUB_AUTH_URL: z.string().url().default("https://auth.hackclub.com"),
    HACKATIME_URL: z.string().url().default("https://hackatime.hackclub.com"),
    YOUTUBE_OEMBED_URL: z.string().url().default("https://www.youtube.com/oembed"),
    TELESCREEN_URL: z.string().url().default("https://telescreen.hackclub.com"),
    HACKCLUB_AUTH_EXTRA_SCOPES: z.string().default(""),
    AIRTABLE_API_URL: z.string().url().default("https://api.airtable.com"),
    AIRTABLE_PAT: z.string().optional(),
    /** The base id (app…). */
    AIRTABLE_APP_NAME: z.string().optional(),
    /** The table id (tbl…) or name. */
    AIRTABLE_TABLE_NAME: z.string().optional(),
    /** Read-only token for the unified database (docs/airtable.md). Unset: no newcomer lookups. */
    UNIFIED_PAT_TOKEN: blankAsUnset(z.string().optional()),
    /** The unified base id (app…). */
    UNIFIED_APP_NAME: blankAsUnset(z.string().optional()),
    /** The unified table id (tbl…) or name. */
    UNIFIED_TABLE_NAME: blankAsUnset(z.string().optional()),
    /** The field holding each record's email. It goes into a formula, so no braces. */
    UNIFIED_EMAIL_FIELD: blankAsUnset(
      z.string().regex(/^[^{}]+$/, "must be a field name without { or }").default("Email"),
    ),
    /** The field holding each record's code URL, read to refuse a repository that's already shipped. No braces. */
    UNIFIED_CODE_URL_FIELD: blankAsUnset(
      z.string().regex(/^[^{}]+$/, "must be a field name without { or }").default("Code URL"),
    ),
    /** The field naming the program a record was shipped to. Unset: the program is never read. */
    UNIFIED_PROGRAM_FIELD: blankAsUnset(z.string().regex(/^[^{}]+$/, "must be a field name without { or }").optional()),
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET: z.string().optional(),
    R2_PUBLIC_URL: z.preprocess((value) => value === "" ? undefined : value, z.string().url().optional()),
    R2_ENDPOINT: z.preprocess((value) => value === "" ? undefined : value, z.string().url().optional()),
    /** Slack user token (xoxp-…) for mirroring admin replies to teams as the token owner. Optional. */
    SLACK_USER_TOKEN: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().startsWith("xoxp-", "must be a Slack user token (xoxp-…), not a bot token").optional(),
    ),
    SLACK_API_URL: z.string().url().default("https://slack.com/api"),
    /** Runs the outreach DM sender inside the app process. Off by default so dev and tests never DM anyone. */
    SLACK_WORKER: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["on", "off"]).default("off")),
    HACKCLUB_AUTH_CLIENT_ID: z.string().min(1, "required (see the OAuth apps section of the README)"),
    HACKCLUB_AUTH_CLIENT_SECRET: z.string().min(1, "required (see the OAuth apps section of the README)"),
    /** Keeps people's Hackatime access and reads their linked projects in the background (docs/metrics.md). Off by default. */
    HACKATIME_SYNC: blankAsUnset(z.enum(["on", "off"]).default("off")),
    HACKATIME_CLIENT_ID: z.string().min(1, "required (see the OAuth apps section of the README)"),
    HACKATIME_CLIENT_SECRET: z.string().min(1, "required (see the OAuth apps section of the README)"),
    /** JSON map of key version -> base64 32-byte key, e.g. {"1":"..."} */
    ENCRYPTION_KEYS: z
      .string()
      .transform((v, ctx) => {
        try {
          return JSON.parse(v) as unknown;
        } catch {
          ctx.addIssue({ code: "custom", message: "must be JSON like {\"1\":\"<base64 key>\"}" });
          return z.NEVER;
        }
      })
      .pipe(z.record(z.string().regex(/^\d+$/, "key versions must be integers"), base64Key)),
    ENCRYPTION_ACTIVE_KEY_VERSION: z.string().regex(/^\d+$/),
    /** HMAC key for identifier lookups. Never rotate: rotating orphans every lookup. */
    LOOKUP_KEY: base64Key,
    /** Comma-separated Hack Club user ids (the OIDC `sub`, e.g. ident!abc123). */
    ADMIN_HACKCLUB_IDS: z.string().default(""),
  })
  .superRefine((env, ctx) => {
    if (!(env.ENCRYPTION_ACTIVE_KEY_VERSION in env.ENCRYPTION_KEYS)) {
      ctx.addIssue({
        code: "custom",
        path: ["ENCRYPTION_ACTIVE_KEY_VERSION"],
        message: "must name a version present in ENCRYPTION_KEYS",
      });
    }
  });

export type Env = z.infer<typeof schema> & { adminIds: ReadonlySet<string> };

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "(env)"}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join("\n")}\nSee .env.example.`);
  }
  const adminIds = new Set(
    result.data.ADMIN_HACKCLUB_IDS.split(",").map((s) => s.trim()).filter(Boolean),
  );
  return { ...result.data, adminIds };
}

let cached: Env | undefined;

/** Validated environment. Throws a readable error listing every bad variable. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** For tests only. */
export function resetEnvCache() {
  cached = undefined;
}
