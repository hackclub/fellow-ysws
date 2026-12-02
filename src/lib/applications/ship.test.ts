import { describe, expect, it } from "vitest";
import { SHIP_ADMIN_LABEL, SHIP_APPLICANT_LABEL, validateShip, type ShipInput } from "./shared";

const ok: ShipInput = {
  codeUrl: "https://github.com/orpheus/my-startup.git",
  playableUrl: "https://my-startup.example.com",
  description: "the prototype",
};

describe("validateShip", () => {
  it("accepts the project fields and normalizes the GitHub URL", () => {
    expect(validateShip(ok)).toEqual({ ok: true, value: { ...ok, codeUrl: "https://github.com/orpheus/my-startup" } });
  });

  it("has no hackatime project, video or 'how'd you hear'", () => {
    const r = validateShip({ ...ok, ...({ hackatimeProject: "x", videoUrl: "x", heardFrom: "y" } as object) });
    expect(r.ok && Object.keys(r.value).sort()).toEqual(["codeUrl", "description", "playableUrl"]);
  });

  it("requires a GitHub repository for the code URL", () => {
    const r = validateShip({ ...ok, codeUrl: "https://gitlab.com/a/b" });
    expect(!r.ok && r.errors.codeUrl).toMatch(/github repository/);
  });

  it("requires an http(s) playable URL", () => {
    const r = validateShip({ ...ok, playableUrl: "ftp://x.example" });
    expect(!r.ok && r.errors.playableUrl).toMatch(/http/);
  });

  it("limits the description to 2000 characters", () => {
    expect(validateShip({ ...ok, description: "x".repeat(2000) }).ok).toBe(true);
    const r = validateShip({ ...ok, description: "x".repeat(2001) });
    expect(!r.ok && r.errors.description).toMatch(/2000/);
  });

  it("reports every missing field", () => {
    const r = validateShip({});
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(["codeUrl", "description", "playableUrl"]);
  });

  it("labels every status, including rejected", () => {
    expect(SHIP_APPLICANT_LABEL.rejected).toBe("Rejected");
    expect(SHIP_ADMIN_LABEL.submitted).toBe("Pending");
  });
});
