// Student-facing words for listing details (hosts' own forms use src/app/host/labels.ts).
export const STAY_TYPE = { room_in_home: "Room in a host's home", granny_flat: "Granny flat", self_contained: "Self-contained place", boarding_house_room: "Boarding house room", student_residence: "Student residence" } as const;
export const FURNISHING = { furnished: "Furnished", partly_furnished: "Partly furnished", unfurnished: "Unfurnished" } as const;
export const BATHROOM = { ensuite: "Ensuite", private: "Private bathroom", shared: "Shared bathroom" } as const;
export const KITCHEN = { full: "Full use of the kitchen", shared: "Shared kitchen at set times", own_kitchen: "Own kitchen", limited: "Limited kitchen (e.g. microwave and fridge)" } as const;
export const PARKING = { off_street: "Off-street parking", street: "Street parking", none: "No parking" } as const;

export const aud = (cents: number) => `$${(cents / 100).toLocaleString("en-AU", { maximumFractionDigits: 0 })}`;
export const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
