// The admin menu, shared by the sidebar (client) and server pages that check access.
import type { IconName } from "@/components/app/icons";

// `need`: the job a staff member must have ticked (D-047), or "admin" for admins only.
export type Item = { href: string; label: string; icon: IconName; exact?: boolean; need?: string };

export const ADMIN_NAV: { heading: string; items: Item[] }[] = [
  {
    heading: "",
    items: [
      { href: "/admin", label: "Overview", icon: "grid", exact: true },
      { href: "/admin/tasks", label: "My tasks", icon: "check" },
    ],
  },
  {
    heading: "Work queue",
    items: [
      { href: "/admin/problems", label: "Problems", icon: "alert", need: "messages" },
      { href: "/admin/listing-reports", label: "Listing reports", icon: "eye", need: "listings" },
      { href: "/admin/payment-watch", label: "Payment watch", icon: "eye", need: "money" },
      { href: "/admin/messages", label: "Messages", icon: "message", need: "messages" },
      { href: "/admin/enquiries", label: "Enquiries", icon: "inbox", need: "enquiries" },
      { href: "/admin/deletions", label: "Deletion requests", icon: "trash", need: "privacy" },
    ],
  },
  {
    heading: "People",
    items: [
      { href: "/admin/users", label: "All accounts", icon: "users", need: "admin" },
      { href: "/admin/hosts", label: "Hosts", icon: "home", need: "hosts" },
      { href: "/admin/students", label: "Students", icon: "school", need: "students" },
      { href: "/admin/careers", label: "Careers", icon: "building", need: "careers" },
    ],
  },
  {
    heading: "Rooms",
    items: [
      { href: "/admin/listings", label: "Listings", icon: "bed", need: "listings" },
      { href: "/admin/supply", label: "Supply and demand", icon: "map", need: "campuses" },
      { href: "/admin/campuses", label: "Campuses", icon: "pin", need: "campuses" },
      { href: "/admin/marketing", label: "Ads and partners", icon: "sparkle", need: "marketing" },
    ],
  },
  {
    heading: "Bookings and money",
    items: [
      { href: "/admin/bookings", label: "Bookings", icon: "receipt", need: "money" },
      { href: "/admin/maintenance", label: "Repairs (view only)", icon: "eye", need: "messages" },
      { href: "/admin/agreements", label: "Agreements", icon: "file" },
      { href: "/admin/settings", label: "Fees and rates", icon: "sliders", need: "admin" },
    ],
  },
  {
    heading: "Records",
    items: [
      { href: "/admin/reviews", label: "Reviews", icon: "star", need: "messages" },
      { href: "/admin/activity", label: "Activity log", icon: "activity", need: "admin" },
      { href: "/admin/errors", label: "Errors", icon: "alert", need: "tech" },
      { href: "/admin/security", label: "Security", icon: "shield", need: "tech" },
    ],
  },
];

