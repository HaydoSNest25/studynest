// The admin menu, shared by the sidebar (client) and server pages that check access.
import type { IconName } from "@/components/app/icons";

// `need`: the job a staff member must have ticked (D-047), or "admin" for admins only.
export type Item = { href: string; label: string; icon: IconName; exact?: boolean; need?: string };

export const ADMIN_NAV: { heading: string; items: Item[] }[] = [
  {
    heading: "",
    items: [
      { href: "/admin", label: "Overview", icon: "grid", exact: true },
      { href: "/admin/tasks", label: "My Tasks", icon: "check" },
    ],
  },
  {
    heading: "Work queue",
    items: [
      { href: "/admin/problems", label: "Problems", icon: "alert", need: "messages" },
      { href: "/admin/listing-reports", label: "Listing Reports", icon: "eye", need: "listings" },
      { href: "/admin/payment-watch", label: "Payment Watch", icon: "eye", need: "money" },
      { href: "/admin/messages", label: "Messages", icon: "message", need: "messages" },
      { href: "/admin/enquiries", label: "Enquiries", icon: "inbox", need: "enquiries" },
      { href: "/admin/deletions", label: "Deletion Requests", icon: "trash", need: "privacy" },
    ],
  },
  {
    heading: "People",
    items: [
      { href: "/admin/users", label: "All Accounts", icon: "users", need: "admin" },
      { href: "/admin/hosts", label: "Hosts", icon: "home", need: "hosts" },
      { href: "/admin/students", label: "Students", icon: "school", need: "students" },
      { href: "/admin/careers", label: "Careers", icon: "building", need: "careers" },
    ],
  },
  {
    heading: "Rooms",
    items: [
      { href: "/admin/listings", label: "Listings", icon: "bed", need: "listings" },
      { href: "/admin/supply", label: "Supply and Demand", icon: "map", need: "campuses" },
      { href: "/admin/campuses", label: "Campuses", icon: "pin", need: "campuses" },
      { href: "/admin/marketing", label: "Ads and Partners", icon: "sparkle", need: "marketing" },
      { href: "/admin/analytics", label: "Analytics", icon: "chart", need: "marketing" },
    ],
  },
  {
    heading: "Bookings and money",
    items: [
      { href: "/admin/bookings", label: "Bookings", icon: "receipt", need: "money" },
      { href: "/admin/maintenance", label: "Repairs (View Only)", icon: "eye", need: "messages" },
      { href: "/admin/agreements", label: "Agreements", icon: "file" },
      { href: "/admin/settings", label: "Fees and Rates", icon: "sliders", need: "admin" },
    ],
  },
  {
    heading: "Records",
    items: [
      { href: "/admin/reviews", label: "Reviews", icon: "star", need: "messages" },
      { href: "/admin/activity", label: "Activity Log", icon: "activity", need: "admin" },
      { href: "/admin/errors", label: "Errors", icon: "alert", need: "tech" },
      { href: "/admin/security", label: "Security", icon: "shield", need: "tech" },
    ],
  },
];

