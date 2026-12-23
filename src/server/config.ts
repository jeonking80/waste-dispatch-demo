import path from "node:path";

/** 시연 모드. 끄면 계정 전환, 시연 보드, 데모 API가 모두 막힌다. */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE !== "off";
}

export function dataDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.WDD_DATA_DIR ?? ".data/pglite");
}
