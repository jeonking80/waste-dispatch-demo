import { LoginPage } from "@/features/login-page";

export default function Page() {
  return <LoginPage scope="admin" title="관리자 계정 선택" home="/admin" />;
}
