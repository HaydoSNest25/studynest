// Database schema. Changes here must be followed by `pnpm db:generate`, which writes
// a versioned SQL migration to db/migrations. Never edit an applied migration.
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  type AnyPgColumn,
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
    // Set by Better Auth's two-factor plugin once an authenticator app is confirmed.
    twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
    // Which extra sign-in steps the person turned on besides an authenticator app (D-030).
    mfaEmail: boolean("mfa_email").notNull().default(false),
    mfaSms: boolean("mfa_sms").notNull().default(false),
    // Australian mobile in +61 form, set only after the person typed back a code we texted.
    phoneNumber: text("phone_number"),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    // Reminder emails (rent coming up, offer about to expire). Safety and account emails always go (D-035).
    emailReminders: boolean("email_reminders").notNull().default(true),
    // One account number per person (D-026), the same on their student and host sides,
    // used on receipts, invoices and by staff instead of email. "AC-" and 7 digits,
    // made by the database from a sequence scrambled so numbers don't reveal how
    // many accounts exist (unique because 7919 and 9,000,000 share no factors).
    accountNumber: text("account_number")
      .notNull()
      .default(sql`('AC-' || ((nextval('account_number_seq') * 7919 + 1000003) % 9000000 + 1000000)::text)`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_account_number_uq").on(t.accountNumber),
    check("users_account_number_format", sql`${t.accountNumber} ~ '^AC-[0-9]{7}$'`),
    // Case-insensitive uniqueness: Jo@x.com and jo@x.com are the same person.
    uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`),
    check("users_email_format", sql`${t.email} ~ '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'`),
  ],
);

// ---- Better Auth tables (milestone 3) ----
// Names and columns follow Better Auth's data model; see src/modules/auth/auth.ts.

// One row per signed-in device. The browser cookie holding the token is signed,
// httpOnly and (in production) secure; deleting the row signs that device out.
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// How a user signs in. providerId "credential" holds the password hash (scrypt);
// social logins, if ever added, get their own rows.
export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

// Short-lived tokens: email verification and password reset links.
export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// Authenticator-app secrets and backup codes, encrypted by Better Auth with
// BETTER_AUTH_SECRET before they reach the database.
export const twoFactors = pgTable(
  "two_factors",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (t) => [index("two_factors_user_idx").on(t.userId), index("two_factors_secret_idx").on(t.secret)],
);

// Sign-in attempt counters, kept in the database so limits hold across servers.
export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// "owner" (D-057) always comes with "admin": the owner alone can make or remove admins and owners.
export const role = pgEnum("role", ["student", "host", "staff", "admin", "owner"]);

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
// Optional, self-declared (D-055). Gender is never shown to anyone; it is only used to
// match people to homes that have chosen a same-gender household. Pronouns are shown.
export const genderIdentity = pgEnum("gender_identity", ["woman", "man", "non_binary", "self_described", "prefer_not"]);
export const householdGender = pgEnum("household_gender", ["anyone", "women", "women_non_binary", "men"]);

export const profiles = pgTable("profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  givenName: text("given_name"),
  familyName: text("family_name"),
  phone: text("phone"),
  gender: genderIdentity("gender"),
  genderDescribed: text("gender_described"),
  pronouns: text("pronouns"),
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

export const enquiryTopic = pgEnum("enquiry_topic", ["hosting", "student", "institution", "media", "other"]);
export const enquiryStatus = pgEnum("enquiry_status", ["new", "in_progress", "closed"]);

// Messages from the public contact form. Answered from the admin inbox (milestone 5).
export const enquiries = pgTable(
  "enquiries",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    topic: enquiryTopic("topic").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    town: text("town"),
    message: text("message").notNull(),
    status: enquiryStatus("status").notNull().default("new"),
    createdAt: createdAt(),
  },
  (t) => [
    index("enquiries_status_created_idx").on(t.status, t.createdAt),
    index("enquiries_email_created_idx").on(sql`lower(${t.email})`, t.createdAt),
    check("enquiries_message_length", sql`length(${t.message}) between 1 and 5000`),
    check("enquiries_name_length", sql`length(${t.name}) between 1 and 200`),
  ],
);

// ---- Hosts (Phase 2, milestone 7) ----

// Where a host's application is up to. Only staff move it past "submitted".
export const hostStatus = pgEnum("host_status", ["draft", "submitted", "changes_requested", "approved", "declined"]);
export const hostAuthority = pgEnum("host_authority", ["owner", "tenant_with_consent", "authorised_manager"]);
export const propertyType = pgEnum("property_type", ["house", "townhouse", "unit", "rural", "other"]);
// Who is hosting (D-062): a person in their own home, a tenant subletting with consent,
// or an organisation (boarding house, dedicated student accommodation, university
// housing, or another organisation such as a community housing provider).
export const hostKind = pgEnum("host_kind", ["private_host", "subletter", "boarding_house", "student_accommodation", "university", "organisation"]);

// One row per host: the onboarding answers, saved section by section. Columns stay
// null until answered. Nothing here identifies the host beyond what students will
// eventually need; identity documents are never stored (see identity_checks).
export const hostProfiles = pgTable(
  "host_profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    status: hostStatus("status").notNull().default("draft"),
    kind: hostKind("kind").notNull().default("private_host"),
    // For organisations: the name students see, and a room limit staff set after
    // checking registration (boarding houses). Null: the platform-wide limit.
    organisationName: text("organisation_name"),
    // Organisations prove who they are with their ABN and documents, not a personal photo ID (D-067).
    organisationAbn: text("organisation_abn"),
    roomLimit: integer("room_limit"),
    // About you (phone number lives in profiles, shared with other account types)
    town: text("town"),
    suburb: text("suburb"),
    postcode: text("postcode"),
    about: text("about"),
    // Profile photo students will see (private storage key). Shown only once staff approve it.
    photoKey: text("photo_key"),
    photoApprovedAt: timestamp("photo_approved_at", { withTimezone: true }),
    photoApprovedBy: text("photo_approved_by").references(() => users.id, { onDelete: "set null" }),
    // Your home and household
    propertyType: propertyType("property_type"),
    adultsInHome: integer("adults_in_home"),
    householdGender: householdGender("household_gender").notNull().default("anyone"),
    childrenInHome: integer("children_in_home"),
    petsInHome: text("pets_in_home"),
    smokingInHome: boolean("smoking_in_home"),
    // Permission to host
    authority: hostAuthority("authority"),
    authorityConfirmedAt: timestamp("authority_confirmed_at", { withTimezone: true }),
    // Safety
    smokeAlarmsWorking: boolean("smoke_alarms_working"),
    bedroomExitSafe: boolean("bedroom_exit_safe"),
    noKnownHazards: boolean("no_known_hazards"),
    insuranceChecked: boolean("insurance_checked"),
    safetyNotes: text("safety_notes"),
    // Review
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewNote: text("review_note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("host_profiles_status_idx").on(t.status, t.submittedAt),
    index("host_profiles_town_idx").on(t.town),
    check("host_profiles_people_range", sql`coalesce(${t.adultsInHome}, 1) between 1 and 20 and coalesce(${t.childrenInHome}, 0) between 0 and 20`),
    check("host_profiles_about_length", sql`length(coalesce(${t.about}, '')) <= 2000`),
    check("host_profiles_room_limit", sql`${t.roomLimit} is null or ${t.roomLimit} between 1 and 2000`),
    check("host_profiles_org_name", sql`length(coalesce(${t.organisationName}, '')) <= 120`),
    check("host_profiles_org_abn", sql`${t.organisationAbn} is null or ${t.organisationAbn} ~ '^[0-9]{11}$'`),
  ],
);

export const identityCheckMethod = pgEnum("identity_check_method", ["video_call", "in_person", "stripe_identity"]);
export const identityDocumentType = pgEnum("identity_document_type", ["driver_licence", "passport", "photo_card", "other_photo_id"]);

// A record that a staff member SAW someone's photo ID and it matched them. By
// design there is no column for document numbers or images: StudyNest never
// keeps copies of identity documents.
export const identityChecks = pgTable(
  "identity_checks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    method: identityCheckMethod("method").notNull(),
    // Null for Stripe Identity checks: we don't ask Stripe which document was used.
    documentType: identityDocumentType("document_type"),
    nameMatches: boolean("name_matches").notNull(),
    photoMatches: boolean("photo_matches").notNull(),
    checkedBy: text("checked_by").references(() => users.id, { onDelete: "set null" }),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note"),
  },
  (t) => [
    index("identity_checks_user_idx").on(t.userId, t.checkedAt),
    check("identity_checks_note_length", sql`length(coalesce(${t.note}, '')) <= 500`),
  ],
);

// ---- Proof of the right to host (D-016) ----

export const propertyProofType = pgEnum("property_proof_type", [
  "council_rates_notice",
  "title_search",
  "utility_bill",
  "bank_statement",
  "lease",
  "landlord_consent",
  "owner_authority",
  "business_registration",
  "organisation_authority",
]);
export const propertyProofStatus = pgEnum("property_proof_status", ["pending", "accepted", "rejected"]);

// A document a host uploaded to show they may host at their home (own it and live
// there, rent with the landlord's written OK, or manage it with the owner's written
// authority). Staff look at the file, record the outcome, and the file is then
// DELETED (storage_key cleared): we keep only what it was, the outcome, when and who.
export const propertyProofs = pgTable(
  "property_proofs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    documentType: propertyProofType("document_type").notNull(),
    status: propertyProofStatus("status").notNull().default("pending"),
    // Private storage key while waiting for staff; null once checked (file deleted).
    storageKey: text("storage_key"),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    fileDeletedAt: timestamp("file_deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("property_proofs_host_idx").on(t.hostId, t.uploadedAt),
    check("property_proofs_content_type", sql`${t.contentType} in ('application/pdf', 'image/jpeg', 'image/png')`),
    check("property_proofs_size", sql`${t.sizeBytes} between 1 and 4194304`),
    check("property_proofs_note_length", sql`length(coalesce(${t.reviewNote}, '')) <= 300`),
    // Checked means the file is gone; waiting means we still hold it.
    check(
      "property_proofs_file_lifecycle",
      sql`(${t.status} = 'pending' and ${t.storageKey} is not null and ${t.reviewedAt} is null) or (${t.status} <> 'pending' and ${t.storageKey} is null and ${t.reviewedAt} is not null)`,
    ),
  ],
);

// ---- Operating rules (milestone 8) ----

export const platformSettingKey = pgEnum("platform_setting_key", [
  "max_student_rooms_per_host",
  "gst_registered",
  "affordability_max_rent_percent",
  // Auto-approval of rooms (D-028): 1 = on, 0 = off; spot checks as a percentage of automatic approvals.
  "auto_approve_rooms",
  "auto_approve_spot_check_percent",
  // Student places per private host outside NSW (D-071). NSW uses max_student_rooms_per_host.
  "max_student_rooms_vic",
  "max_student_rooms_qld",
  "max_student_rooms_sa",
  "max_student_rooms_wa",
  "max_student_rooms_tas",
  "max_student_rooms_act",
  "max_student_rooms_nt",
  // Cancellation and refund policy (D-072). Days, hours, weeks and percent as named.
  "cancel_cooling_off_hours",
  "cancel_cooling_off_min_days",
  "cancel_early_days",
  "cancel_late_days",
  "cancel_early_keep_percent",
  "cancel_mid_keep_weeks",
  "cancel_late_keep_weeks",
  // Staff refunds above this many dollars need a second staff member to approve.
  "refund_second_approval_dollars",
]);

// Versioned operating rules that aren't money, e.g. the most student rooms one host
// may offer (NSW: 5+ unrelated residents can make a home a registrable boarding
// house). Same pattern as commercial_settings: append-only, effective-dated.
export const platformSettings = pgTable(
  "platform_settings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    key: platformSettingKey("key").notNull(),
    value: integer("value").notNull(),
    effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("platform_settings_key_effective_uq").on(t.key, t.effectiveFrom),
    check("platform_settings_value_range", sql`${t.value} between 0 and 1000`),
    check("platform_settings_reason_present", sql`length(trim(${t.reason})) > 0`),
  ],
);

// ---- Listings (milestone 8) ----

export const listingStatus = pgEnum("listing_status", ["draft", "submitted", "changes_requested", "approved", "paused", "rejected", "archived"]);
// Room in the host's home: usually a lodger (outside the Residential Tenancies Act).
// Granny flat / self-contained: likely a full tenancy (bond, standard lease). See compliance notes.
// Boarding house room and student residence (dedicated student accommodation or
// university housing) added for organisation hosts (D-062).
export const accommodationType = pgEnum("accommodation_type", ["room_in_home", "granny_flat", "self_contained", "boarding_house_room", "student_residence"]);
// Structured access features (D-019): students say what they need, listings say what
// they offer, so search can filter and matching can explain. An assistance animal is
// not a pet and is never matched against "pets allowed".
export const accessFeature = pgEnum("access_feature", [
  "step_free",
  "wheelchair",
  "accessible_bathroom",
  "ground_floor",
  "hearing_vision",
  "assistance_animal",
]);
export const furnishing = pgEnum("furnishing", ["furnished", "partly_furnished", "unfurnished"]);
export const bathroomType = pgEnum("bathroom_type", ["ensuite", "private", "shared"]);
export const kitchenAccess = pgEnum("kitchen_access", ["full", "shared", "own_kitchen", "limited"]);
export const parkingType = pgEnum("parking_type", ["off_street", "street", "none"]);

export const listings = pgTable(
  "listings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: listingStatus("status").notNull().default("draft"),
    accommodationType: accommodationType("accommodation_type"),
    title: text("title"),
    description: text("description"),
    // Private: shared with a student only once a stay is agreed. Never on public pages.
    streetAddress: text("street_address"),
    suburb: text("suburb"),
    town: text("town"),
    postcode: text("postcode"),
    studentPlaces: integer("student_places").notNull().default(1),
    weeklyPriceCents: integer("weekly_price_cents"),
    billsIncluded: boolean("bills_included"),
    otherCharges: text("other_charges"),
    furnishing: furnishing("furnishing"),
    bathroom: bathroomType("bathroom"),
    kitchen: kitchenAccess("kitchen"),
    laundry: boolean("laundry"),
    internet: boolean("internet"),
    parking: parkingType("parking"),
    availableFrom: date("available_from", { mode: "string" }),
    availableTo: date("available_to", { mode: "string" }),
    minWeeks: integer("min_weeks"),
    maxWeeks: integer("max_weeks"),
    petsAllowed: boolean("pets_allowed"),
    smokingAllowed: boolean("smoking_allowed"),
    houseRules: text("house_rules"),
    // Structured house rules (D-052). Times are "HH:MM", 24-hour. Curfew only for rooms in the host's home.
    quietFrom: text("quiet_from"),
    quietTo: text("quiet_to"),
    guests: text("guests"),
    curfew: text("curfew"),
    accessibility: text("accessibility"),
    accessFeatures: accessFeature("access_features").array(),
    nearby: text("nearby"),
    // NSW short-term rental accommodation register number (PID-STRA-...), needed for
    // stays of 3 months or less and shown on the listing (D-022).
    straNumber: text("stra_number"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewNote: text("review_note"),
    // Where the address is on the map (from Google Geocoding). Staff see the exact
    // point; students only ever get an approximate area (see modules/maps).
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    geocodedAddress: text("geocoded_address"),
    geocodedAt: timestamp("geocoded_at", { withTimezone: true }),
    // Last time staff approved it or the host confirmed it's still accurate (yearly check).
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    // Approved by the system because every check passed (D-028). Some are picked for a staff spot check.
    autoApprovedAt: timestamp("auto_approved_at", { withTimezone: true }),
    spotCheckPending: boolean("spot_check_pending").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("listings_host_idx").on(t.hostId),
    check("listings_guests_values", sql`${t.guests} is null or ${t.guests} in ('none', 'daytime', 'overnight_notice', 'overnight_ok')`),
    check("listings_times_format", sql`coalesce(${t.quietFrom}, '00:00') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and coalesce(${t.quietTo}, '00:00') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and coalesce(${t.curfew}, '00:00') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("listings_curfew_lodgers_only", sql`${t.curfew} is null or ${t.accommodationType} = 'room_in_home'`),
    index("listings_status_idx").on(t.status, t.submittedAt),
    index("listings_town_idx").on(t.town),
    check("listings_places_range", sql`${t.studentPlaces} between 1 and 10`),
    check("listings_price_range", sql`${t.weeklyPriceCents} is null or ${t.weeklyPriceCents} between 5000 and 200000`),
    check("listings_weeks_range", sql`(${t.minWeeks} is null or ${t.minWeeks} between 1 and 104) and (${t.maxWeeks} is null or ${t.maxWeeks} between 1 and 104)`),
    check("listings_description_length", sql`length(coalesce(${t.description}, '')) <= 4000`),
    // Format is checked per state in code (NSW PID-STRA-..., WA register number; D-039).
    check("listings_stra_format", sql`${t.straNumber} is null or ${t.straNumber} ~ '^[A-Z0-9][A-Z0-9-]{3,39}$'`),
  ],
);

