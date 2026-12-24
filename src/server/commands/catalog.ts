import type { Actor } from "@/domain/actor";
import type { Scope } from "@/domain/accounts";
import { EVIDENCE_LABELS, type Evidence, type ReportLocation } from "@/domain/report";
import type { Action } from "@/domain/transitions";
import { reportDispatch, settleDispatch } from "./dispatches";
import { CommandError } from "./error";
import { acceptOffer, createOrder } from "./orders";
import type { Context, Json } from "./perform";
import { paySettlement } from "./settlements";
import { transition } from "./transition";

type Body = Record<string, unknown>;
type Handler = (context: Context, actor: Actor, body: Body) => Promise<Json>;

const invalid = () => new CommandError("INVALID", "요청 형식이 올바르지 않습니다.");

function int(value: unknown): number {
  if (!Number.isInteger(value) || Math.abs(value as number) > 2 ** 31 - 1) throw invalid();
  return value as number;
}

function text(value: unknown): string {
  if (typeof value !== "string" || value.length > 100) throw invalid();
  return value;
}

/** 상태만 바꾸면 되는 행동 */
const simple =
  (action: Action): Handler =>
  async (context, actor, body) =>
    (await transition(context, { action, actor, id: int(body.id) })).to;

const LOCATIONS: ReportLocation[] = ["ARRIVED", "AWAY", "FAILED"];

/** 화면에서 부를 수 있는 업무 명령. 서비스와 관리자를 나누고, 여기에 없는 행동은 없는 주소로 답한다. */
export const COMMANDS: Record<Scope, Partial<Record<Action, Handler>>> = {
  service: {
    "order.create": (context, actor, b) =>
      createOrder(context, actor, {
        loadingSiteId: text(b.loadingSiteId),
        unloadingSiteId: text(b.unloadingSiteId),
        wasteType: text(b.wasteType),
        tonnage: int(b.tonnage),
        date: text(b.date),
        slot: int(b.slot),
        fare: int(b.fare),
        count: int(b.count),
      }),
    "offer.accept": (context, actor, b) => acceptOffer(context, actor, int(b.id)),
    "dispatch.start": simple("dispatch.start"),
    "dispatch.report": (context, actor, b) => {
      const location = LOCATIONS.find((l) => l === b.location);
      if (!location || !Array.isArray(b.evidence) || !b.evidence.every((e) => typeof e === "string" && Object.hasOwn(EVIDENCE_LABELS, e))) throw invalid();
      return reportDispatch(context, actor, int(b.id), location, [...new Set(b.evidence as Evidence[])]);
    },
    "dispatch.confirm": simple("dispatch.confirm"),
    "settlement.pay": (context, actor, b) => paySettlement(context, actor, int(b.id), int(b.amount)),
    "settlement.receive": simple("settlement.receive"),
  },
  admin: {
    "dispatch.settle": (context, actor, b) => settleDispatch(context, actor, int(b.id)),
  },
};
