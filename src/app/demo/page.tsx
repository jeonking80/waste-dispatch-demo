import { notFound } from "next/navigation";
import { connection } from "next/server";
import { kstDate } from "@/domain/schedule";
import { DemoBoard } from "@/features/demo-board";
import { now } from "@/server/clock";
import { isDemoMode } from "@/server/config";
import { getDb } from "@/server/db";
import { hasOrdersOn } from "@/server/queries";

export default async function Demo() {
  await connection();
  if (!isDemoMode()) notFound();
  return <DemoBoard hasToday={await hasOrdersOn(await getDb(), kstDate(now()))} />;
}
