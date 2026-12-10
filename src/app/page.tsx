// Holding page only. The real public website is built in Phase 1 milestone 4.
// It deliberately has no buttons or forms until those features work end to end.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">StudyNest</h1>
      <p className="max-w-md text-lg text-zinc-600">
        Managed student accommodation for regional NSW. Launching in 2027.
      </p>
    </main>
  );
}
