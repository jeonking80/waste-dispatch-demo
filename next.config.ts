import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite는 WASM 파일을 직접 읽으므로 번들에 넣지 않는다.
  serverExternalPackages: ["@electric-sql/pglite"],
  // next dev가 AGENTS.md(에이전트 협업 원칙)에 문구를 덧붙이지 않게 한다.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
