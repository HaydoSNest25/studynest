// Stock photos for the public site (free Unsplash licence, approved by Hayden 11 Dec 2026).
// Unsplash's API terms ask us to show photos from their image servers ("hotlinking") and to
// credit the photographer and Unsplash, so each photo carries its credit.
const UTM = "utm_source=studynest&utm_medium=referral";

export type StockPhoto = { id: string; alt: string; by: string; profile: string; page: string; width: number; height: number };

export const PHOTOS = {
  studentDesk: {
    id: "photo-1758874384556-cc2b9dcbb6e0",
    alt: "A student smiling at her desk with a laptop and a coffee",
    by: "Vitaly Gariev",
    profile: "https://unsplash.com/@silverkblack",
    page: "https://unsplash.com/photos/x1YcazlZ7N8",
    width: 3840,
    height: 2160,
  },
  kitchenFriends: {
    id: "photo-1772724317488-b901d235d419",
    alt: "Three people making pizza together in a home kitchen",
    by: "Apartment Life",
    profile: "https://unsplash.com/@apartmentlife",
    page: "https://unsplash.com/photos/ehi4Kw4eL7k",
    width: 6732,
    height: 4488,
  },
  studentsLaughing: {
    id: "photo-1522202176988-66273c2fd55f",
    alt: "Three students laughing together over laptops at a table",
    by: "Brooke Cagle",
    profile: "https://unsplash.com/@brookecagle",
    page: "https://unsplash.com/photos/g1Kr4Ozfoac",
    width: 5231,
    height: 3487,
  },
  friendsCafe: {
    id: "photo-1543269865-cbf427effbad",
    alt: "A group of friends chatting and smiling around a table",
    by: "Brooke Cagle",
    profile: "https://unsplash.com/@brookecagle",
    page: "https://unsplash.com/photos/-uHVRvDr7pg",
    width: 3997,
    height: 2665,
  },
  lectureBreak: {
    id: "photo-1758270704763-22072a90d3b6",
    alt: "Students talking and laughing at their desks during a break",
    by: "Vitaly Gariev",
    profile: "https://unsplash.com/@silverkblack",
    page: "https://unsplash.com/photos/TB5HpfJf7mA",
    width: 3800,
    height: 2138,
  },
  studyBedroom: {
    id: "photo-1786886393825-a2aff98f5f0a",
    alt: "A bright bedroom with a desk and laptop beside the bed",
    by: "Aleksandra Dementeva",
    profile: "https://unsplash.com/@alexphotogram",
    page: "https://unsplash.com/photos/GzR2KS4ABYA",
    width: 4160,
    height: 5536,
  },
  hostWelcome: {
    id: "photo-1675179181127-2c0666e2334d",
    alt: "A smiling woman opening her front door to welcome someone",
    by: "Centre for Ageing Better",
    profile: "https://unsplash.com/@ageing_better",
    page: "https://unsplash.com/photos/ZnhLxDMsCbY",
    width: 5472,
    height: 3648,
  },
} satisfies Record<string, StockPhoto>;

/** A sized image address on Unsplash's image servers. */
export function photoUrl(p: StockPhoto, width: number) {
  return `https://images.unsplash.com/${p.id}?auto=format&fit=crop&q=75&w=${width}`;
}
export function photoSrcSet(p: StockPhoto) {
  return [480, 800, 1200, 1600].map((w) => `${photoUrl(p, w)} ${w}w`).join(", ");
}
export const withUtm = (url: string) => `${url}?${UTM}`;
