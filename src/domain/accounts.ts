// M0 임시 계정. M1에서 users 테이블과 데모 계정 목록으로 바꾼다.
export type Scope = "service" | "admin";

export interface DemoAccount {
  id: string;
  name: string;
  scope: Scope;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { id: "shipper-a", name: "A건설(가상)", scope: "service" },
  { id: "driver-01", name: "기사 01", scope: "service" },
  { id: "admin-01", name: "관리자 01", scope: "admin" },
];
