export const WASTE_TYPES = { CONCRETE: "폐콘크리트", ASPHALT: "폐아스콘", WOOD: "폐목재", MIXED: "혼합 폐기물" } as const;
export type WasteType = keyof typeof WASTE_TYPES;

export const TONNAGES = [15, 25] as const;

export const ZONES = [1, 2, 3, 4] as const;
export type Zone = (typeof ZONES)[number];

/** 1–2–3–4 일렬로 이웃한 권역만 인접으로 본다. */
export const adjacentZones = (zone: Zone): Zone[] => ZONES.filter((z) => Math.abs(z - zone) === 1);
