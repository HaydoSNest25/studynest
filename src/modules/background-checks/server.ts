import { parseEnv } from "@/lib/env";
import { nccClient } from "./ncc";

/** The National Crime Check client, or null when its keys aren't set (staff record checks by hand). */
export const nccFromEnv = () => nccClient(parseEnv(process.env));
