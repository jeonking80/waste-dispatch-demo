import { LoginForm } from "@/features/login-form";
import { PaneLink } from "@/ui/pane";

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <h1 className="text-xl font-bold">데모 계정 선택</h1>
      <LoginForm scope="service" />
      <PaneLink className="inline-block py-2 underline" href="/">
        처음으로
      </PaneLink>
    </main>
  );
}
