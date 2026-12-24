import { WASTE_TYPES } from "@/domain/catalog";
import { formatSlot, won } from "@/domain/format";
import { now } from "@/server/clock";
import type { Job } from "@/server/queries";
import { Facts } from "@/ui/parts";

export const jobTitle = (job: Pick<Job, "startsAt" | "slot">) => formatSlot(job.startsAt, job.slot, now());

export function JobFacts({ job, extra = [] }: { job: Job; extra?: [string, React.ReactNode][] }) {
  return (
    <Facts
      items={[
        ["상차지", `${job.loading} · ${job.zone}권역`],
        ["하차지", job.unloading],
        ["폐기물", `${WASTE_TYPES[job.wasteType]} · ${job.tonnage}톤`],
        ["운송료", won(job.fare)],
        ...extra,
      ]}
    />
  );
}
