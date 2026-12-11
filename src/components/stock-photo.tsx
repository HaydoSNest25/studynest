// A stock photo with its required credit. Plain <img> because Unsplash serves the
// sizes itself (Next's image optimiser would copy the photo, which their terms don't want).
import { photoSrcSet, photoUrl, withUtm, type StockPhoto as Photo } from "@/lib/photos";

export function StockPhoto({ photo, sizes, className = "", priority = false }: { photo: Photo; sizes: string; className?: string; priority?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photoUrl(photo, 1200)}
      srcSet={photoSrcSet(photo)}
      sizes={sizes}
      alt={photo.alt}
      width={photo.width}
      height={photo.height}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={`object-cover ${className}`}
    />
  );
}

/** "Photos by A, B on Unsplash" with links, as Unsplash asks. */
export function PhotoCredits({ photos }: { photos: Photo[] }) {
  const unique = photos.filter((p, i) => photos.findIndex((q) => q.by === p.by) === i);
  return (
    <p className="text-xs text-zinc-600">
      Photos by{" "}
      {unique.map((p, i) => (
        <span key={p.by}>
          {i > 0 && (i === unique.length - 1 ? " and " : ", ")}
          <a href={withUtm(p.profile)} className="underline hover:text-brand-700" rel="noopener noreferrer" target="_blank">{p.by}</a>
        </span>
      ))}{" "}
      on <a href={withUtm("https://unsplash.com/")} className="underline hover:text-brand-700" rel="noopener noreferrer" target="_blank">Unsplash</a>.
    </p>
  );
}
