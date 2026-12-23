import { afterEach, expect, test, vi } from "vitest";
import { isDemoMode } from "@/server/config";

afterEach(() => vi.unstubAllEnvs());

test.each(["off", "OFF", " false ", "0", "no"])("DEMO_MODE=%s 이면 끈다", (value) => {
  vi.stubEnv("DEMO_MODE", value);
  expect(isDemoMode()).toBe(false);
});

test.each([undefined, "", "on", "1"])("DEMO_MODE=%s 이면 켠다", (value) => {
  vi.stubEnv("DEMO_MODE", value);
  expect(isDemoMode()).toBe(true);
});
