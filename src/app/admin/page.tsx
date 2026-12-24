import { pageContext } from "@/server/page";
import { listDispatches } from "@/server/queries";
import { PaneLink } from "@/ui/pane";
import { Page, Section } from "@/ui/parts";
import { LINK } from "@/ui/styles";

// 상태별 건수와 조치 목록은 M3에서 만든다.
export default async function AdminHome() {
  const { actor, db } = await pageContext("admin");
  const ready = (await listDispatches(db, actor)).filter((d) => d.status === "VERIFIED").length;
  return (
    <Page title="관제">
      <Section title="확정할 정산" count={ready}>
        <PaneLink className={LINK} href="/admin/settlements">
          정산 화면으로
        </PaneLink>
      </Section>
    </Page>
  );
}
