// 버튼 폭은 화면이 아니라 놓인 칸(@container)의 폭을 따른다. 넓은 화면에서도 기사 앱은 좁은 화면 모양 그대로다.
const BUTTON = "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-5 font-semibold disabled:cursor-not-allowed @lg:w-auto";

export const PRIMARY_BUTTON = `${BUTTON} bg-brand text-white hover:bg-brand-dark disabled:bg-slate-200 disabled:text-slate-500`;
export const SECONDARY_BUTTON = `${BUTTON} border border-slate-300 bg-white text-ink-soft hover:bg-slate-50 disabled:text-slate-400`;
export const LINK = "-my-1.5 inline-flex min-h-11 items-center gap-0.5 font-semibold text-brand hover:text-brand-dark hover:underline";
export const CARD = "rounded-2xl border border-line bg-white p-4 shadow-card";
export const FIELD = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-ink";
/** 라디오와 체크박스를 카드처럼 고르게 한다. */
export const CHOICE =
  "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-line bg-white px-4 py-2 hover:border-slate-400 has-checked:border-brand has-checked:bg-blue-50 has-checked:ring-1 has-checked:ring-brand";
