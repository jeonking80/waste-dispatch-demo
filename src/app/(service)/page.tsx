import { FoundationPanel } from "@/features/foundation-panel";
import { currentAccount } from "@/server/session";
import { PaneLink } from "@/ui/pane";

export default async function ServiceHome() {
  const account = await currentAccount("service");
  return (
    <main className="mx-auto max-w-md space-y-6 p-4">
      <h1 className="text-xl font-bold">건설폐기물 스마트 배차 데모</h1>
      {account ? <FoundationPanel scope="service" account={account} /> : <p>로그인하지 않았습니다.</p>}
      <PaneLink className="inline-block py-2 underline" href="/login">
        계정 선택
      </PaneLink>
    </main>
  );
}
