import type { Metadata } from "next";
import { Suspense } from "react";
import { AnalyticsBeacon } from "@/components/analytics-beacon";
import { ChatLauncher } from "@/components/chat/chat-launcher";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { DISPLAY_SCRIPT, THEME_SCRIPT } from "@/components/display-scripts";
import { marketingUrl } from "@/lib/public-site";
import { siteConfig } from "@/lib/site";
import "./globals.css";

// Free Google fonts, downloaded at build time and served from our own domain,
// so visitors' browsers never contact Google.
const body = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const heading = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-heading", display: "swap" });

const site = siteConfig();

export const metadata: Metadata = {
  metadataBase: marketingUrl(site.url),
  title: "StudyNest",
  description: "Search. Match. Move In. Student rooms with checked hosts across Australia. Launching 2027.",
  robots: site.indexable ? undefined : { index: false, follow: false },
  openGraph: { siteName: "StudyNest", locale: "en_AU", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // suppressHydrationWarning: the theme and display scripts may set data-* before React loads.
    <html lang="en-AU" className={`h-full antialiased ${body.variable} ${heading.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT + DISPLAY_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        {children}
        <Suspense fallback={null}>
          <ChatLauncher />
        </Suspense>
        <Suspense fallback={null}>
          <AnalyticsBeacon />
        </Suspense>
      </body>
    </html>
  );
}
