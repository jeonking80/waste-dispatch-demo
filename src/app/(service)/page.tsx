import { FoundationPanel } from "@/features/foundation-panel";
import { requireAccount } from "@/server/session";
import { PaneLink } from "@/ui/pane";

export default async function ServiceHome() {
  const account = await requireAccount("service");
  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <h1 className="text-xl font-bold">건설폐기물 스마트 배차 데모</h1>
      <FoundationPanel scope="service" name={account.name} />
      <PaneLink className="inline-block py-2 underline" href="/login">
        계정 선택
      </PaneLink>
    </main>
  );
}
