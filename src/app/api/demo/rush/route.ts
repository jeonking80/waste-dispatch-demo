import { SCENARIO_ORDER } from "@/domain/scenarios";
import { getDb } from "@/server/db";
import { rush } from "@/server/demo/scenarios";
import { demoOnly } from "@/server/http";

/** 시나리오 5: 제안을 받은 기사 모두가 동시에 수락한다. */
export const POST = demoOnly(async () => Response.json(await rush(await getDb(), SCENARIO_ORDER)));
