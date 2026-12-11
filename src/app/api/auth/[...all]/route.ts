// access: public on purpose (Better Auth handles sign-in, sign-up and sessions itself).
import { toNextJsHandler } from "better-auth/next-js";
import { getAuthSystem } from "@/modules/auth/server";

// All login endpoints (/api/auth/*) are served by Better Auth, which applies the
// rate limits and checks in src/modules/auth/auth.ts.
const handler = (request: Request) => getAuthSystem().auth.handler(request);

export const { GET, POST } = toNextJsHandler(handler);
