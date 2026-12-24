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

const STATUS: Record<CommandError["code"], number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  ALREADY_HANDLED: 409,
  BLOCKED: 409,
  INVALID: 422,
  INVALID_REASON: 422,
};

/** 이 오류로 끝난 요청의 응답 상태 */
export const statusOf = (error: unknown): number => (error instanceof CommandError ? STATUS[error.code] : 500);
