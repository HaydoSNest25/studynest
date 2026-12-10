// Database schema. Changes here must be followed by `pnpm db:generate`, which writes
// a versioned SQL migration to db/migrations. Never edit an applied migration.
import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const userStatus = pgEnum("user_status", ["active", "suspended", "closed"]);

// Core account. Column set is compatible with Better Auth (milestone 3), which adds
// its own session/account/verification tables alongside.
export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    status: userStatus("status").notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Case-insensitive uniqueness: Jo@x.com and jo@x.com are the same person.
    uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
    check("users_email_format", sql`${t.email} ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`),
  ],
);

export const role = pgEnum("role", ["student", "host", "staff", "admin"]);

// A person can hold several roles (e.g. a staff member who is also a host).
export const userRoles = pgTable(
  "user_roles",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: role("role").notNull(),
    grantedAt: createdAt(),
    grantedBy: text("granted_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
);

// Minimal personal details. Sensitive records (identity documents, wellbeing,
// incidents) go in separate, access-controlled tables in later phases.
export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  givenName: text("given_name"),
  familyName: text("family_name"),
  phone: text("phone"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Append-only record of significant actions. Updates and deletes are blocked by a
// database trigger (see the custom migration), not just by application code.
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>(),
  },
  (t) => [
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
    index("audit_log_actor_idx").on(t.actorUserId),
    index("audit_log_occurred_idx").on(t.occurredAt),
  ],
);

export const commercialSettingKey = pgEnum("commercial_setting_key", [
  "management_fee_bps",
  "gst_rate_bps",
]);

// Versioned commercial rules. A change is a NEW row with a later effective_from;
// history is never rewritten (enforced by trigger). Values are basis points.
export const commercialSettings = pgTable(
  "commercial_settings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    key: commercialSettingKey("key").notNull(),
    valueBps: integer("value_bps").notNull(),
    effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("commercial_settings_key_effective_uq").on(t.key, t.effectiveFrom),
    check("commercial_settings_value_range", sql`${t.valueBps} between 0 and 10000`),
    check("commercial_settings_reason_present", sql`length(trim(${t.reason})) > 0`),
  ],
);
