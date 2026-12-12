// "G'day" and the person's first name (Hayden, 12 Dec). Visitors who want another
// language use their browser's built-in translation (D-077); the name is never translated.
export function Greeting({ name }: { name: string }) {
  return (
    <>
      G&apos;day, <span translate="no">{name}</span>
    </>
  );
}
