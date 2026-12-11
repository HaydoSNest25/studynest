// Sends every server error to our own error log (D-038). It must never throw or slow a
// page down noticeably, so failures here are swallowed after a console line.
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return;
  try {
    const [{ getDb }, { recordError }] = await Promise.all([import("@/db"), import("@/modules/monitoring/errors")]);
    await recordError(getDb(), { error, path: request.path, kind: context.routeType });
  } catch (failure) {
    console.error("Error log not saved:", failure instanceof Error ? failure.message : "unknown");
  }
};
