import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const valid = { ...process.env } as Record<string, string>;

describe("parseEnv", () => {
  it("accepts the test configuration and parses admin ids", () => {
    const env = parseEnv({ ...valid, ADMIN_HACKCLUB_IDS: " ident!a , ident!b ,," });
    expect([...env.adminIds]).toEqual(["ident!a", "ident!b"]);
  });

  it("lists every missing variable in one readable error", () => {
    const broken = { ...valid };
    delete broken.DATABASE_URL;
    delete broken.LOOKUP_KEY;
    expect(() => parseEnv(broken)).toThrowError(/DATABASE_URL[\s\S]*LOOKUP_KEY[\s\S]*\.env\.example/);
  });

  it("rejects keys that are not 32 bytes", () => {
    expect(() => parseEnv({ ...valid, LOOKUP_KEY: Buffer.alloc(16).toString("base64") })).toThrow(/LOOKUP_KEY: must be 32 bytes/);
  });

  it("rejects an active key version that does not exist", () => {
    expect(() => parseEnv({ ...valid, ENCRYPTION_ACTIVE_KEY_VERSION: "7" })).toThrow(/ENCRYPTION_ACTIVE_KEY_VERSION/);
  });

  it("rejects malformed ENCRYPTION_KEYS", () => {
    expect(() => parseEnv({ ...valid, ENCRYPTION_KEYS: "not json" })).toThrow(/ENCRYPTION_KEYS/);
  });

  it("treats the Slack token as optional and requires a user token when set", () => {
    const unset = { ...valid };
    delete unset.SLACK_USER_TOKEN;
    expect(parseEnv(unset).SLACK_USER_TOKEN).toBeUndefined();
    expect(parseEnv({ ...valid, SLACK_USER_TOKEN: "" }).SLACK_USER_TOKEN).toBeUndefined();
    expect(parseEnv({ ...valid, SLACK_USER_TOKEN: "xoxp-1-abc" }).SLACK_USER_TOKEN).toBe("xoxp-1-abc");
    expect(() => parseEnv({ ...valid, SLACK_USER_TOKEN: "xoxb-1-abc" })).toThrow(/SLACK_USER_TOKEN: must be a Slack user token/);
  });

  it("keeps no Hackatime access unless HACKATIME_SYNC=on", () => {
    const unset: Record<string, string | undefined> = { ...valid };
    delete unset.HACKATIME_SYNC;
    expect(parseEnv(unset).HACKATIME_SYNC).toBe("off");
    expect(parseEnv({ ...valid, HACKATIME_SYNC: "" }).HACKATIME_SYNC).toBe("off");
    expect(parseEnv({ ...valid, HACKATIME_SYNC: "on" }).HACKATIME_SYNC).toBe("on");
    expect(() => parseEnv({ ...valid, HACKATIME_SYNC: "yes" })).toThrow(/HACKATIME_SYNC/);
  });

  it("keeps the outreach sender off unless SLACK_WORKER=on", () => {
    const unset = { ...valid };
    delete unset.SLACK_WORKER;
    expect(parseEnv(unset).SLACK_WORKER).toBe("off");
    expect(parseEnv({ ...valid, SLACK_WORKER: "" }).SLACK_WORKER).toBe("off");
    expect(parseEnv({ ...valid, SLACK_WORKER: "on" }).SLACK_WORKER).toBe("on");
    expect(() => parseEnv({ ...valid, SLACK_WORKER: "yes" })).toThrow(/SLACK_WORKER/);
  });

  it("leaves Fellows Lite off unless its address is set", () => {
    const unset = { ...valid };
    delete unset.LITE_APP_URL;
    delete unset.LITE_LAPSE_HOSTS;
    const env = parseEnv(unset);
    expect(env.LITE_APP_URL).toBeUndefined();
    expect(env.LITE_LAPSE_HOSTS).toBe("lapse.hackclub.com");
    expect(parseEnv({ ...valid, LITE_APP_URL: "" }).LITE_APP_URL).toBeUndefined();
    expect(parseEnv({ ...valid, LITE_APP_URL: "https://lite.example.com" }).LITE_APP_URL).toBe("https://lite.example.com");
    expect(() => parseEnv({ ...valid, LITE_APP_URL: "lite.example.com" })).toThrow(/LITE_APP_URL/);
  });

  it("accepts a list of Lapse hosts and refuses anything that isn't hosts", () => {
    expect(parseEnv({ ...valid, LITE_LAPSE_HOSTS: "lapse.hackclub.com, lapse.example.org" }).LITE_LAPSE_HOSTS).toBe(
      "lapse.hackclub.com, lapse.example.org",
    );
    expect(() => parseEnv({ ...valid, LITE_LAPSE_HOSTS: "https://lapse.hackclub.com/x" })).toThrow(/LITE_LAPSE_HOSTS/);
  });

  it("leaves the unified database lookup off unless it's configured", () => {
    const unset = { ...valid };
    for (const k of ["UNIFIED_PAT_TOKEN", "UNIFIED_APP_NAME", "UNIFIED_TABLE_NAME", "UNIFIED_EMAIL_FIELD"]) delete unset[k];
    const env = parseEnv(unset);
    expect(env.UNIFIED_PAT_TOKEN).toBeUndefined();
    expect(env.UNIFIED_APP_NAME).toBeUndefined();
    expect(env.UNIFIED_TABLE_NAME).toBeUndefined();
    expect(env.UNIFIED_EMAIL_FIELD).toBe("Email");
    const blank = parseEnv({ ...valid, UNIFIED_PAT_TOKEN: "", UNIFIED_APP_NAME: "", UNIFIED_TABLE_NAME: "", UNIFIED_EMAIL_FIELD: "" });
    expect(blank.UNIFIED_PAT_TOKEN).toBeUndefined();
    expect(blank.UNIFIED_APP_NAME).toBeUndefined();
    expect(blank.UNIFIED_TABLE_NAME).toBeUndefined();
    expect(blank.UNIFIED_EMAIL_FIELD).toBe("Email");
    expect(parseEnv({ ...valid, UNIFIED_EMAIL_FIELD: "Work Email" }).UNIFIED_EMAIL_FIELD).toBe("Work Email");
  });

  it("reads code URLs from the Code URL field unless another is named", () => {
    expect(parseEnv(valid).UNIFIED_CODE_URL_FIELD).toBe("Code URL");
    expect(parseEnv({ ...valid, UNIFIED_CODE_URL_FIELD: "" }).UNIFIED_CODE_URL_FIELD).toBe("Code URL");
    expect(parseEnv({ ...valid, UNIFIED_CODE_URL_FIELD: "Repo" }).UNIFIED_CODE_URL_FIELD).toBe("Repo");
    expect(() => parseEnv({ ...valid, UNIFIED_CODE_URL_FIELD: "Code URL} , {Other" })).toThrow(/UNIFIED_CODE_URL_FIELD/);
  });

  it("refuses a unified email field that could break out of the formula", () => {
    expect(() => parseEnv({ ...valid, UNIFIED_EMAIL_FIELD: "Email} = '' , {Other" })).toThrow(/UNIFIED_EMAIL_FIELD/);
  });
});
