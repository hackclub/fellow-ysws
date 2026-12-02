import { readFileSync } from "node:fs";

const png = new Uint8Array(readFileSync(new URL("./fixtures/screenshots/shot.png", import.meta.url)));

export function screenshotFixture() {
  return new File([png], "shot.png", { type: "image/png" });
}

type Submit = typeof import("@/lib/applications/service").submitApplication;

export function withScreenshot(submit: Submit): Submit {
  return (user, input, token, teamVersion, screenshot = input.kind === "project" ? screenshotFixture() : null) =>
    submit(user, input, token, teamVersion, screenshot);
}
