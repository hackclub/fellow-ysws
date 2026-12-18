import { describe, expect, it } from "vitest";
import { canShowCity, CITY_MIN_WIDTH, garageMode } from "./gate";

const desk = { width: 1440, reducedMotion: false, webgl: true };

describe("how the garage is shown", () => {
  it("is the full room on a desktop with WebGL", () => {
    expect(garageMode(desk)).toBe("full");
    expect(garageMode({ ...desk, width: CITY_MIN_WIDTH })).toBe("full");
  });

  it("is only a message on a narrow window, whatever else is true", () => {
    expect(garageMode({ ...desk, width: CITY_MIN_WIDTH - 1 })).toBe("message");
    expect(garageMode({ width: 390, reducedMotion: true, webgl: false })).toBe("message");
  });

  it("is the controls without the room when there is no WebGL", () => {
    expect(garageMode({ ...desk, webgl: false })).toBe("controls");
    expect(garageMode({ ...desk, webgl: false, reducedMotion: true })).toBe("controls");
  });

  it("is the room held still for reduced motion", () => {
    expect(garageMode({ ...desk, reducedMotion: true })).toBe("still");
  });

  it("leaves the city's own gate as it was: reduced motion still gets the plain dashboard", () => {
    expect(canShowCity(desk)).toBe(true);
    expect(canShowCity({ ...desk, reducedMotion: true })).toBe(false);
    expect(canShowCity({ ...desk, webgl: false })).toBe(false);
    expect(canShowCity({ ...desk, width: 390 })).toBe(false);
  });
});
