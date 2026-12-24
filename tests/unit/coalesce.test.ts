import { expect, test, vi } from "vitest";
import { coalesce } from "@/lib/coalesce";

test("겹쳐 부르면 동시에 실행하지 않고 끝난 뒤 한 번만 더 실행한다", async () => {
  const finish: (() => void)[] = [];
  const run = vi.fn(() => new Promise<void>((resolve) => finish.push(resolve)));
  const refresh = coalesce(run);

  const first = refresh();
  void refresh();
  void refresh();
  expect(run).toHaveBeenCalledTimes(1);
  finish.shift()!();
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  finish.shift()!();
  await first;
  expect(run).toHaveBeenCalledTimes(2);
});

test("조회가 실패해도 다음 조회는 실행한다", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const run = vi.fn().mockRejectedValueOnce(new Error("끊김")).mockResolvedValue(undefined);
  const refresh = coalesce(run);
  await refresh();
  await refresh();
  expect(run).toHaveBeenCalledTimes(2);
  log.mockRestore();
});
