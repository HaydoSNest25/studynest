import type { IconName } from "@/components/app/icons";
import type { StudentSection } from "@/modules/students/profile";

export const STUDENT_SECTION_ICONS: Record<StudentSection, IconName> = { about: "user", study: "school", needs: "home", living: "bed", emergency: "shield" };

export const STUDENT_SECTION_INFO: Record<StudentSection, { title: string; summary: string; why: string }> = {
  about: {
    title: "About you",
    summary: "Your name, phone and a short hello to hosts.",
    why: "Hosts are choosing who shares their home. A friendly, honest introduction helps them say yes. Your phone number is only for our team and, once a stay is agreed, your host.",
  },
  study: {
    title: "Your study",
    summary: "Where and what you're studying, and when.",
    why: "We use your campus to show travel distance from each room, and your dates to match rooms that fit.",
  },
  needs: {
    title: "What you're looking for",
    summary: "Town, budget, move-in date and must-haves.",
    why: "These drive your matches, so you see rooms that fit first. You can change them any time.",
  },
  living: {
    title: "How you live",
    summary: "Smoking, pets, your routine and the kind of home you like.",
    why: "Sharing a home goes best when habits fit. Hosts see these answers on your application, so be honest.",
  },
  emergency: {
    title: "Emergency contact",
    summary: "Someone we can call if something goes wrong.",
    why: "Only our team sees this, and only uses it in an emergency.",
  },
};

export const STUDY_TYPES = {
  university: "University",
  tafe: "TAFE",
  college: "Other college or training provider",
  placement: "Work placement (for example nursing, teaching or medicine)",
  other: "Something else",
} as const;

export const STAY_TYPES = {
  room_in_home: "A room in a host's home",
  granny_flat: "A granny flat",
  self_contained: "A self-contained place",
  boarding_house_room: "A room in a boarding house",
  student_residence: "A student residence (purpose-built or university housing)",
} as const;

export const RHYTHMS = { early: "Early to bed, early to rise", late: "Night owl", mixed: "It varies" } as const;
export const VIBES = { quiet: "A quiet home", social: "A social home, happy to chat and share meals", either: "Either is fine" } as const;
