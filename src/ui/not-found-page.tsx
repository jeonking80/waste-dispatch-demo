import { PaneLink } from "./pane";
import { Page } from "./parts";
import { LINK } from "./styles";

export function NotFoundPage({ home }: { home: string }) {
  return (
    <Page title="찾을 수 없습니다">
      <p>주소가 잘못됐거나 볼 수 없는 내용입니다.</p>
      <PaneLink className={LINK} href={home}>
        처음으로
      </PaneLink>
    </Page>
  );
}
