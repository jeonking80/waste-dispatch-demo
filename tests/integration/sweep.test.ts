import { afterEach, expect, test, vi } from "vitest";
import type { Db } from "@/server/db/types";
import { startSweep } from "@/server/sweep";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("시작 시각 점검은 바로 한 번, 이후 주기마다 돌고, 앞 점검이 끝나기 전에는 겹치지 않으며, 실패해도 멈추지 않는다", async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const waiting: { resolve: (rows: []) => void; reject: (error: Error) => void }[] = [];
  const db = { query: () => new Promise((resolve, reject) => waiting.push({ resolve, reject })) } as unknown as Db;

  startSweep(db);
  expect(waiting).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(30_000); // 첫 점검이 아직 끝나지 않았다
  expect(waiting).toHaveLength(1);
  waiting[0]!.reject(new Error("DB 오류"));
  await vi.advanceTimersByTimeAsync(0); // 밀린 점검은 몇 번이 밀렸든 한 번만
  expect(log).toHaveBeenCalledOnce();
  expect(waiting).toHaveLength(2);
  waiting[1]!.resolve([]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(waiting).toHaveLength(3);
});
