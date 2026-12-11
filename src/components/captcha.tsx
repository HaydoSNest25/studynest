"use client";
// The "I'm a person" check (D-031), shown only when CAPTCHA keys are set. Cloudflare
// Turnstile usually passes people without a puzzle. Inside a form it adds a hidden
// "cf-turnstile-response" field with the answer. Answers work once, so forms change
// `attempt` after each try to get a fresh one.
import { useEffect, useRef } from "react";

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export const captchaSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | undefined;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = SCRIPT;
    tag.async = true;
    tag.onload = () => resolve();
    tag.onerror = () => {
      loading = undefined;
      reject(new Error("CAPTCHA script failed to load"));
    };
    document.head.appendChild(tag);
  });
  return loading;
}

export function Captcha({ action, attempt }: { action: string; /** Change this (any value) to get a fresh check after a try. */ attempt?: unknown }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!captchaSiteKey || !box.current) return;
    let id: string | undefined;
    let gone = false;
    loadScript()
      .then(() => {
        if (gone || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, { sitekey: captchaSiteKey, action, theme: "auto", size: "flexible" });
      })
      .catch(() => {});
    return () => {
      gone = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [action, attempt]);
  if (!captchaSiteKey) return null;
  return <div ref={box} className="mb-4 min-h-[65px]" />;
}
