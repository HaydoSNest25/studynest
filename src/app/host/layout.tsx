import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";

export const metadata: Metadata = { title: "Hosting · StudyNest", robots: { index: false, follow: false } };

// Frame only. Every page and action checks the host role itself.
export default function HostLayout({ children }: LayoutProps<"/host">) {
  return <AppShell>{children}</AppShell>;
}