// ---- Listing photos (milestone 9) ----

// The image itself lives in private file storage (Vercel Blob now, S3 at launch)
// under storage_key; it's only ever served through our own access check.
export const listingPhotos = pgTable(
  "listing_photos",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull().unique(),
    contentType: text("content_type").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    position: integer("position").notNull().default(0),
    // Fingerprint of the stored image, to spot the same photo used by different hosts (D-028).
    sha256: text("sha256"),
    createdAt: createdAt(),
  },
  (t) => [
    index("listing_photos_listing_idx").on(t.listingId, t.position),
    index("listing_photos_sha_idx").on(t.sha256),
    check("listing_photos_size", sql`${t.bytes} between 1 and 5000000`),
  ],
);

// ---- Host payouts (milestone 10) ----

// Each approved host connects their OWN Stripe account (D-010): rent is charged on
// it directly, the host pays the card fee, and StudyNest's fee is taken as an
// application fee on the way through. We store only the account id and the
// status flags Stripe reports; bank and identity details stay with Stripe.
// TEST MODE ONLY until a lawyer confirms the licence position: the check below
// means going live needs a deliberate migration, not just a new key.
export const hostPayoutAccounts = pgTable(
  "host_payout_accounts",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    stripeAccountId: text("stripe_account_id").notNull(),
    livemode: boolean("livemode").notNull().default(false),
    detailsSubmitted: boolean("details_submitted").notNull().default(false),
    chargesEnabled: boolean("charges_enabled").notNull().default(false),
    payoutsEnabled: boolean("payouts_enabled").notNull().default(false),
    // How many pieces of information Stripe still needs right now (0 = none).
    requirementsDue: integer("requirements_due").notNull().default(0),
    statusCheckedAt: timestamp("status_checked_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("host_payout_accounts_stripe_uq").on(t.stripeAccountId),
    check("host_payout_accounts_test_mode_only", sql`${t.livemode} = false`),
    check("host_payout_accounts_stripe_id_format", sql`${t.stripeAccountId} ~ '^acct_[A-Za-z0-9]+$'`),
  ],
);

// ---- Host photo ID with Stripe Identity (milestone 12, D-011) ----

export const identitySessionStatus = pgEnum("identity_session_status", ["requires_input", "processing", "verified", "canceled"]);

// The host's latest Stripe Identity session. Only yes/no answers are kept: whether
// the name on the ID matched the account and whether they're 18 or over. The ID
// itself, its number, the selfie and the date of birth stay with Stripe.
export const hostIdentitySessions = pgTable(
  "host_identity_sessions",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    stripeSessionId: text("stripe_session_id").notNull(),
    livemode: boolean("livemode").notNull().default(false),
    status: identitySessionStatus("status").notNull().default("requires_input"),
    lastErrorCode: text("last_error_code"),
    nameMatches: boolean("name_matches"),
    adult: boolean("adult"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("host_identity_sessions_stripe_uq").on(t.stripeSessionId),
    check("host_identity_sessions_test_mode_only", sql`${t.livemode} = false`),
    check("host_identity_sessions_id_format", sql`${t.stripeSessionId} ~ '^vs_[A-Za-z0-9]+$'`),
  ],
);

