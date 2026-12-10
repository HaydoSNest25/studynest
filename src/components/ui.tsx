// Shared layout and content building blocks for the public site. Colours come
// from the brand-* palette in globals.css.
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function Container({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function Section({ tone = "plain", className = "", children, ...rest }: {
  tone?: "plain" | "tint" | "brand";
  className?: string;
  children: ReactNode;
} & ComponentProps<"section">) {
  const tones = { plain: "bg-surface", tint: "bg-brand-50", brand: "bg-brand-deep text-white" };
  return (
    <section {...rest} className={`${tones[tone]} py-16 sm:py-24 ${className}`}>
      <Container>{children}</Container>
    </section>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-sm font-semibold tracking-wide text-brand-700 uppercase">{children}</p>;
}

export function Heading({ level = 2, children, className = "" }: { level?: 1 | 2 | 3; children: ReactNode; className?: string }) {
  const Tag = `h${level}` as const;
  const sizes = {
    1: "text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.05]",
    2: "text-3xl sm:text-4xl font-bold tracking-tight",
    3: "text-xl font-bold tracking-tight",
  };
  return <Tag className={`${sizes[level]} text-balance ${className}`}>{children}</Tag>;
}

export function Lead({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`max-w-2xl text-lg leading-relaxed text-zinc-600 sm:text-xl ${className}`}>{children}</p>;
}

const buttonStyles = {
  primary:
    "bg-brand-600 text-white hover:bg-brand-hover focus-visible:outline-brand-600 shadow-sm",
  secondary:
    "bg-surface text-brand-700 ring-1 ring-inset ring-brand-200 hover:bg-brand-50 focus-visible:outline-brand-600",
  inverse: "bg-surface text-brand-800 hover:bg-brand-50 focus-visible:outline-white",
};

export function ButtonLink({ variant = "primary", className = "", ...props }: { variant?: keyof typeof buttonStyles } & ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      className={`inline-flex items-center justify-center rounded-full px-6 py-3 text-base font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 ${buttonStyles[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-zinc-200 bg-surface p-6 sm:p-8 ${className}`}>{children}</div>;
}

export function NumberedSteps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="grid gap-6 md:grid-cols-3">
      {steps.map((step, i) => (
        <li key={step.title} className="relative rounded-2xl border border-zinc-200 bg-surface p-6 sm:p-8">
          <span aria-hidden className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 font-bold text-white">
            {i + 1}
          </span>
          <h3 className="mb-2 text-lg font-bold tracking-tight">{step.title}</h3>
          <p className="leading-relaxed text-zinc-600">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}

export function CheckList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item} className="flex gap-3 leading-relaxed text-zinc-700">
          <svg aria-hidden viewBox="0 0 20 20" className="mt-1 h-5 w-5 flex-none fill-brand-600">
            <path d="M8.1 14.3 3.8 10l1.4-1.4 2.9 2.9 6.7-6.7 1.4 1.4z" />
          </svg>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}
