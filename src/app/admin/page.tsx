import { FoundationPanel } from "@/features/foundation-panel";
import { requireAccount } from "@/server/session";
import { PaneLink } from "@/ui/pane";

export default async function AdminHome() {
  const account = await requireAccount("admin");
  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <h1 className="text-xl font-bold">관제</h1>
      <FoundationPanel scope="admin" name={account.name} />
      <PaneLink className="inline-block py-2 underline" href="/admin/login">
        계정 선택
      </PaneLink>
    </main>
  );
}
