import { expect, test } from "vitest";
import { CommandError } from "@/server/commands/error";
import { errorResponse } from "@/server/http";

test("먼저 처리된 건은 409와 최신 상태로 답한다", async () => {
  const response = errorResponse(new CommandError("ALREADY_HANDLED", "이미 처리됐습니다.", "CLOSED"));
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ code: "ALREADY_HANDLED", error: "이미 처리됐습니다.", current: "CLOSED" });
});

test("예상하지 못한 오류는 업무 응답으로 바꾸지 않는다", () => {
  expect(() => errorResponse(new Error("고장"))).toThrow("고장");
});
