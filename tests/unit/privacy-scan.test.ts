import { expect, test } from "vitest";
import { scanText } from "../../scripts/privacy-scan.mjs";

const names = (text: string, deny?: string[]) => scanText(text, deny).map((f: { name: string }) => f.name);

// 이 파일도 검사 대상이므로 견본은 조각을 이어 붙여 만든다.
test.each([
  ["전화번호", ["02", "123", "4567"].join("-")],
  ["전화번호", ["010", "1234", "5678"].join("-")],
  ["휴대폰 번호", "010" + "12345678"],
  ["이메일", "someone" + "@" + "mail.co.kr"],
  ["사업자번호", ["123", "45", "67890"].join("-")],
  ["실제 주소", "가나시 다라구 " + "마바로 12"],
  ["외부 주소", "https:" + "//company.co.kr/path"],
  ["외부 주소", "http:" + "//localhost:pass@10.0.0.1/path"],
])("%s 형식을 찾는다", (name, sample) => {
  expect(names(`앞 ${sample} 뒤`)).toContain(name);
});

test.each(["2026-12-23", "08:00-10:00", "DEMO-01", "http://localhost:3000/demo", "http://localhost:포트/demo", "actions/checkout@v5", "@types/node", "#123-45"])(
  "%s 는 통과한다",
  (sample) => expect(names(sample)).toEqual([]),
);

test("로컬 금지어를 찾되 값은 돌려주지 않는다", () => {
  expect(scanText("첫 줄\n비밀이름 포함", ["비밀이름"])).toEqual([{ line: 2, name: "금지어" }]);
});
