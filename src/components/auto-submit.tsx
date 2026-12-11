"use client";
// A select that applies itself when changed (e.g. Sort by). Without JavaScript the
// form's own button still works.
import type { ComponentProps } from "react";

export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
