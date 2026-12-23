import { LoginForm } from "@/features/login-form";
import { PaneLink } from "@/ui/pane";

export default function AdminLoginPage() {
  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <h1 className="text-xl font-bold">관리자 계정 선택</h1>
      <LoginForm scope="admin" />
      <PaneLink className="inline-block py-2 underline" href="/admin">
        처음으로
      </PaneLink>
    </main>
  );
}
