import path from "node:path";

const OFF = ["off", "false", "0", "no"];

/** 시연 모드. 끄면 계정 전환, 시연 보드, 데모 API가 모두 막힌다. */
export function isDemoMode(): boolean {
  return !OFF.includes((process.env.DEMO_MODE ?? "").trim().toLowerCase());
}

export function dataDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.WDD_DATA_DIR ?? ".data/pglite");
}
