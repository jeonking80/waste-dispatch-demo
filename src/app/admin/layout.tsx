import { ScopeLayout } from "@/features/scope-layout";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ScopeLayout scope="admin">{children}</ScopeLayout>;
}
