// 비식별 검사: 실제 정보로 보이는 형식이 저장소에 들어가지 않게 막는다.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1"]);

const RULES = [
  { name: "전화번호", pattern: /(?<![\d-])0\d{1,2}[-. ]\d{3,4}[-. ]\d{4}(?![\d-])/g },
  { name: "휴대폰 번호", pattern: /(?<!\d)01[016789]\d{7,8}(?!\d)/g },
  { name: "이메일", pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi },
  { name: "사업자번호", pattern: /(?<![\d-])\d{3}-\d{2}-\d{5}(?![\d-])/g },
  { name: "실제 주소", pattern: /[가-힣]+(?:시|도)\s+[가-힣]+(?:구|군|시)\s+[가-힣\d]+(?:로|길|동)\s*\d+/g },
  {
    name: "외부 주소",
    pattern: /\bhttps?:\/\/([^\s/?#"'`<>)]+)/gi,
    // "아이디:비밀번호@호스트:포트"에서 호스트만 본다.
    allow: (match) => ALLOWED_HOSTS.has(match[1].split("@").pop().split(":")[0].toLowerCase()),
  },
];

/** 찾은 값은 로그에 남지 않도록 위치와 종류만 돌려준다. */
export function scanText(text, denylist = []) {
  const found = [];
  text.split("\n").forEach((line, index) => {
    for (const { name, pattern, allow } of RULES) {
      for (const match of line.matchAll(pattern)) if (!allow?.(match)) found.push({ line: index + 1, name });
    }
    if (denylist.some((word) => line.includes(word))) found.push({ line: index + 1, name: "금지어" });
  });
  return found;
}

function main() {
  // Git이 관리하는 파일과 새로 추가된 파일. node_modules처럼 무시하는 폴더는 저절로 빠진다.
  const files = execFileSync("git", ["ls-files", "-coz", "--exclude-standard"], { encoding: "utf8" })
    .split("\0")
    .filter((file) => file && file !== "package-lock.json" && fs.existsSync(file));
  const denylist = fs.existsSync(".privacy-denylist.txt")
    ? fs.readFileSync(".privacy-denylist.txt", "utf8").split("\n").map((w) => w.trim()).filter(Boolean)
    : [];

  let count = 0;
  for (const file of files) {
    const content = fs.readFileSync(file);
    if (content.includes(0)) continue;
    for (const { line, name } of scanText(content.toString("utf8"), denylist)) {
      console.error(`${file}:${line} ${name}`);
      count += 1;
    }
  }
  console.log(`비식별 검사: 파일 ${files.length}개, 발견 ${count}건, 금지어 목록 ${denylist.length}개`);
  if (count > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
