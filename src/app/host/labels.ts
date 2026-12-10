import type { HostStatus, Section } from "@/modules/hosts/onboarding";

export const SECTION_INFO: Record<Section, { title: string; summary: string; why: string }> = {
  about: {
    title: "About you",
    summary: "Your name, phone and a short introduction for students.",
    why: "Students and their families want to know who they'll live with. Your phone number is only for our team; your exact address is never shown publicly.",
  },
  home: {
    title: "Your home and household",
    summary: "The type of home and who lives there.",
    why: "Students choose a home that suits them. Knowing who lives there helps us match the right student to the right household.",
  },
  permission: {
    title: "Permission to host",
    summary: "Confirm you're allowed to offer a room.",
    why: "You need the legal right to host: for example your landlord's written OK if you rent, and any strata or council permission.",
  },
  safety: {
    title: "Safety",
    summary: "Smoke alarms, safe exits and insurance.",
    why: "Every student deserves a safe home. These answers help our team check the basics before anyone moves in.",
  },
};

export const STATUS_INFO: Record<HostStatus, { label: string; message: string }> = {
  draft: { label: "Not sent yet", message: "Fill in each section below, then send your details to our team. Your answers save as you go." },
  submitted: { label: "With our team", message: "Thanks! Our team is reviewing your details and will contact you to arrange a quick video call to check your photo ID." },
  changes_requested: { label: "Changes needed", message: "Our team has asked for a few changes. Update the sections below, then send your details again." },
  approved: { label: "Approved", message: "You're approved to host. Next you'll be able to add your room." },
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
  photo_card: "NSW Photo Card",
  other_photo_id: "Other government photo ID",
} as const;

export const statusTone = (s: HostStatus) =>
  s === "submitted" ? "amber" : s === "approved" ? "brand" : s === "declined" ? "red" : "grey";
