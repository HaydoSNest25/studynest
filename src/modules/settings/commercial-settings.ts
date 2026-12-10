import { and, desc, eq, lte } from "drizzle-orm";
import type { Database } from "@/db/client";
import { commercialSettings, commercialSettingKey } from "@/db/schema";
import type { BasisPoints } from "@/lib/money";

export type CommercialSettingKey = (typeof commercialSettingKey.enumValues)[number];

/**
 * Returns the value of a commercial setting in force at a given moment.
 * Past transactions must be priced with the rate that applied at the time,
 * so callers pass the relevant date rather than always using "now".
 */
export async function getCommercialSetting(
  db: Database,
  key: CommercialSettingKey,
  at: Date = new Date(),
): Promise<BasisPoints> {
  const [row] = await db
    .select({ valueBps: commercialSettings.valueBps })
    .from(commercialSettings)
    .where(and(eq(commercialSettings.key, key), lte(commercialSettings.effectiveFrom, at)))
    .orderBy(desc(commercialSettings.effectiveFrom))
    .limit(1);
  if (!row) throw new Error(`No ${key} setting is in force at ${at.toISOString()}`);
  return row.valueBps;
}

/**
 * Schedules a new value. Never edits history: it inserts a new version.
 * The admin screen (milestone 5) will require a staff user and record an audit entry.
 */
export async function scheduleCommercialSetting(
  db: Database,
  input: {
    key: CommercialSettingKey;
    valueBps: BasisPoints;
    effectiveFrom: Date;
    reason: string;
    createdBy?: string;
  },
): Promise<void> {
  await db.insert(commercialSettings).values(input);
}
