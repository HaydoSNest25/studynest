// Page hero with a photo beside the words, used on the public pages so they feel
// lived-in rather than clinical. The photo tilts slightly on wide screens.
import type { ReactNode } from "react";
import { Container } from "@/components/ui";
import { StockPhoto } from "@/components/stock-photo";
import type { StockPhoto as Photo } from "@/lib/photos";

export function PhotoHero({ photo, children, accent = "brand" }: { photo: Photo; children: ReactNode; accent?: "brand" | "amber" }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 via-surface to-surface">
      <div aria-hidden className={`pointer-events-none absolute -right-24 -top-24 size-[26rem] rounded-full blur-3xl ${accent === "amber" ? "bg-amber-200/40" : "bg-brand-200/50"}`} />
      <Container className="relative grid grid-cols-1 items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0">{children}</div>
        <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
          <div className="aspect-[4/3] overflow-hidden rounded-[2rem] shadow-2xl shadow-brand-900/20 ring-1 ring-black/5 lg:-rotate-1">
            <StockPhoto photo={photo} sizes="(min-width: 1024px) 520px, 90vw" priority className="h-full w-full" />
          </div>
        </div>
      </Container>
    </section>
  );
}
