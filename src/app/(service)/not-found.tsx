import { currentAccount } from "@/server/session";
import { NotFoundPage } from "@/ui/not-found-page";

export default async function ServiceNotFound() {
  return <NotFoundPage home="/" role={(await currentAccount("service"))?.role} />;
}
