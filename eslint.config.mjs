import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/ui/pane.tsx"],
    rules: {
      "no-restricted-imports": ["error", { name: "next/link", message: "시연 보드의 칸을 벗어나지 않도록 @/ui/pane의 PaneLink를 쓰세요." }],
    },
  },
  globalIgnores([".next/**", ".data/**", "next-env.d.ts", "test-results/**", "playwright-report/**"]),
]);
