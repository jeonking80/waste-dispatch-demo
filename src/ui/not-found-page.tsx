import type { Role } from "@/domain/actor";
import { PaneLink } from "./pane";
import { DemoBadge, Page } from "./parts";
import { PRIMARY_BUTTON } from "./styles";

/** role을 주면 그 역할의 화면 안에, 주지 않으면 빈 화면에 보여 준다. */
export function NotFoundPage({ home, role }: { home: string; role?: Role }) {
  const title = "찾을 수 없습니다";
  const body = (
    <>
      <p>주소가 잘못됐거나 볼 수 없는 내용입니다.</p>
      <PaneLink className={PRIMARY_BUTTON} href={home}>
        처음으로
      </PaneLink>
    </>
  );
  if (role) {
    return (
      <Page role={role} title={title}>
        {body}
      </Page>
    );
  }
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-6">
      <DemoBadge className="self-start border border-line bg-white text-ink-soft" />
      <h1 className="text-2xl font-extrabold">{title}</h1>
      {body}
    </main>
  );
}
