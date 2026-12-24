import { AsyncLocalStorage } from "node:async_hooks";

// 현재 시각은 여기서만 읽는다. 시험에서는 setClock으로 원하는 시각을 넣는다.
let read = () => new Date();
const moment = new AsyncLocalStorage<Date>();

export const now = (): Date => moment.getStore() ?? read();

export function setClock(at: Date | null): void {
  read = at ? () => new Date(at) : () => new Date();
}

/** fn 안에서만 현재 시각을 at으로 본다. 샘플 데이터를 지난 시각으로 만들 때 쓰고, 동시에 처리하는 다른 요청에는 영향을 주지 않는다. */
export const runAt = <T>(at: Date, fn: () => Promise<T>): Promise<T> => moment.run(at, fn);
