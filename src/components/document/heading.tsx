/** A document's court or kind, its status, and its title. */
export function DocumentHeading({ kicker, status, title }: { kicker: string; status: string | null; title: string }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {kicker}
        {status && ` · ${status}`}
      </p>
      <h1 className="mt-2 font-serif text-3xl leading-tight font-semibold text-balance sm:text-4xl">{title}</h1>
    </>
  );
}
