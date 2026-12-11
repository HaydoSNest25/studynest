import type { JobPost } from "@/modules/careers/careers";
import { WORK_TYPES } from "@/modules/careers/careers";

const input = "block w-full rounded-md border border-zinc-300 bg-surface px-3 py-2 text-base outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

/** The job editor, shared by "New job" and editing. Plain form; the server checks everything. */
export function JobForm({ job, action, submit }: { job?: JobPost; action: (form: FormData) => Promise<void>; submit: string }) {
  return (
    <form action={action} className="max-w-3xl space-y-4 rounded-xl border border-zinc-200 bg-surface p-6">
      {job && <input type="hidden" name="id" value={job.id} />}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Job title</span>
        <input name="title" required maxLength={120} defaultValue={job?.title} className={input} placeholder="Host partnerships coordinator" />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block sm:col-span-1">
          <span className="mb-1 block text-sm font-medium">Location</span>
          <input name="location" required maxLength={120} defaultValue={job?.location} className={input} placeholder="Remote, Australia" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Type of work</span>
          <select name="workType" required defaultValue={job?.workType ?? ""} className={input}>
            <option value="" disabled>Choose one</option>
            {WORK_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Closes on (optional)</span>
          <input name="closesOn" type="date" defaultValue={job?.closesOn ?? ""} className={input} />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Short summary</span>
        <span className="mb-1 block text-sm text-zinc-600">One or two sentences, shown in the list of jobs.</span>
        <textarea name="summary" required maxLength={300} rows={2} defaultValue={job?.summary} className={input} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Full description</span>
        <span className="mb-1 block text-sm text-zinc-600">What the role is, what you&apos;re looking for, pay range if you can share it. Blank lines start new paragraphs; lines starting with &quot;- &quot; become bullet points.</span>
        <textarea name="description" required minLength={20} maxLength={10000} rows={14} defaultValue={job?.description} className={input} />
      </label>
      <button type="submit" className="rounded-full bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-hover">{submit}</button>
    </form>
  );
}