// ---- Messaging (milestone 13) ----

// "support": a host (later also a student) talking to the StudyNest team.
// "enquiry": a student asking a host about a listing (opens with Phase 3).
export const conversationKind = pgEnum("conversation_kind", ["support", "enquiry"]);
export const conversationStatus = pgEnum("conversation_status", ["open", "closed"]);

export const conversations = pgTable(
  "conversations",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: conversationKind("kind").notNull(),
    status: conversationStatus("status").notNull().default("open"),
    // The member who isn't staff: the host for support threads and enquiries.
    hostId: text("host_id").references(() => users.id, { onDelete: "cascade" }),
    studentId: text("student_id").references(() => users.id, { onDelete: "cascade" }),
    listingId: bigint("listing_id", { mode: "number" }).references(() => listings.id, { onDelete: "set null" }),
    subject: text("subject").notNull(),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    // Live chat (D-073): how the member rated the help they got, after ending the chat.
    rating: text("rating"),
    createdAt: createdAt(),
  },
  (t) => [
    check("conversations_rating", sql`${t.rating} is null or ${t.rating} in ('good', 'bad')`),
    index("conversations_host_idx").on(t.hostId, t.lastMessageAt),
    index("conversations_student_idx").on(t.studentId, t.lastMessageAt),
    index("conversations_kind_status_idx").on(t.kind, t.status, t.lastMessageAt),
    check("conversations_subject_length", sql`length(${t.subject}) between 1 and 120`),
    check("conversations_has_member", sql`${t.hostId} is not null or ${t.studentId} is not null`),
    check("conversations_enquiry_parties", sql`${t.kind} <> 'enquiry' or (${t.hostId} is not null and ${t.studentId} is not null)`),
  ],
);

// Messages are stored as sent, after contact details were masked where the rules
// require it (the unmasked text is never saved). Staff can hide a message that
// breaks the rules; it stays in the database for the record.
export const messages = pgTable(
  "messages",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: text("sender_id").references(() => users.id, { onDelete: "set null" }),
    // True when the sender wrote as the StudyNest team.
    fromStaff: boolean("from_staff").notNull().default(false),
    body: text("body").notNull(),
    masked: boolean("masked").notNull().default(false),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenBy: text("hidden_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("messages_conversation_idx").on(t.conversationId, t.id),
    index("messages_sender_created_idx").on(t.senderId, t.createdAt),
    check("messages_body_length", sql`length(${t.body}) between 1 and 4000`),
  ],
);

// How far each person has read, for unread counts. The team shares one marker
// per conversation (user_id null), so any staff member reading clears it.
export const conversationReads = pgTable(
  "conversation_reads",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    lastReadMessageId: bigint("last_read_message_id", { mode: "number" }).notNull(),
  },
  (t) => [uniqueIndex("conversation_reads_uq").on(t.conversationId, sql`coalesce(${t.userId}, '')`)],
);

export const reportStatus = pgEnum("report_status", ["open", "resolved"]);

export const messageReports = pgTable(
  "message_reports",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    messageId: bigint("message_id", { mode: "number" })
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason").notNull(),
    status: reportStatus("status").notNull().default("open"),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("message_reports_status_idx").on(t.status, t.createdAt),
    uniqueIndex("message_reports_once_uq").on(t.messageId, t.reporterId),
    check("message_reports_reason_length", sql`length(${t.reason}) between 1 and 1000`),
  ],
);

// ---- Background (police) checks, milestone 15 ----
// Provider-agnostic: "manual" means staff saw a current National Police Check
// certificate. We keep the outcome and dates only, never the certificate or its
// details. A provider integration (e.g. National Crime Check) adds rows with its
// own reference later.
export const backgroundCheckProvider = pgEnum("background_check_provider", ["manual", "national_crime_check"]);
export const backgroundCheckStatus = pgEnum("background_check_status", ["requested", "in_progress", "clear", "needs_review", "withdrawn"]);

export const hostBackgroundChecks = pgTable(
  "host_background_checks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // The host or another adult who lives in the home.
    subjectName: text("subject_name").notNull(),
    subjectIsHost: boolean("subject_is_host").notNull(),
    provider: backgroundCheckProvider("provider").notNull(),
    // The provider's own id for the check; never a certificate number.
    externalRef: text("external_ref"),
    // National Crime Check (D-076): the link where the person fills in their details,
    // NCC's latest status word, and when NCC said the result was ready for staff to read.
    inviteUrl: text("invite_url"),
    providerStatus: text("provider_status"),
    resultReadyAt: timestamp("result_ready_at", { withTimezone: true }),
    status: backgroundCheckStatus("status").notNull(),
    checkedOn: date("checked_on", { mode: "string" }),
    expiresOn: date("expires_on", { mode: "string" }),
    note: text("note"),
    recordedBy: text("recorded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("host_background_checks_host_idx").on(t.hostId),
    uniqueIndex("host_background_checks_external_uq").on(t.provider, t.externalRef).where(sql`${t.externalRef} is not null`),
    check("host_background_checks_provider_status", sql`length(coalesce(${t.providerStatus}, '')) <= 60`),
    check("host_background_checks_name_length", sql`length(${t.subjectName}) between 2 and 120`),
    check("host_background_checks_note_length", sql`${t.note} is null or length(${t.note}) <= 500`),
    check("host_background_checks_dates", sql`${t.status} <> 'clear' or (${t.checkedOn} is not null and ${t.expiresOn} > ${t.checkedOn})`),
  ],
);

// ---- Money ledger (milestone 17b) ----

// Every amount of money between StudyNest and a host, in integer cents, from the
// host's point of view. Append-only (database trigger): a mistake is fixed with a
// "correction" entry that cancels the original, never by editing it. Each entry
// has its own document number, which is what appears on the host's receipt.
// Rent and the management fee arrive with bookings (Phase 3); police check fees
// and refunds are recorded by staff now.
export const ledgerEntryKind = pgEnum("ledger_entry_kind", [
  "rent_received",
  "management_fee",
  "police_check_fee",
  "police_check_refund",
  "correction",
  // Rent handed back to a student, and the StudyNest fee refunded with it (D-072).
  "rent_refunded",
  "management_fee_refunded",
]);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    // Financial records must outlive a closed account (tax records are kept 5 years).
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: ledgerEntryKind("kind").notNull(),
    amountCents: integer("amount_cents").notNull(),
    // GST included in the amount. Zero while StudyNest isn't registered for GST.
    gstCents: integer("gst_cents").notNull().default(0),
    description: text("description").notNull(),
    occurredOn: date("occurred_on", { mode: "string" }).notNull(),
    paymentMethod: text("payment_method"),
    documentNumber: text("document_number")
      .notNull()
      .default(sql`('SN-' || lpad(nextval('ledger_document_seq')::text, 6, '0'))`),
    // A correction points at the entry it cancels; a refund at the fee it refunds.
    reversesEntryId: bigint("reverses_entry_id", { mode: "number" }).references((): AnyPgColumn => ledgerEntries.id),
    refundsEntryId: bigint("refunds_entry_id", { mode: "number" }).references((): AnyPgColumn => ledgerEntries.id),
    // Phase 3: the booking and Stripe object this came from (for idempotent imports).
    bookingRef: text("booking_ref"),
    stripeObjectId: text("stripe_object_id"),
    recordedBy: text("recorded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("ledger_entries_host_idx").on(t.hostId, t.occurredOn),
    uniqueIndex("ledger_entries_document_uq").on(t.documentNumber),
    uniqueIndex("ledger_entries_stripe_uq").on(t.stripeObjectId),
    uniqueIndex("ledger_entries_reverses_uq").on(t.reversesEntryId),
    index("ledger_entries_refunds_idx").on(t.refundsEntryId),
    check("ledger_entries_amount_positive", sql`${t.amountCents} > 0`),
    check("ledger_entries_gst_range", sql`${t.gstCents} >= 0 and ${t.gstCents} <= ${t.amountCents}`),
    check("ledger_entries_description_length", sql`length(${t.description}) between 2 and 200`),
    check("ledger_entries_method_length", sql`${t.paymentMethod} is null or length(${t.paymentMethod}) <= 60`),
    check("ledger_entries_correction_link", sql`(${t.kind} = 'correction') = (${t.reversesEntryId} is not null)`),
    // Compared as text so the migration that added the refund kinds can create it.
    check("ledger_entries_refund_link", sql`(${t.kind}::text in ('police_check_refund', 'rent_refunded', 'management_fee_refunded')) = (${t.refundsEntryId} is not null)`),
  ],
);

// ---- Students (Phase 3, milestone 18) ----

// Places students study, added by staff and located once with Google Geocoding,
// so search and matching can show travel distance. Never typed in by students.
export const campuses = pgTable(
  "campuses",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    name: text("name").notNull(),
    institution: text("institution").notNull(),
    town: text("town").notNull(),
    address: text("address").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    active: boolean("active").notNull().default(true),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("campuses_name_uq").on(t.institution, t.name),
    check("campuses_text_length", sql`length(${t.name}) between 2 and 120 and length(${t.institution}) between 2 and 120 and length(${t.address}) between 5 and 200 and length(${t.town}) between 2 and 80`),
  ],
);

export const studyType = pgEnum("study_type", ["university", "tafe", "college", "placement", "other"]);
export const dailyRhythm = pgEnum("daily_rhythm", ["early", "late", "mixed"]);
export const homeVibe = pgEnum("home_vibe", ["quiet", "social", "either"]);

