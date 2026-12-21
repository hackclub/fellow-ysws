import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tick = vi.fn(async () => ({ ran: true, polled: 0, stopped: 0, processed: 0 }));
vi.mock("@/lib/outreach/worker", () => ({ tick }));

const hoursTick = vi.fn(async () => ({ ran: true, read: 0, failed: 0 }));
vi.mock("@/lib/metrics/hours-worker", () => ({ tick: hoursTick }));

const g = globalThis as unknown as { __outreachTimer?: ReturnType<typeof setInterval>; __hoursTimer?: ReturnType<typeof setInterval> };

async function freshRegister(worker: "on" | "off", runtime = "nodejs") {
  vi.resetModules();
  process.env.SLACK_WORKER = worker;
  process.env.NEXT_RUNTIME = runtime;
  (await import("@/lib/env")).resetEnvCache();
  return (await import("./instrumentation")).register;
}

beforeEach(() => {
  vi.useFakeTimers();
  tick.mockClear();
  if (g.__outreachTimer) clearInterval(g.__outreachTimer);
  g.__outreachTimer = undefined;
});
afterEach(async () => {
  if (g.__outreachTimer) clearInterval(g.__outreachTimer);
  g.__outreachTimer = undefined;
  delete process.env.SLACK_WORKER;
  delete process.env.NEXT_RUNTIME;
  (await import("@/lib/env")).resetEnvCache();
  vi.useRealTimers();
});

describe("instrumentation register", () => {
  it("does nothing when the worker is off", async () => {
    await (await freshRegister("off"))();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(tick).not.toHaveBeenCalled();
    expect(g.__outreachTimer).toBeUndefined();
  });

  it("does nothing outside the node runtime", async () => {
    await (await freshRegister("on", "edge"))();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(tick).not.toHaveBeenCalled();
  });

  it("ticks right away and every minute when on, with one timer across re-registers", async () => {
    const register = await freshRegister("on");
    await register();
    await register();
    expect(tick).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(tick).toHaveBeenCalledTimes(3);
  });

  it("reads coding hours every minute only while HACKATIME_SYNC is on", async () => {
    await (await freshRegister("off"))();
    expect(hoursTick).not.toHaveBeenCalled();
    process.env.HACKATIME_SYNC = "on";
    try {
      const register = await freshRegister("off");
      await register();
      await register();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(hoursTick).toHaveBeenCalledTimes(2);
      expect(tick).not.toHaveBeenCalled();
    } finally {
      clearInterval(g.__hoursTimer);
      g.__hoursTimer = undefined;
      delete process.env.HACKATIME_SYNC;
    }
  });

  it("survives a failing tick", async () => {
    tick.mockRejectedValueOnce(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await (await freshRegister("on"))();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(tick).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenCalledWith("outreach tick failed:", "Error");
    spy.mockRestore();
  });
});
