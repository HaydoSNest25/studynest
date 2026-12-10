import { AppShell } from "@/components/app/app-shell";

export default function AccountLayout({ children }: LayoutProps<"/account">) {
  return <AppShell width="max-w-3xl">{children}</AppShell>;
}
