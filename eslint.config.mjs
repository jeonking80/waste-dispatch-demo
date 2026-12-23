import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/ui/pane.tsx", "src/server/session.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { name: "next/link", message: "시연 보드의 칸을 벗어나지 않도록 @/ui/pane의 PaneLink를 쓰세요." },
        {
          name: "next/navigation",
          importNames: ["redirect", "permanentRedirect", "useRouter", "usePathname"],
          message: "칸을 벗어나지 않는 함수를 @/ui/pane 또는 @/server에 만들어 쓰세요.",
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "db/**/*.ts"],
    ignores: ["src/server/clock.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: "현재 시각은 @/server/clock의 now()로 읽으세요." },
        { selector: "MemberExpression[object.name='Date'][property.name='now']", message: "현재 시각은 @/server/clock의 now()로 읽으세요." },
      ],
    },
  },
  globalIgnores([".next/**", ".data/**", "next-env.d.ts", "test-results/**", "playwright-report/**"]),
]);
