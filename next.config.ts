import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite는 WASM 파일을 직접 읽으므로 번들에 넣지 않는다.
  serverExternalPackages: ["@electric-sql/pglite"],
  // 시연도 next dev로 하므로 화면 구석의 개발 표시를 숨긴다.
  devIndicators: false,
  // 시연 보드가 0.5초마다 읽는 요청으로 개발 서버의 기록이 넘치지 않게 한다.
  logging: { incomingRequests: { ignore: [/^\/api\/demo\/trace/] } },
  // next dev가 AGENTS.md(에이전트 협업 원칙)에 문구를 덧붙이지 않게 한다.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
