import { resetEnvCache } from "@/lib/env";

// The unified database lookup is off in tests (test/setup-env.ts) so nothing changes for tests that
// don't care about it. These turn it on against the fake in test/fake-providers.ts.
const ON = { UNIFIED_PAT_TOKEN: "pat-unified", UNIFIED_APP_NAME: "appUNIFIED", UNIFIED_TABLE_NAME: "tblUNIFIED", UNIFIED_EMAIL_FIELD: "", UNIFIED_CODE_URL_FIELD: "", UNIFIED_PROGRAM_FIELD: "" };

export function enableUnified(overrides: Partial<typeof ON> = {}) {
  Object.assign(process.env, ON, overrides);
  resetEnvCache();
}

export function disableUnified() {
  Object.assign(process.env, { UNIFIED_PAT_TOKEN: "", UNIFIED_APP_NAME: "", UNIFIED_TABLE_NAME: "", UNIFIED_EMAIL_FIELD: "", UNIFIED_CODE_URL_FIELD: "", UNIFIED_PROGRAM_FIELD: "" });
  resetEnvCache();
}