// A student's profile. Kept to what a host needs to decide and what matching uses;
// NSW's coming rental-application limits (expected 2027) rule out photos, social
// media and information about children, so none of those are collected.
export const studentProfiles = pgTable(
  "student_profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    about: text("about"),
    adultConfirmedAt: timestamp("adult_confirmed_at", { withTimezone: true }),
    studyType: studyType("study_type"),
    campusId: bigint("campus_id", { mode: "number" }).references(() => campuses.id, { onDelete: "set null" }),
    institution: text("institution"),
    course: text("course"),
    studyStartsOn: date("study_starts_on", { mode: "string" }),
    studyEndsOn: date("study_ends_on", { mode: "string" }),
    preferredTown: text("preferred_town"),
    budgetMaxCents: integer("budget_max_cents"),
    moveInFrom: date("move_in_from", { mode: "string" }),
    stayWeeks: integer("stay_weeks"),
    accommodationTypes: accommodationType("accommodation_types").array(),
    needsParking: boolean("needs_parking"),
    needsPrivateBathroom: boolean("needs_private_bathroom"),
    needsFurnished: boolean("needs_furnished"),
    smokes: boolean("smokes"),
    pet: text("pet"),
    rhythm: dailyRhythm("rhythm"),
    vibe: homeVibe("vibe"),
    accessibilityNeeds: text("accessibility_needs"),
    accessNeeds: accessFeature("access_needs").array(),
    emergencyName: text("emergency_name"),
    emergencyPhone: text("emergency_phone"),
    emergencyRelationship: text("emergency_relationship"),
    // Profile photo (private storage key, D-032). Hosts see it only once a booking exists.
    photoKey: text("photo_key"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("student_profiles_budget_range", sql`${t.budgetMaxCents} is null or ${t.budgetMaxCents} between 5000 and 200000`),
    check("student_profiles_weeks_range", sql`${t.stayWeeks} is null or ${t.stayWeeks} between 1 and 104`),
    check("student_profiles_text_length", sql`length(coalesce(${t.about}, '')) <= 2000 and length(coalesce(${t.accessibilityNeeds}, '')) <= 500 and length(coalesce(${t.pet}, '')) <= 200`),
  ],
);

// Rooms a student has saved to come back to (milestone 19).
export const savedListings = pgTable(
  "saved_listings",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.listingId] })],
);

// ---- Student verification (D-019) ----

export const studentVerificationMethod = pgEnum("student_verification_method", ["institution_email", "document"]);
export const studentDocumentType = pgEnum("student_document_type", ["enrolment_letter", "confirmation_of_enrolment", "student_id_card", "placement_letter"]);
export const studentVerificationStatus = pgEnum("student_verification_status", ["pending", "verified", "rejected"]);

