import { currentAccount } from "@/server/session";
import { NotFoundPage } from "@/ui/not-found-page";

export default async function AdminNotFound() {
  return <NotFoundPage home="/admin" role={(await currentAccount("admin"))?.role} />;
}
