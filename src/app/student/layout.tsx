import type { Metadata } from "next";
import { AppShell } from "@/components/app/app-shell";

export const metadata: Metadata = { title: "Your student profile · StudyNest", robots: { index: false, follow: false } };

// Frame only. Every page and action checks the student role itself.
export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return <AppShell>{children}</AppShell>;
}
