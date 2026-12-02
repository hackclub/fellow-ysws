import { describe, expect, it } from "vitest";
import { screenshotFromForm } from "./upload";

const formWith = (value: File | string | null) => {
  const f = new FormData();
  if (value !== null) f.set("screenshot", value);
  return f;
};

describe("screenshotFromForm", () => {
  it("returns a chosen file", () => {
    const file = new File([new Uint8Array([1, 2, 3])], "shot.png", { type: "image/png" });
    expect(screenshotFromForm(formWith(file))?.name).toBe("shot.png");
  });

  it("treats an empty file input as no new screenshot, whatever it's named", () => {
    expect(screenshotFromForm(formWith(new File([], "")))).toBeNull();
    // How an empty input arrives through a server action.
    expect(screenshotFromForm(formWith(new File([], "undefined", { type: "application/octet-stream" })))).toBeNull();
  });

  it("ignores a missing or non-file field", () => {
    expect(screenshotFromForm(formWith(null))).toBeNull();
    expect(screenshotFromForm(formWith("text"))).toBeNull();
  });
});
