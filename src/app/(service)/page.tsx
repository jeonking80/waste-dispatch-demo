import { ZONES } from "@/domain/catalog";
import { DriverHome } from "@/features/driver-home";
import { ShipperHome } from "@/features/shipper-home";
import { pageContext } from "@/server/page";

export default async function ServiceHome({ searchParams }: { searchParams: Promise<{ zone?: string | string[] }> }) {
  const { account, actor, db } = await pageContext("service");
  if (account.role === "shipper") return <ShipperHome db={db} actor={actor} />;
  const { zone } = await searchParams;
  return <DriverHome db={db} account={account} zone={ZONES.find((z) => String(z) === zone) ?? null} />;
}