// Proof a person is a student: a code sent to their institution email (.edu.au), or a
// document staff look at. Like every document we check, the FILE IS DELETED once staff
// record the outcome; we keep only the type, outcome, date and who checked. A
// verification lasts 12 months (expires_at), then the student proves it again.
export const studentVerifications = pgTable(
  "student_verifications",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    method: studentVerificationMethod("method").notNull(),
    status: studentVerificationStatus("status").notNull().default("pending"),
    // Institution email method: the address, a hash of the 6-digit code, its expiry and tries.
    institutionEmail: text("institution_email"),
    codeHash: text("code_hash"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    // Document method: what it was and, until checked, where the file is.
    documentType: studentDocumentType("document_type"),
    storageKey: text("storage_key"),
    contentType: text("content_type"),
    sizeBytes: integer("size_bytes"),
    createdAt: createdAt(),
    reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    fileDeletedAt: timestamp("file_deleted_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (t) => [
    index("student_verifications_user_idx").on(t.userId, t.createdAt),
    index("student_verifications_pending_idx").on(t.status, t.method),
    check("student_verifications_note_length", sql`length(coalesce(${t.reviewNote}, '')) <= 300`),
    check("student_verifications_attempts", sql`${t.attempts} between 0 and 10`),
    check(
      "student_verifications_method_fields",
      sql`(${t.method} = 'institution_email' and ${t.institutionEmail} is not null and ${t.documentType} is null and ${t.storageKey} is null)
        or (${t.method} = 'document' and ${t.documentType} is not null and ${t.institutionEmail} is null and ${t.contentType} in ('application/pdf', 'image/jpeg', 'image/png') and ${t.sizeBytes} between 1 and 4194304)`,
    ),
    // A document waiting for staff still has its file; once checked, the file is gone.
    check(
      "student_verifications_file_lifecycle",
      sql`${t.method} <> 'document' or (${t.status} = 'pending' and ${t.storageKey} is not null) or (${t.status} <> 'pending' and ${t.storageKey} is null and ${t.reviewedAt} is not null)`,
    ),
    check("student_verifications_verified", sql`${t.status} <> 'verified' or (${t.verifiedAt} is not null and ${t.expiresAt} is not null)`),
  ],
);

// ---- Applications and affordability (milestone 21, D-020) ----

export const applicationStatus = pgEnum("application_status", ["submitted", "shortlisted", "declined", "withdrawn", "offered", "accepted"]);

// A student asking to stay in a room. Only what a host needs: dates, a short note and
// the student's profile. Never photos, social media or anything about children (NSW
// rental application limits). One open application per student per room.
export const applications = pgTable(
  "applications",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: bigint("conversation_id", { mode: "number" }).references(() => conversations.id, { onDelete: "set null" }),
    status: applicationStatus("status").notNull().default("submitted"),
    moveInOn: date("move_in_on", { mode: "string" }).notNull(),
    weeks: integer("weeks").notNull(),
    message: text("message").notNull(),
    // What the room cost when they applied, so the affordability badge compares like with like.
    weeklyPriceCents: integer("weekly_price_cents").notNull(),
    declineReason: text("decline_reason"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("applications_listing_idx").on(t.listingId, t.createdAt),
    index("applications_student_idx").on(t.studentId, t.createdAt),
    uniqueIndex("applications_one_open_uq").on(t.listingId, t.studentId).where(sql`${t.status} in ('submitted', 'shortlisted')`),
    check("applications_weeks_range", sql`${t.weeks} between 1 and 104`),
    check("applications_text_length", sql`length(${t.message}) between 20 and 2000 and length(coalesce(${t.declineReason}, '')) <= 300`),
    check("applications_price_positive", sql`${t.weeklyPriceCents} > 0`),
  ],
);

export const incomeDocumentType = pgEnum("income_document_type", [
  "payslip",
  "bank_statement",
  "centrelink_statement",
  "scholarship_letter",
  "employment_letter",
  "family_support_letter",
  "savings_statement",
  "other",
]);
export const incomeDocumentStatus = pgEnum("income_document_status", ["pending", "checked"]);

// Proof of income a student uploads for staff (D-020). Staff look, record the result
// in an assessment, and the FILE IS DELETED. Hosts never see these documents.
export const incomeDocuments = pgTable(
  "income_documents",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    studentId: text("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    documentType: incomeDocumentType("document_type").notNull(),
    status: incomeDocumentStatus("status").notNull().default("pending"),
    storageKey: text("storage_key"),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
    checkedBy: text("checked_by").references(() => users.id, { onDelete: "set null" }),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    fileDeletedAt: timestamp("file_deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("income_documents_student_idx").on(t.studentId, t.uploadedAt),
    check("income_documents_content_type", sql`${t.contentType} in ('application/pdf', 'image/jpeg', 'image/png')`),
    check("income_documents_size", sql`${t.sizeBytes} between 1 and 4194304`),
    check(
      "income_documents_file_lifecycle",
      sql`(${t.status} = 'pending' and ${t.storageKey} is not null and ${t.checkedAt} is null) or (${t.status} = 'checked' and ${t.storageKey} is null and ${t.checkedAt} is not null)`,
    ),
  ],
);

export const incomeCategory = pgEnum("income_category", ["wages", "centrelink", "scholarship", "family_support", "other_income"]);
export const incomeFrequency = pgEnum("income_frequency", ["weekly", "fortnightly", "monthly", "yearly"]);

// Staff's affordability working (D-020), kept as a record: append-only, the latest
// one in date wins. Amounts in cents. Hosts see only "Rent covered" or "Rent is a
// stretch", worked out from this against the room's rent.
export const affordabilityAssessments = pgTable(
  "affordability_assessments",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    studentId: text("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assessedBy: text("assessed_by").references(() => users.id, { onDelete: "set null" }),
    weeklyIncomeCents: integer("weekly_income_cents").notNull(),
    savingsCents: integer("savings_cents").notNull().default(0),
    guarantorCents: integer("guarantor_cents").notNull().default(0),
    // The rule in force when staff did the working, kept with it.
    maxRentPercent: integer("max_rent_percent").notNull(),
    note: text("note"),
    validUntil: date("valid_until", { mode: "string" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("affordability_student_idx").on(t.studentId, t.createdAt),
    check("affordability_amounts", sql`${t.weeklyIncomeCents} >= 0 and ${t.savingsCents} >= 0 and ${t.guarantorCents} >= 0`),
    check("affordability_percent", sql`${t.maxRentPercent} between 1 and 100`),
    check("affordability_note_length", sql`length(coalesce(${t.note}, '')) <= 500`),
  ],
);

export const affordabilityLines = pgTable(
  "affordability_lines",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    assessmentId: bigint("assessment_id", { mode: "number" })
      .notNull()
      .references(() => affordabilityAssessments.id, { onDelete: "cascade" }),
    category: incomeCategory("category").notNull(),
    description: text("description"),
    amountCents: integer("amount_cents").notNull(),
    frequency: incomeFrequency("frequency").notNull(),
    weeklyCents: integer("weekly_cents").notNull(),
  },
  (t) => [
    index("affordability_lines_assessment_idx").on(t.assessmentId),
    check("affordability_lines_amounts", sql`${t.amountCents} > 0 and ${t.weeklyCents} >= 0`),
    check("affordability_lines_description", sql`length(coalesce(${t.description}, '')) <= 80`),
  ],
);

// ---- Offers and agreements (milestone 22, D-021) ----

// lodger: a room in the host's home. tenancy: granny flats and self-contained places
// (residential tenancy law). occupancy: boarding houses and student residences (D-075).
export const agreementKind = pgEnum("agreement_kind", ["lodger", "tenancy", "occupancy"]);
export const templateStatus = pgEnum("agreement_template_status", ["draft_not_final", "lawyer_approved"]);

// Which agreement wording is in use. The wording itself lives in the code
// (src/modules/agreements/templates), reviewed in git; this row records whether a
// lawyer has approved that version. Until then every agreement made from it is
// marked DRAFT and is for testing only (Hayden, 10 Dec 2026).
export const agreementTemplates = pgTable(
  "agreement_templates",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: agreementKind("kind").notNull(),
    version: integer("version").notNull(),
    status: templateStatus("status").notNull().default("draft_not_final"),
    active: boolean("active").notNull().default(true),
    approvedBy: text("approved_by").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvalNote: text("approval_note"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("agreement_templates_kind_version_uq").on(t.kind, t.version),
    check("agreement_templates_approval", sql`${t.status} = 'draft_not_final' or (${t.approvedAt} is not null and length(coalesce(${t.approvalNote}, '')) between 5 and 500)`),
  ],
);

export const agreementStatus = pgEnum("agreement_status", ["offered", "signed", "declined", "withdrawn", "expired"]);

// One offer per application. The host fills in the terms and signs when sending;
// the student reads and signs. The full text is frozen at the moment it is sent
// (body + SHA-256 hash), so both people sign exactly the same words.
export const agreements = pgTable(
  "agreements",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    applicationId: bigint("application_id", { mode: "number" })
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    studentId: text("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    templateId: bigint("template_id", { mode: "number" })
      .notNull()
      .references(() => agreementTemplates.id),
    // Copied from the template when sent, so later approval never changes an old agreement.
    draftTemplate: boolean("draft_template").notNull(),
    status: agreementStatus("status").notNull().default("offered"),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    weeklyRentCents: integer("weekly_rent_cents").notNull(),
    noticeWeeks: integer("notice_weeks").notNull(),
    // Bond (tenancy) or security deposit (occupancy) the host asked for, in cents (D-075).
    // StudyNest never holds it. Lodgers pay none.
    bondCents: integer("bond_cents").notNull().default(0),
    body: text("body").notNull(),
    bodySha256: text("body_sha256").notNull(),
    offeredAt: timestamp("offered_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("agreements_host_idx").on(t.hostId, t.createdAt),
    index("agreements_student_idx").on(t.studentId, t.createdAt),
    uniqueIndex("agreements_one_live_uq").on(t.applicationId).where(sql`${t.status} in ('offered', 'signed')`),
    check("agreements_dates", sql`${t.endsOn} > ${t.startsOn}`),
    check("agreements_rent_positive", sql`${t.weeklyRentCents} > 0`),
    check("agreements_notice", sql`${t.noticeWeeks} between 1 and 8`),
    check("agreements_hash", sql`length(${t.bodySha256}) = 64`),
    check("agreements_bond", sql`${t.bondCents} between 0 and ${t.weeklyRentCents} * 4`),
  ],
);

// An organisation's own occupancy terms (D-075), used inside StudyNest's occupancy
// agreement instead of StudyNest's draft terms. Each save is a new version, so a signed
// agreement always points at the words it was made from (they are also frozen in its body).
export const organisationTerms = pgTable(
  "organisation_terms",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    body: text("body").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("organisation_terms_host_version_uq").on(t.hostId, t.version),
    uniqueIndex("organisation_terms_one_active_uq").on(t.hostId).where(sql`${t.active}`),
    check("organisation_terms_length", sql`length(${t.body}) between 200 and 40000`),
  ],
);

export const signerRole = pgEnum("signer_role", ["host", "student"]);

// An electronic signature: who, the full name they typed, that they ticked the
// consent statement, when, from where, and the hash of the exact text they signed.
// Append-only.
export const agreementSignatures = pgTable(
  "agreement_signatures",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    agreementId: bigint("agreement_id", { mode: "number" })
      .notNull()
      .references(() => agreements.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: signerRole("role").notNull(),
    typedName: text("typed_name").notNull(),
    consentText: text("consent_text").notNull(),
    bodySha256: text("body_sha256").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    signedAt: timestamp("signed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("agreement_signatures_one_per_role_uq").on(t.agreementId, t.role),
    check("agreement_signatures_name", sql`length(trim(${t.typedName})) between 2 and 120`),
    check("agreement_signatures_ua_length", sql`length(coalesce(${t.userAgent}, '')) <= 300`),
  ],
);

// ---- Bookings and rent (Phase 3, milestone 23, D-022) ----

// A booking starts when both people sign. Stays of 13 weeks or less (NSW short-term
// rental: 3 months or less) are paid in one payment up front; longer stays are paid
// week by week in advance. Money goes straight to the host's own Stripe account,
// with StudyNest's fee taken on the way (D-010). TEST MODE ONLY.
export const bookingStatus = pgEnum("booking_status", ["awaiting_payment", "confirmed", "completed", "cancelled"]);
export const paymentPlan = pgEnum("payment_plan", ["weekly", "upfront"]);
export const payerType = pgEnum("payer_type", ["student", "organisation"]);
export const paymentMethod = pgEnum("payment_method", ["card", "bank_transfer", "centrepay"]);
export const rentChargeStatus = pgEnum("rent_charge_status", ["due", "paid", "cancelled"]);

// Financial and short-term rental records are kept (3 years for STRA, 5 for tax), so
// people and agreements can't be deleted from under a booking.
export const bookings = pgTable(
  "bookings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    agreementId: bigint("agreement_id", { mode: "number" })
      .notNull()
      .references(() => agreements.id, { onDelete: "restrict" }),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "restrict" }),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    studentId: text("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: bookingStatus("status").notNull().default("awaiting_payment"),
    startsOn: date("starts_on", { mode: "string" }).notNull(),
    endsOn: date("ends_on", { mode: "string" }).notNull(),
    weeks: integer("weeks").notNull(),
    weeklyRentCents: integer("weekly_rent_cents").notNull(),
    plan: paymentPlan("plan").notNull(),
    // Copied from the listing for short stays: the NSW STRA register number.
    straNumber: text("stra_number"),
    payer: payerType("payer").notNull().default("student"),
    payerName: text("payer_name"),
    // Anyone with this link can pay the rent (for example a university paying for a
    // placement). It shows the amount and the room's town only.
    payToken: text("pay_token").notNull(),
    // Notice to end early (weekly stays): who gave it, when, and the end date before it.
    noticeBy: signerRole("notice_by"),
    noticeAt: timestamp("notice_at", { withTimezone: true }),
    originalEndsOn: date("original_ends_on", { mode: "string" }),
    cancelledBy: text("cancelled_by").references(() => users.id, { onDelete: "set null" }),
    // Why a confirmed booking was cancelled (D-072), in the canceller's words.
    cancelReason: text("cancel_reason"),
    // A lower StudyNest fee agreed for this booking (D-024). Null: the fee setting in force at payment.
    feeBps: integer("fee_bps"),
    // How the student pays (D-024): card through Stripe, or bank transfer or Centrepay straight to the host.
    paymentMethod: paymentMethod("payment_method").notNull().default("card"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("bookings_agreement_uq").on(t.agreementId),
    uniqueIndex("bookings_pay_token_uq").on(t.payToken),
    index("bookings_host_idx").on(t.hostId, t.startsOn),
    index("bookings_student_idx").on(t.studentId, t.startsOn),
    check("bookings_dates", sql`${t.endsOn} > ${t.startsOn}`),
    check("bookings_weeks", sql`${t.weeks} between 1 and 104`),
    check("bookings_rent_positive", sql`${t.weeklyRentCents} > 0`),
    check("bookings_payer_name", sql`(${t.payer} = 'organisation') = (${t.payerName} is not null)`),
    check("bookings_fee_range", sql`${t.feeBps} is null or ${t.feeBps} between 0 and 10000`),
  ],
);

// Bonds and security deposits (D-075). StudyNest never holds the money: for a tenancy
// the student pays the state's bond authority (or the host, who must lodge it there);
// for occupancy agreements and in the NT the host holds it. We record what happened,
// remind the host to lodge it, and show both people the reference number.
export const bondStatus = pgEnum("bond_status", ["awaiting_payment", "paid_to_host", "lodged", "held_by_host", "released"]);

export const bookingBonds = pgTable(
  "booking_bonds",
  {
    bookingId: bigint("booking_id", { mode: "number" })
      .primaryKey()
      .references(() => bookings.id, { onDelete: "restrict" }),
    kind: agreementKind("kind").notNull(),
    // The state whose rules apply (AU state code).
    state: text("state").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: bondStatus("status").notNull().default("awaiting_payment"),
    paidOn: date("paid_on", { mode: "string" }),
    lodgeBy: date("lodge_by", { mode: "string" }),
    // The bond authority's own number for the bond (not a bank or ID number).
    lodgementRef: text("lodgement_ref"),
    lodgedOn: date("lodged_on", { mode: "string" }),
    releasedOn: date("released_on", { mode: "string" }),
    toStudentCents: integer("to_student_cents"),
    toHostCents: integer("to_host_cents"),
    releaseNote: text("release_note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("booking_bonds_status_idx").on(t.status, t.lodgeBy),
    check("booking_bonds_amount", sql`${t.amountCents} > 0`),
    check("booking_bonds_ref", sql`${t.lodgementRef} is null or length(${t.lodgementRef}) between 3 and 40`),
    check("booking_bonds_lodged", sql`${t.status}::text <> 'lodged' or (${t.lodgementRef} is not null and ${t.lodgedOn} is not null)`),
    check(
      "booking_bonds_released",
      sql`${t.status}::text <> 'released' or (${t.releasedOn} is not null and ${t.toStudentCents} >= 0 and ${t.toHostCents} >= 0 and ${t.toStudentCents} + ${t.toHostCents} = ${t.amountCents})`,
    ),
    check("booking_bonds_note", sql`length(coalesce(${t.releaseNote}, '')) <= 500`),
  ],
);

// Each amount the student owes: one for an upfront stay, one per week otherwise.
export const rentCharges = pgTable(
  "rent_charges",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" })
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    seq: integer("seq").notNull(),
    periodFrom: date("period_from", { mode: "string" }).notNull(),
    periodTo: date("period_to", { mode: "string" }).notNull(),
    weeks: integer("weeks").notNull(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: rentChargeStatus("status").notNull().default("due"),
    // The Stripe Checkout session last opened for it, and the payment once made.
    checkoutSessionId: text("checkout_session_id"),
    paymentIntentId: text("payment_intent_id"),
    feeCents: integer("fee_cents"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    // How it was paid, and for bank transfer or Centrepay: when the student said they
    // paid, and who confirmed receipt (the host, or staff).
    method: paymentMethod("method"),
    studentSaysPaidAt: timestamp("student_says_paid_at", { withTimezone: true }),
    confirmedBy: text("confirmed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("rent_charges_seq_uq").on(t.bookingId, t.seq),
    uniqueIndex("rent_charges_payment_uq").on(t.paymentIntentId),
    index("rent_charges_due_idx").on(t.status, t.dueOn),
    check("rent_charges_amount_positive", sql`${t.amountCents} > 0`),
    check("rent_charges_period", sql`${t.periodTo} > ${t.periodFrom}`),
    check("rent_charges_paid", sql`(${t.status} = 'paid') = (${t.paidAt} is not null and ${t.feeCents} is not null and ${t.method} is not null)`),
    check("rent_charges_card_has_payment", sql`${t.method} is distinct from 'card' or ${t.paymentIntentId} is not null`),
  ],
);

// ---- Refunds (D-072) ----

export const refundRule = pgEnum("refund_rule", ["cooling_off", "early", "mid", "late", "host_cancelled", "early_end", "staff"]);
export const refundStatus = pgEnum("refund_status", ["needs_approval", "processing", "awaiting_host", "done", "failed", "declined"]);

// Money handed back to a student, one row per rent payment it comes from. Card refunds
// go through the host's Stripe account; bank transfer and Centrepay refunds are paid by
// the host and confirmed here. Rows are never deleted.
export const bookingRefunds = pgTable(
  "booking_refunds",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" })
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    chargeId: bigint("charge_id", { mode: "number" })
      .notNull()
      .references(() => rentCharges.id, { onDelete: "restrict" }),
    amountCents: integer("amount_cents").notNull(),
    // The share of StudyNest's fee handed back with it.
    feeCents: integer("fee_cents").notNull(),
    rule: refundRule("rule").notNull(),
    reason: text("reason").notNull(),
    status: refundStatus("status").notNull(),
    requestedBy: text("requested_by").references(() => users.id, { onDelete: "set null" }),
    approvedBy: text("approved_by").references(() => users.id, { onDelete: "set null" }),
    stripeRefundId: text("stripe_refund_id"),
    failure: text("failure"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("booking_refunds_booking_idx").on(t.bookingId),
    index("booking_refunds_status_idx").on(t.status),
    uniqueIndex("booking_refunds_stripe_uq").on(t.stripeRefundId),
    check("booking_refunds_amount_positive", sql`${t.amountCents} > 0`),
    check("booking_refunds_fee_range", sql`${t.feeCents} >= 0 and ${t.feeCents} <= ${t.amountCents}`),
    check("booking_refunds_reason_length", sql`length(trim(${t.reason})) between 3 and 500`),
    check("booking_refunds_done", sql`(${t.status} = 'done') = (${t.doneAt} is not null)`),
  ],
);

// ---- Stays: notice, reviews and problems (Phase 3, milestone 24, D-023) ----

// After a stay, each side may review the other once. Reviews are hidden until both
// have written one or 14 days pass after the stay, so neither can reply in kind.
// Staff can hide a review that breaks the rules; it is never edited.
export const reviews = pgTable(
  "reviews",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" })
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    authorRole: signerRole("author_role").notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    subjectId: text("subject_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    listingId: bigint("listing_id", { mode: "number" })
      .notNull()
      .references(() => listings.id, { onDelete: "restrict" }),
    rating: integer("rating").notNull(),
    // Detailed ratings, 1-5 each (D-059): keys depend on who wrote it, see stays/review-aspects.ts.
    aspects: jsonb("aspects").$type<Record<string, number>>(),
    body: text("body").notNull(),
    publishAfter: timestamp("publish_after", { withTimezone: true }).notNull(),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenBy: text("hidden_by").references(() => users.id, { onDelete: "set null" }),
    hiddenReason: text("hidden_reason"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reviews_one_per_side_uq").on(t.bookingId, t.authorRole),
    index("reviews_subject_idx").on(t.subjectId, t.createdAt),
    index("reviews_listing_idx").on(t.listingId, t.createdAt),
    check("reviews_rating_range", sql`${t.rating} between 1 and 5`),
    check("reviews_body_length", sql`length(${t.body}) between 20 and 1000`),
    check("reviews_hidden_reason", sql`(${t.hiddenAt} is null) = (${t.hiddenReason} is null)`),
  ],
);

export const issueCategory = pgEnum("issue_category", ["payment", "condition", "behaviour", "safety", "other"]);
export const issueStatus = pgEnum("issue_status", ["open", "resolved"]);

// A problem either side raises about a booking, for StudyNest staff to help with.
export const bookingIssues = pgTable(
  "booking_issues",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" })
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    raisedBy: text("raised_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    category: issueCategory("category").notNull(),
    description: text("description").notNull(),
    status: issueStatus("status").notNull().default("open"),
    resolution: text("resolution"),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("booking_issues_status_idx").on(t.status, t.createdAt),
    index("booking_issues_booking_idx").on(t.bookingId),
    check("booking_issues_description_length", sql`length(${t.description}) between 20 and 2000`),
    check("booking_issues_resolved", sql`(${t.status} = 'resolved') = (${t.resolvedAt} is not null and ${t.resolution} is not null)`),
  ],
);

// ---- Lower rent or fee by agreement (D-024) ----

// Rent and StudyNest's fee can only go DOWN during a booking, and only when both
// sides agree: host and student for rent; StudyNest staff and the host for the fee.
// Increases are refused in code and by a check here.
export const rateChangeKind = pgEnum("rate_change_kind", ["rent", "fee"]);
export const rateChangeStatus = pgEnum("rate_change_status", ["proposed", "accepted", "declined", "withdrawn"]);
export const proposerRole = pgEnum("proposer_role", ["host", "student", "staff"]);

export const rateChanges = pgTable(
  "rate_changes",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" })
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    kind: rateChangeKind("kind").notNull(),
    proposedBy: text("proposed_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    proposerRole: proposerRole("proposer_role").notNull(),
    // Rent: weekly cents. Fee: basis points. "from" is the old value, so the check can refuse increases.
    fromValue: integer("from_value").notNull(),
    toValue: integer("to_value").notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    reason: text("reason").notNull(),
    status: rateChangeStatus("status").notNull().default("proposed"),
    decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("rate_changes_booking_idx").on(t.bookingId, t.createdAt),
    uniqueIndex("rate_changes_one_open_uq").on(t.bookingId, t.kind).where(sql`${t.status} = 'proposed'`),
    check("rate_changes_decrease_only", sql`${t.toValue} < ${t.fromValue} and ${t.toValue} >= 0`),
    check("rate_changes_reason_length", sql`length(${t.reason}) between 5 and 500`),
  ],
);

// ---- Paying rent outside Stripe (D-024) ----

// Card goes through Stripe with StudyNest's fee taken on the way. Bank transfer and
// Centrepay go straight to the host (Centrepay can't be paid through StudyNest), the
// host confirms each payment, and StudyNest invoices the host for its fee.
export const feeInvoiceStatus = pgEnum("fee_invoice_status", ["unpaid", "paid", "cancelled"]);

// The host's details for students paying by bank transfer or Centrepay. Shown only
// to the host's own booked students who chose that method.
export const hostPaymentDetails = pgTable(
  "host_payment_details",
  {
    hostId: text("host_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    accountName: text("account_name"),
    bsb: text("bsb"),
    accountNumber: text("account_number"),
    // The Centrepay reference number Services Australia gives a registered business.
    centrepayReference: text("centrepay_reference"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("host_payment_details_bsb", sql`${t.bsb} is null or ${t.bsb} ~ '^[0-9]{3}-[0-9]{3}$'`),
    check("host_payment_details_account", sql`${t.accountNumber} is null or ${t.accountNumber} ~ '^[0-9]{5,10}$'`),
    check("host_payment_details_bank_complete", sql`(${t.bsb} is null) = (${t.accountNumber} is null) and (${t.bsb} is null) = (${t.accountName} is null)`),
    check("host_payment_details_centrepay", sql`${t.centrepayReference} is null or ${t.centrepayReference} ~ '^[0-9A-Z ]{6,20}$'`),
  ],
);

// The name, ABN and address a person or organisation wants on their invoices and
// receipts (D-062). All optional; an ABN is checked with the ATO check digits first.
export const billingDetails = pgTable(
  "billing_details",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    legalName: text("legal_name"),
    abn: text("abn"),
    address: text("address"),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("billing_details_abn", sql`${t.abn} is null or ${t.abn} ~ '^[0-9]{11}$'`),
    check("billing_details_lengths", sql`length(coalesce(${t.legalName}, '')) <= 120 and length(coalesce(${t.address}, '')) <= 200`),
  ],
);

// The card or bank account a host keeps on file with Stripe for StudyNest's fees and
// charges (D-064). Stripe holds the details; we keep only ids and a label such as
// "Visa ending 4242", plus when the host agreed to automatic charges.
export const billingMethodType = pgEnum("billing_method_type", ["card", "au_becs_debit"]);
export const hostBillingMethods = pgTable(
  "host_billing_methods",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    stripeCustomerId: text("stripe_customer_id").notNull(),
    setupSessionId: text("setup_session_id"),
    paymentMethodId: text("payment_method_id"),
    type: billingMethodType("type"),
    label: text("label"),
    expires: text("expires"),
    consentedAt: timestamp("consented_at", { withTimezone: true }),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("host_billing_methods_customer_uq").on(t.stripeCustomerId),
    check("host_billing_methods_ids", sql`${t.stripeCustomerId} ~ '^cus_[A-Za-z0-9]+$' and (${t.paymentMethodId} is null or ${t.paymentMethodId} ~ '^pm_[A-Za-z0-9]+$')`),
  ],
);

// StudyNest's fee on rent paid outside Stripe, invoiced to the host. The invoice
// number is the fee's ledger document number.
export const feeInvoices = pgTable(
  "fee_invoices",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    hostId: text("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    bookingId: bigint("booking_id", { mode: "number" })
      .notNull()
      .references(() => bookings.id, { onDelete: "restrict" }),
    chargeId: bigint("charge_id", { mode: "number" })
      .notNull()
      .references(() => rentCharges.id, { onDelete: "restrict" }),
    ledgerEntryId: bigint("ledger_entry_id", { mode: "number" })
      .notNull()
      .references(() => ledgerEntries.id, { onDelete: "restrict" }),
    amountCents: integer("amount_cents").notNull(),
    issuedOn: date("issued_on", { mode: "string" }).notNull(),
    dueOn: date("due_on", { mode: "string" }).notNull(),
    status: feeInvoiceStatus("status").notNull().default("unpaid"),
    paidOn: date("paid_on", { mode: "string" }),
    recordedBy: text("recorded_by").references(() => users.id, { onDelete: "set null" }),
    // A card payment page on StudyNest's own Stripe account (D-063), if the host chose to pay by card.
    checkoutSessionId: text("checkout_session_id"),
    // An automatic charge to the host's saved card or direct debit (D-064).
    paymentIntentId: text("payment_intent_id"),
    autoChargeFailedAt: timestamp("auto_charge_failed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("fee_invoices_charge_uq").on(t.chargeId),
    index("fee_invoices_host_idx").on(t.hostId, t.status),
    check("fee_invoices_amount_positive", sql`${t.amountCents} > 0`),
    check("fee_invoices_paid", sql`(${t.status} = 'paid') = (${t.paidOn} is not null)`),
  ],
);

// ---- Rate limits on everyday actions (security pass) ----
// One row per action and person (or address). Counts reset when a new window starts.
export const actionLimits = pgTable("action_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

// A code texted to confirm a new mobile number (D-030). One open check per person.
export const phoneVerifications = pgTable("phone_verifications", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  phoneNumber: text("phone_number").notNull(),
  codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// ---- Account deletion requests (D-034) ----
// A person asks for their account to be deleted; staff check nothing is still running
// (open bookings) and then delete it. The request row outlives the personal data, as the
// record that we did what was asked.
export const deletionRequestStatus = pgEnum("deletion_request_status", ["requested", "cancelled", "completed", "refused"]);
export const deletionRequests = pgTable(
  "deletion_requests",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    accountNumber: text("account_number"),
    status: deletionRequestStatus("status").notNull().default("requested"),
    reason: text("reason"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: text("decided_by").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),
  },
  (t) => [
    index("deletion_requests_status_idx").on(t.status, t.requestedAt),
    uniqueIndex("deletion_requests_one_open").on(t.userId).where(sql`${t.status} = 'requested'`),
    check("deletion_requests_text_length", sql`length(coalesce(${t.reason}, '')) <= 1000 and length(coalesce(${t.note}, '')) <= 1000`),
  ],
);

// Reminder emails already sent (D-035), so the daily run never sends the same one twice.
export const remindersSent = pgTable(
  "reminders_sent",
  {
    kind: text("kind").notNull(),
    refId: bigint("ref_id", { mode: "number" }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.refId] })],
);

// ---- Error monitoring (D-038) ----
// Server errors, grouped by what went wrong and where. Free and private: kept in our own
// database (Vercel Hobby keeps logs for 1 hour only). Messages are scrubbed of emails,
// long numbers and tokens before saving.
export const errorEvents = pgTable(
  "error_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    fingerprint: text("fingerprint").notNull(),
    message: text("message").notNull(),
    route: text("route").notNull(),
    kind: text("kind").notNull(),
    digest: text("digest"),
    count: integer("count").notNull().default(1),
    firstSeen: timestamp("first_seen", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by").references(() => users.id, { onDelete: "set null" }),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("error_events_fingerprint_uq").on(t.fingerprint), index("error_events_open_idx").on(t.resolvedAt, t.lastSeen)],
);

// ---- Paid placement: featured rooms (D-040) ----
// A host pays StudyNest to show a live room at the top of matching searches for a
// number of weeks. Always labelled "Featured" as a paid placement, never as a
// recommendation, and it only shows in searches the room already matches.
// The weekly price is a versioned setting in price_settings; featuring stays off
// until staff set one. TEST MODE ONLY like every other payment (D-010).
export const priceSettingKey = pgEnum("price_setting_key", ["featured_week_price_cents"]);

// Versioned prices in whole cents (append-only, effective-dated, like commercial_settings).
export const priceSettings = pgTable(
  "price_settings",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    key: priceSettingKey("key").notNull(),
    valueCents: integer("value_cents").notNull(),
    effectiveFrom: timestamp("effective_from", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("price_settings_key_effective_uq").on(t.key, t.effectiveFrom),
    check("price_settings_value_range", sql`${t.valueCents} between 0 and 100000`),
    check("price_settings_reason_present", sql`length(trim(${t.reason})) > 0`),
  ],
);

export const featureStatus = pgEnum("feature_status", ["pending", "paid", "cancelled"]);

export const listingFeatures = pgTable(
  "listing_features",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: bigint("listing_id", { mode: "number" }).notNull().references(() => listings.id, { onDelete: "cascade" }),
    hostId: text("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    weeks: integer("weeks").notNull(),
    weekPriceCents: integer("week_price_cents").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: featureStatus("status").notNull().default("pending"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    checkoutSessionId: text("checkout_session_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("listing_features_live_idx").on(t.status, t.endsAt),
    index("listing_features_listing_idx").on(t.listingId),
    check("listing_features_weeks", sql`${t.weeks} in (1, 2, 4)`),
    check("listing_features_amount", sql`${t.amountCents} = ${t.weekPriceCents} * ${t.weeks} and ${t.amountCents} > 0`),
    check("listing_features_paid_dates", sql`${t.status} <> 'paid' or (${t.startsAt} is not null and ${t.endsAt} > ${t.startsAt})`),
  ],
);

// ---- Reports about a listing (D-041) ----
// Anyone signed in can flag a room (wrong details, scam, unsafe, discrimination...).
// Staff review it at Admin > Listing reports. The reporter is never shown to the host.
export const listingReportReason = pgEnum("listing_report_reason", [
  "inaccurate",
  "not_available",
  "scam",
  "unsafe",
  "discrimination",
  "offensive",
  "other",
]);
export const listingReportStatus = pgEnum("listing_report_status", ["open", "actioned", "dismissed"]);

export const listingReports = pgTable(
  "listing_reports",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: bigint("listing_id", { mode: "number" }).notNull().references(() => listings.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id").references(() => users.id, { onDelete: "set null" }),
    reason: listingReportReason("reason").notNull(),
    details: text("details"),
    status: listingReportStatus("status").notNull().default("open"),
    outcome: text("outcome"),
    reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("listing_reports_status_idx").on(t.status, t.createdAt),
    // One open report per person per room; they can report again after it's handled.
    uniqueIndex("listing_reports_open_uq").on(t.listingId, t.reporterId).where(sql`${t.status} = 'open'`),
    check("listing_reports_details_length", sql`length(coalesce(${t.details}, '')) <= 1000`),
    check("listing_reports_outcome_length", sql`length(coalesce(${t.outcome}, '')) <= 1000`),
  ],
);

// ---- Staff permissions (D-047) ----
// Admins can do everything. Staff only do the jobs an admin has ticked for them.
export const staffPermission = pgEnum("staff_permission", ["hosts", "listings", "students", "money", "messages", "enquiries", "privacy", "campuses", "tech", "careers", "marketing"]);

export const staffPermissions = pgTable(
  "staff_permissions",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    permission: staffPermission("permission").notNull(),
    grantedBy: text("granted_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("staff_permissions_uq").on(t.userId, t.permission)],
);

// ---- Security monitor (D-048) ----
// Failed sign-ins, rate limits, blocked visitors and refused staff actions, kept 180 days.
export const securityEventType = pgEnum("security_event_type", [
  "sign_in_failed",
  "code_failed",
  "rate_limited",
  "permission_denied",
  "captcha_failed",
  "blocked_ip",
  "admin_signed_in",
]);

export const securityEvents = pgTable(
  "security_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    type: securityEventType("type").notNull(),
    ip: text("ip"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    path: text("path"),
    detail: jsonb("detail").$type<Record<string, string | number | boolean | null>>(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("security_events_time_idx").on(t.occurredAt),
    index("security_events_ip_idx").on(t.ip, t.occurredAt),
    check("security_events_ip_length", sql`length(coalesce(${t.ip}, '')) <= 64`),
    check("security_events_path_length", sql`length(coalesce(${t.path}, '')) <= 200`),
  ],
);

export const blockedIps = pgTable(
  "blocked_ips",
  {
    ip: text("ip").primaryKey(),
    reason: text("reason").notNull(),
    blockedBy: text("blocked_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [check("blocked_ips_ip_length", sql`length(${t.ip}) <= 64`), check("blocked_ips_reason_present", sql`length(trim(${t.reason})) > 0`)],
);

// ---- Maintenance requests (D-049) ----
// Students ask their host for repairs. The host handles them; StudyNest only keeps the
// record and can see it (we aren't a property manager).
export const maintenanceCategory = pgEnum("maintenance_category", ["plumbing", "electrical", "appliance", "heating_cooling", "pests", "locks_security", "internet", "furniture", "other"]);
export const maintenanceUrgency = pgEnum("maintenance_urgency", ["urgent", "soon", "routine"]);
export const maintenanceStatus = pgEnum("maintenance_status", ["open", "acknowledged", "in_progress", "resolved"]);

export const maintenanceRequests = pgTable(
  "maintenance_requests",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" }).notNull().references(() => bookings.id, { onDelete: "cascade" }),
    studentId: text("student_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    hostId: text("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    category: maintenanceCategory("category").notNull(),
    urgency: maintenanceUrgency("urgency").notNull(),
    description: text("description").notNull(),
    status: maintenanceStatus("status").notNull().default("open"),
    hostNote: text("host_note"),
    createdAt: createdAt(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("maintenance_booking_idx").on(t.bookingId, t.createdAt),
    index("maintenance_open_idx").on(t.status, t.createdAt),
    check("maintenance_description_length", sql`length(${t.description}) between 10 and 2000`),
    check("maintenance_note_length", sql`length(coalesce(${t.hostNote}, '')) <= 1000`),
  ],
);

// Travel times from a room to a campus (D-053). Google Routes results are saved so
// each pair is looked up once (free tier only); `origin` is the room's point when
// looked up, so a moved listing gets fresh times.
export const travelTimes = pgTable(
  "travel_times",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: bigint("listing_id", { mode: "number" }).notNull().references(() => listings.id, { onDelete: "cascade" }),
    campusId: bigint("campus_id", { mode: "number" }).notNull().references(() => campuses.id, { onDelete: "cascade" }),
    mode: text("mode").notNull(),
    origin: text("origin").notNull(),
    // Null when Google found no route for that mode (for example, no public transport).
    seconds: integer("seconds"),
    metres: integer("metres"),
    computedAt: timestamp("computed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("travel_times_uq").on(t.listingId, t.campusId, t.mode),
    index("travel_times_computed_idx").on(t.computedAt),
    check("travel_times_mode", sql`${t.mode} in ('walk', 'bike', 'drive', 'transit')`),
  ],
);

// Careers (D-054). Jobs are written in Admin > Careers and shown on /careers while open.
export const jobStatus = pgEnum("job_status", ["draft", "open", "closed"]);
export const jobPosts = pgTable(
  "job_posts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    location: text("location").notNull(),
    workType: text("work_type").notNull(),
    summary: text("summary").notNull(),
    description: text("description").notNull(),
    status: jobStatus("status").notNull().default("draft"),
    closesOn: date("closes_on"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("job_posts_status_idx").on(t.status)],
);

// Applications for a job. The CV file is kept privately and deleted once the
// application is decided (declined or hired) or withdrawn; the record stays.
export const jobApplicationStatus = pgEnum("job_application_status", ["new", "reviewing", "shortlisted", "declined", "hired"]);
export const jobApplications = pgTable(
  "job_applications",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    jobId: bigint("job_id", { mode: "number" }).notNull().references(() => jobPosts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    note: text("note").notNull(),
    cvKey: text("cv_key"),
    cvType: text("cv_type"),
    status: jobApplicationStatus("status").notNull().default("new"),
    staffNote: text("staff_note"),
    lastReplyAt: timestamp("last_reply_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("job_applications_job_idx").on(t.jobId, t.status)],
);

// Staff tasks (D-057): work assigned to a team member, either linked to a record
// (an enquiry, a host, a room...) or written by hand. The assignee must be able to
// open the linked record.
export const staffTaskKind = pgEnum("staff_task_kind", ["manual", "enquiry", "host", "listing", "student", "message", "job_application"]);
export const staffTaskStatus = pgEnum("staff_task_status", ["open", "done"]);
export const staffTasks = pgTable(
  "staff_tasks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: staffTaskKind("kind").notNull(),
    refId: text("ref_id"),
    title: text("title").notNull(),
    note: text("note"),
    assigneeId: text("assignee_id").references(() => users.id, { onDelete: "set null" }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    dueOn: date("due_on", { mode: "string" }),
    status: staffTaskStatus("status").notNull().default("open"),
    doneBy: text("done_by").references(() => users.id, { onDelete: "set null" }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("staff_tasks_assignee_idx").on(t.assigneeId, t.status), index("staff_tasks_ref_idx").on(t.kind, t.refId)],
);

// Reference letters (D-059): after a stay, the student asks the host for one; the host
// writes it (or declines). The student can share it with a private link, and hosts the
// student applies to see it. Staff can hide one.
export const referenceStatus = pgEnum("reference_status", ["requested", "written", "declined"]);
export const stayReferences = pgTable(
  "stay_references",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bookingId: bigint("booking_id", { mode: "number" }).notNull().references(() => bookings.id, { onDelete: "restrict" }),
    studentId: text("student_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    hostId: text("host_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: referenceStatus("status").notNull().default("requested"),
    wouldHostAgain: boolean("would_host_again"),
    letter: text("letter"),
    shareCode: text("share_code"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenBy: text("hidden_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("stay_references_booking_uq").on(t.bookingId), uniqueIndex("stay_references_share_uq").on(t.shareCode), index("stay_references_student_idx").on(t.studentId)],
);

// Ads and partner links (D-060). Ads are sold directly by StudyNest and typed in by staff:
// no ad network, no tracking scripts, no personal data. Each ad space is OFF until staff
// switch it on. Counts are daily totals only (views and clicks), never per person.
export const adSlot = pgEnum("ad_slot", ["home", "search", "student_home"]);
export const adStatus = pgEnum("ad_status", ["draft", "live", "paused", "ended"]);

export const adSlots = pgTable("ad_slots", {
  slot: adSlot("slot").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adCampaigns = pgTable(
  "ad_campaigns",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    slot: adSlot("slot").notNull(),
    advertiser: text("advertiser").notNull(),
    headline: text("headline").notNull(),
    body: text("body").notNull(),
    cta: text("cta").notNull(),
    url: text("url").notNull(),
    status: adStatus("status").notNull().default("draft"),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    // What the advertiser agreed to pay, in cents (recorded by staff; invoiced outside the app).
    priceCents: integer("price_cents"),
    notes: text("notes"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ad_campaigns_slot_idx").on(t.slot, t.status),
    check("ad_campaigns_dates", sql`${t.endsOn} >= ${t.startsOn}`),
    check("ad_campaigns_https", sql`${t.url} like 'https://%'`),
    check("ad_campaigns_price", sql`${t.priceCents} is null or ${t.priceCents} >= 0`),
  ],
);

export const adDailyStats = pgTable(
  "ad_daily_stats",
  {
    campaignId: bigint("campaign_id", { mode: "number" }).notNull().references(() => adCampaigns.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    views: integer("views").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
  },
  (t) => [uniqueIndex("ad_daily_stats_uq").on(t.campaignId, t.day)],
);

export const partnerCategory = pgEnum("partner_category", ["moving", "insurance", "internet", "furniture", "banking", "travel", "study", "other"]);
export const partnerStatus = pgEnum("partner_status", ["proposed", "active", "paused"]);

export const partnerLinks = pgTable(
  "partner_links",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    slug: text("slug").notNull().unique(),
    partner: text("partner").notNull(),
    category: partnerCategory("category").notNull(),
    blurb: text("blurb").notNull(),
    url: text("url").notNull(),
    // Staff-only note on the deal (commission rate, contact, contract end). Never shown publicly.
    dealNote: text("deal_note"),
    status: partnerStatus("status").notNull().default("proposed"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("partner_links_status_idx").on(t.status), check("partner_links_https", sql`${t.url} like 'https://%'`)],
);

export const partnerDailyClicks = pgTable(
  "partner_daily_clicks",
  {
    partnerId: bigint("partner_id", { mode: "number" }).notNull().references(() => partnerLinks.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    clicks: integer("clicks").notNull().default(0),
  },
  (t) => [uniqueIndex("partner_daily_clicks_uq").on(t.partnerId, t.day)],
);

// Page translation (D-061). Public pages can be shown in other languages through Google
// Cloud Translation (free tier, approved by Hayden). Every translated string is cached
// here so each one is paid for once, and a monthly character budget keeps use inside the
// free 500,000 characters. Only text from public pages is ever sent.
export const translations = pgTable(
  "translations",
  {
    lang: text("lang").notNull(),
    hash: text("hash").notNull(),
    source: text("source").notNull(),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.lang, t.hash] })],
);

export const translationUsage = pgTable("translation_usage", {
  month: text("month").primaryKey(),
  chars: integer("chars").notNull().default(0),
});

// Privacy-friendly analytics (D-066). No cookies, no tracking scripts, no third party.
// A page view keeps the page (with ids blanked), the referring site, a coarse device type
// and a visitor code that changes every day: an HMAC of the day, IP and browser, so one
// person's visits can't be linked across days and the IP itself is never stored. Never
// tied to an account. Kept 13 months, then deleted by the daily job.
export const pageViews = pgTable(
  "page_views",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    day: date("day", { mode: "string" }).notNull(),
    visitor: text("visitor").notNull(),
    path: text("path").notNull(),
    referrer: text("referrer"),
    source: text("source"),
    device: text("device").notNull(),
    lang: text("lang"),
    at: createdAt(),
  },
  (t) => [
    index("page_views_day_idx").on(t.day, t.visitor),
    check("page_views_sizes", sql`length(${t.visitor}) = 16 and length(${t.path}) <= 200 and coalesce(length(${t.referrer}), 0) <= 120 and coalesce(length(${t.source}), 0) <= 60`),
    check("page_views_device", sql`${t.device} in ('mobile', 'tablet', 'desktop')`),
  ],
);

// Live support chat (D-069). When each team member last had the admin area open, so
// the chat button can say whether someone is around to answer now.
export const staffPresence = pgTable("staff_presence", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
});

// Live chat (D-073): who is looking at a conversation and who is typing, so each side
// sees typing dots, and a member sees when the team member answering has left.
export const conversationPresence = pgTable(
  "conversation_presence",
  {
    conversationId: bigint("conversation_id", { mode: "number" })
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
    typingAt: timestamp("typing_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.conversationId, t.userId] })],
);
