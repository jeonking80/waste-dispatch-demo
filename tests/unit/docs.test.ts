import { expect, test } from "vitest";
import { demoGuide, permissions, stateFlow } from "../support/docs";

test.each([
  ["상태 흐름", "state-flow.md", stateFlow],
  ["권한표", "permissions.md", permissions],
  ["시연 순서", "demo-guide.md", demoGuide],
])("%s 문서가 코드와 같다. 다르면 npm run docs로 다시 만든다", async (_name, file, render) => {
  await expect(render()).toMatchFileSnapshot(`../../docs/${file}`);
});
