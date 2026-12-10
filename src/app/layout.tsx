import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StudyNest",
  description:
    "Managed student accommodation in regional NSW. Launching 2027.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-AU" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
