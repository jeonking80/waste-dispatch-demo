export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** 여러 문장을 한 번에 실행한다. 값을 넣을 수 없으므로 마이그레이션에만 쓴다. */
  exec(sql: string): Promise<void>;
}

export interface Db extends Queryable {
  /** 함수가 실패하면 전부 되돌린다. */
  tx<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
