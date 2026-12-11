import { Suspense } from "react";
import { getDb } from "@/db";
import { requireUser } from "@/modules/auth/server";
import { listCampuses } from "@/modules/students/profile";
import { AdminPage, Badge, Notice, SmallButton } from "../ui";
import { createCampus, relocateCampus, toggleCampus } from "./actions";
import { BrandLoader } from "@/components/brand-loader";

const field = "block w-full rounded-md border border-zinc-300 px-3 py-2 outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export default function CampusesPage(props: PageProps<"/admin/campuses">) {
  return (
    <AdminPage title="Campuses">
      <Suspense fallback={<BrandLoader />}>
        <Campuses {...props} />
      </Suspense>
    </AdminPage>
  );
}

async function Campuses({ searchParams }: PageProps<"/admin/campuses">) {
  await requireUser({ roles: ["staff", "admin"] });
  const rows = await listCampuses(getDb(), false);
  return (
    <>
      <Notice searchParams={await searchParams} />
      <p className="mb-6 max-w-2xl text-sm text-zinc-600">
        Students pick their campus from this list. Each one is placed on the map from its address, so students see how far
        every room is from where they study. Use the campus&apos;s official street address.
      </p>
      <section className="mb-8 max-w-2xl rounded-xl border border-zinc-200 bg-surface p-6">
        <h2 className="mb-4 text-lg font-bold">Add a campus</h2>
        <form action={createCampus} className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-sm font-medium">Institution</span><input name="institution" required maxLength={120} placeholder="Charles Sturt University" className={field} /></label>
          <label className="block"><span className="mb-1 block text-sm font-medium">Campus name</span><input name="name" required maxLength={120} placeholder="Wagga Wagga campus" className={field} /></label>
          <label className="block"><span className="mb-1 block text-sm font-medium">Town</span><input name="town" required maxLength={80} placeholder="Wagga Wagga" className={field} /></label>
          <label className="block"><span className="mb-1 block text-sm font-medium">Street address</span><input name="address" required maxLength={200} className={field} /></label>
          <div className="sm:col-span-2">
            <button className="rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover">Add campus</button>
          </div>
        </form>
      </section>
      {rows.length === 0 ? (
        <p className="text-zinc-600">No campuses yet. Students can still type where they study.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-500">
              <tr><th className="p-3 font-medium">Campus</th><th className="p-3 font-medium">Town</th><th className="p-3 font-medium">Map</th><th className="p-3 font-medium">Shown</th><th className="p-3" /></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="p-3"><span className="font-medium">{c.institution}</span>, {c.name}<br /><span className="text-zinc-500">{c.address}</span></td>
                  <td className="p-3">{c.town}</td>
                  <td className="p-3">{c.latitude != null ? <Badge tone="brand">On the map</Badge> : <Badge tone="amber">Not placed</Badge>}</td>
                  <td className="p-3">{c.active ? "Yes" : "Hidden"}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-2">
                      {c.latitude == null && (
                        <form action={relocateCampus}><input type="hidden" name="id" value={c.id} /><SmallButton>Place on map</SmallButton></form>
                      )}
                      <form action={toggleCampus}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="active" value={c.active ? "false" : "true"} />
                        <SmallButton danger={c.active}>{c.active ? "Hide" : "Show"}</SmallButton>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
