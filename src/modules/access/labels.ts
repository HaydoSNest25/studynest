// Labels for access features (D-019). No server imports: safe for client forms.
export type AccessFeature = "step_free" | "wheelchair" | "accessible_bathroom" | "ground_floor" | "hearing_vision" | "assistance_animal";

/** What a student needs, in their words. */
export const ACCESS_NEED: Record<AccessFeature, string> = {
  step_free: "Step-free entry (no stairs to get in)",
  wheelchair: "Room and home usable in a wheelchair",
  accessible_bathroom: "Accessible bathroom (rails, level shower)",
  ground_floor: "A ground-floor room",
  hearing_vision: "Hearing or vision supports (visual smoke alarm, good lighting)",
  assistance_animal: "My assistance animal lives with me",
};

/** What a home offers, in the host's words. */
export const ACCESS_OFFER: Record<AccessFeature, string> = {
  step_free: "Step-free entry",
  wheelchair: "Wheelchair accessible room and home",
  accessible_bathroom: "Accessible bathroom (rails, level shower)",
  ground_floor: "Ground-floor room",
  hearing_vision: "Hearing or vision supports",
  assistance_animal: "Assistance animals welcome",
};

