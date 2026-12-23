import { expect, test } from "vitest";
import { parsePanePath } from "@/domain/pane";

test("칸 주소를 칸 번호와 원래 경로로 나눈다", () => {
  expect(parsePanePath("/pane/2/orders/7")).toEqual({ pane: "2", path: "/orders/7" });
  expect(parsePanePath("/pane/1")).toEqual({ pane: "1", path: "/" });
});

test("없는 칸 번호는 거부 대상으로 표시한다", () => {
  expect(parsePanePath("/pane/9/orders")).toEqual({ pane: null, path: "/orders" });
  expect(parsePanePath("/pane")).toEqual({ pane: null, path: "/" });
});

test("칸 주소가 아니면 건드리지 않는다", () => {
  expect(parsePanePath("/orders")).toBeNull();
  expect(parsePanePath("/panel")).toBeNull();
});
