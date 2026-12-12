import type { IconName } from "@/components/app/icons";
import type { ListingStatus } from "@/modules/listings/listings";
import type { HostStatus, Section } from "@/modules/hosts/onboarding";

export const SECTION_ICONS: Record<Section, IconName> = { about: "user", home: "home", permission: "key", safety: "shield" };

export const SECTION_INFO: Record<Section, { title: string; summary: string; why: string }> = {
  about: {
    title: "About You",
    summary: "Your name, phone and a short introduction for students.",
    why: "Students and their families want to know who they'll live with. Your phone number is only for our team; your exact address is never shown publicly.",
  },
  home: {
    title: "Your Home and Household",
    summary: "The type of home and who lives there.",
    why: "Students choose a home that suits them. Knowing who lives there helps us match the right student to the right household.",
  },
  permission: {
    title: "Permission to Host",
    summary: "Confirm you're allowed to offer a room, and show us a document or two.",
    why: "You need the legal right to host: for example your landlord's written OK if you rent, and any strata or council permission. We'll ask for a document that shows it, and delete it once we've checked.",
  },
  safety: {
    title: "Safety",
    summary: "Smoke alarms, safe exits and insurance.",
    why: "Every student deserves a safe home. These answers help our team check the basics before anyone moves in.",
  },
};

export const STATUS_INFO: Record<HostStatus, { label: string; message: string }> = {
  draft: { label: "Not sent yet", message: "Fill in each section below, then send your details to our team. You can save and come back any time." },
  submitted: { label: "With our team", message: "Thanks! Our team is reviewing your details, usually within two business days. We'll email you when there's news." },
  changes_requested: { label: "Changes needed", message: "Our team has asked for a few changes. Update the sections below, then send your details again." },
  approved: { label: "Approved", message: "You're approved to host. Add your rooms below; once our team approves a room, it's ready for students." },
  declined: { label: "Not approved", message: "We couldn't approve your application. Contact us if you have questions." },
};

export const PROPERTY_TYPES = {
  house: "House",
  townhouse: "Townhouse or villa",
  unit: "Unit or apartment",
  rural: "Rural property",
  other: "Something else",
} as const;

export const AUTHORITY = {
  owner: "I own the home (alone or with others who agree to hosting)",
  tenant_with_consent: "I rent the home and have my landlord's written permission",
  authorised_manager: "I manage the home with the owner's written authority",
} as const;

export const ID_METHODS = { video_call: "Video call", in_person: "In person" } as const;
export const ID_DOCUMENTS = {
  driver_licence: "Driver licence",
  passport: "Passport",
  photo_card: "State photo card",
  other_photo_id: "Other government photo ID",
} as const;

export const statusTone = (s: HostStatus) =>
  s === "submitted" ? "amber" : s === "approved" ? "brand" : s === "declined" ? "red" : "grey";

// ---- Listings ----

export const LISTING_STATUS: Record<ListingStatus, { label: string; tone: "grey" | "brand" | "amber" | "red"; message: string }> = {
  draft: { label: "Draft", tone: "grey", message: "Fill in the details, then send it to our team to check." },
  submitted: { label: "With our team", tone: "amber", message: "Our team is checking this listing. You'll get an email when it's done." },
  changes_requested: { label: "Changes needed", tone: "amber", message: "Our team asked for some changes. Update the listing, then send it again." },
  approved: { label: "Approved", tone: "brand", message: "Approved. It will be shown to students when StudyNest opens to students in your town." },
  paused: { label: "Paused", tone: "grey", message: "Paused: students won't see it until you resume it." },
  rejected: { label: "Not approved", tone: "red", message: "Our team couldn't approve this listing." },
  archived: { label: "Removed", tone: "grey", message: "Removed." },
};

export const ACCOMMODATION_TYPES = {
  room_in_home: "A room in my home (I live there too)",
  granny_flat: "A granny flat or studio on my property",
  self_contained: "A separate self-contained home or unit",
  boarding_house_room: "A room in a registered boarding house",
  student_residence: "A room or studio in a student residence (purpose-built or university)",
} as const;

/** Who is hosting (D-062). The first two are people; the rest are organisations. */
export const HOST_KINDS = {
  private_host: "A person hosting in my own home",
  subletter: "A renter subletting a room, with my landlord's written permission",
  boarding_house: "A boarding house operator",
  student_accommodation: "A student accommodation provider (purpose-built)",
  university: "A university, college or TAFE with student housing",
  organisation: "Another organisation (for example a community housing provider)",
} as const;
export const HOST_KIND_SHORT = {
  private_host: "Private host",
  subletter: "Subletter",
  boarding_house: "Boarding house",
  student_accommodation: "Student accommodation provider",
  university: "University housing",
  organisation: "Organisation",
} as const;
export const isOrganisationKind = (k: keyof typeof HOST_KINDS) => k !== "private_host" && k !== "subletter";
export const FURNISHING = { furnished: "Furnished", partly_furnished: "Partly furnished", unfurnished: "Unfurnished" } as const;
export const BATHROOM = { ensuite: "Ensuite (attached to the room)", private: "Private bathroom", shared: "Shared bathroom" } as const;
export const KITCHEN = { full: "Full use of the kitchen", shared: "Shared kitchen at set times", own_kitchen: "Their own kitchen", limited: "Limited (e.g. microwave and fridge)" } as const;
export const PARKING = { off_street: "Off-street parking", street: "Street parking", none: "No parking" } as const;
