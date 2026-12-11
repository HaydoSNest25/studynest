// The student's path from sign-up to moving in, as one timeline (design pass).
import type { JourneyStep } from "@/components/app/journey";

export type StudentProgress = {
  profileDone: boolean;
  verified: boolean;
  applied: boolean;
  offered: boolean;
  booked: boolean;
  staying: boolean;
};

export function studentJourney(p: StudentProgress): JourneyStep[] {
  const steps: Omit<JourneyStep, "state">[] = [
    { key: "profile", label: "Your profile", detail: "Five short sections" },
    { key: "verify", label: "Student check", detail: "Uni email or a document" },
    { key: "apply", label: "Apply", detail: "Pick rooms you like" },
    { key: "sign", label: "Sign your offer", detail: "Read and sign online" },
    { key: "move", label: "Move in", detail: "Pay rent and settle in" },
  ];
  const done = [p.profileDone, p.verified, p.applied || p.booked, p.booked, p.staying];
  const firstOpen = done.findIndex((d) => !d);
  return steps.map((s, i) => ({ ...s, state: done[i] ? "done" : i === firstOpen ? "current" : "upcoming" }));
}

export const STUDENT_NEXT: Record<string, string> = {
  profile: "fill in your profile so we can match you with rooms and hosts can get to know you.",
  verify: "show you're a student with your uni or TAFE email, or a document. Hosts look for the badge.",
  apply: "browse rooms and apply for the ones you like. Your matches are shown on each room.",
  sign: "when a host offers you a room, read the agreement and sign it within 7 days.",
  move: "pay your first rent to confirm the booking, then get ready to move in.",
};
