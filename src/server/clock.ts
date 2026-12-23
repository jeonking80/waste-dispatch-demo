// 현재 시각은 여기서만 읽는다. 시험에서는 setClock으로 원하는 시각을 넣는다.
let read = () => new Date();

export const now = (): Date => read();

export function setClock(at: Date | null): void {
  read = at ? () => new Date(at) : () => new Date();
}
