import type { Refusal } from "@/domain/transitions";

/** 업무 규칙에 따라 처리하지 않은 요청. current는 화면에 보여 줄 최신 상태다. */
export class CommandError extends Error {
  constructor(
    readonly code: Refusal["code"] | "NOT_FOUND" | "INVALID",
    message: string,
    readonly current: string | null = null,
  ) {
    super(message);
  }
}
