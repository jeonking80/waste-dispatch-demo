import type { Actor } from "@/domain/actor";
import type { Scope } from "@/domain/accounts";
import { EVIDENCE_LABELS, LOCATION_LABELS, type Evidence, type ReportLocation } from "@/domain/report";
import type { CommandName } from "@/domain/activity";
import type { Action } from "@/domain/transitions";
import { changeOrgAccount, requestAccount, reviewAccount, reviewMember } from "./accounts";
import { confirmAndSettle, releaseDispatch, reportDispatch } from "./dispatches";
import { CommandError } from "./error";
import { acceptOffer, declineOffer, nominate } from "./offers";
import { cancelOrder, closeOrder, createOrder } from "./orders";
import { readNotices, setBreak } from "./personal";
import type { Context, Json } from "./perform";
import { disputeSettlement, paySettlement, receiveSettlement, resolveDispute } from "./settlements";
import { transition } from "./transition";

type Body = Record<string, unknown>;
type Handler = (context: Context, actor: Actor, body: Body) => Promise<Json | void>;

const invalid = () => new CommandError("INVALID", "요청 형식이 올바르지 않습니다.");

function int(value: unknown): number {
  if (!Number.isInteger(value) || Math.abs(value as number) > 2 ** 31 - 1) throw invalid();
  return value as number;
}

function text(value: unknown): string {
  if (typeof value !== "string" || value.length > 100) throw invalid();
  return value;
}

/** 사유는 고르지 않으면 보내지 않는다. 필요한지와 목록에 있는지는 전이표가 판단한다. */
const reasonOf = (body: Body): string | null => (body.reason == null ? null : text(body.reason));

const optionalInt = (value: unknown): number | null => (value == null ? null : int(value));

/** 상태만 바꾸면 되는 행동 */
const simple =
  (action: Action): Handler =>
  async (context, actor, body) =>
    (await transition(context, { action, actor, id: int(body.id), reason: reasonOf(body) })).to;

/** 완료를 확인하고 정산까지 등록하는 행동. 정산 번호를 돌려준다. */
const confirming =
  (action: Parameters<typeof confirmAndSettle>[1]): Handler =>
  (context, actor, body) =>
    confirmAndSettle(context, action, actor, int(body.id), reasonOf(body));

const LOCATIONS = Object.keys(LOCATION_LABELS) as ReportLocation[];

/** 서비스와 관리자가 똑같이 하는 일. 누구의 것까지 할 수 있는지는 전이표가 정한다. */
const SHARED = {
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
  "order.close": (context, actor, b) => closeOrder(context, actor, int(b.id)),
  "order.cancel": (context, actor, b) => cancelOrder(context, actor, int(b.id), reasonOf(b)),
  "dispatch.cancel": (context, actor, b) => releaseDispatch(context, "dispatch.cancel", actor, int(b.id), reasonOf(b)),
  "settlement.receive": (context, actor, b) => receiveSettlement(context, actor, int(b.id)),
  "settlement.dispute": (context, actor, b) => disputeSettlement(context, actor, int(b.id), reasonOf(b)),
} satisfies Partial<Record<CommandName, Handler>>;

/** 화면에서 부를 수 있는 업무 명령. 서비스와 관리자를 나누고, 여기에 없는 행동은 없는 주소로 답한다. */
export const COMMANDS: Record<Scope, Partial<Record<CommandName, Handler>>> = {
  service: {
    ...SHARED,
    "offer.accept": (context, actor, b) => acceptOffer(context, actor, int(b.id)),
    "offer.decline": (context, actor, b) => declineOffer(context, actor, int(b.id), reasonOf(b)),
    "dispatch.start": simple("dispatch.start"),
    "dispatch.report": (context, actor, b) => {
      const location = LOCATIONS.find((l) => l === b.location);
      if (!location || !Array.isArray(b.evidence) || !b.evidence.every((e) => typeof e === "string" && Object.hasOwn(EVIDENCE_LABELS, e))) throw invalid();
      return reportDispatch(context, actor, int(b.id), location, [...new Set(b.evidence as Evidence[])]);
    },
    "dispatch.confirm": confirming("dispatch.confirm"),
    "dispatch.flag": simple("dispatch.flag"),
    "settlement.pay": (context, actor, b) => paySettlement(context, actor, int(b.id), int(b.amount)),
    "account.request": (context, actor) => requestAccount(context, actor),
    "vehicle.startBreak": (context, actor) => setBreak(context, actor, true),
    "vehicle.endBreak": (context, actor) => setBreak(context, actor, false),
    "notification.read": (context, actor, b) => readNotices(context, actor, int(b.upTo)),
  },
  admin: {
    ...SHARED,
    "order.reassign": (context, actor, b) => nominate(context, actor, int(b.id), text(b.driverId)),
    "dispatch.revoke": (context, actor, b) => releaseDispatch(context, "dispatch.revoke", actor, int(b.id), reasonOf(b)),
    "dispatch.confirmFor": confirming("dispatch.confirmFor"),
    "dispatch.approve": confirming("dispatch.approve"),
    "dispatch.requestRework": simple("dispatch.requestRework"),
    "settlement.resolve": (context, actor, b) =>
      resolveDispute(context, actor, int(b.id), { reason: reasonOf(b), amount: optionalInt(b.amount), paymentId: optionalInt(b.paymentId) }),
    "account.approve": (context, actor, b) => reviewAccount(context, "account.approve", actor, int(b.id)),
    "account.reject": (context, actor, b) => reviewAccount(context, "account.reject", actor, int(b.id), reasonOf(b)),
    "account.changeForOrg": (context, actor, b) => changeOrgAccount(context, actor, text(b.orgId), reasonOf(b)),
    "member.approve": (context, actor, b) => reviewMember(context, "member.approve", actor, text(b.id)),
    "member.reject": (context, actor, b) => reviewMember(context, "member.reject", actor, text(b.id), reasonOf(b)),
  },
};
