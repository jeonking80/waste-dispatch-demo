import { PaneLink } from "@/ui/pane";
import { Page } from "@/ui/parts";
import { LINK } from "@/ui/styles";

export default function NotFound() {
  return (
    <Page title="찾을 수 없습니다">
      <p>주소가 잘못됐거나 볼 수 없는 내용입니다.</p>
      <PaneLink className={LINK} href="/">
        처음으로
      </PaneLink>
    </Page>
  );
}
