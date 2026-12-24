import { notFound } from "next/navigation";

// 관리자의 없는 주소도 관리자 화면으로 돌아가게 안내한다.
export default function Missing() {
  notFound();
}
