/** A document's court or kind, its status, its title and any other names it may be cited by. */
export function DocumentHeading({
  kicker,
  status,
  title,
  alsoCitedAs = [],
}: {
  kicker: string;
  status: string | null;
  title: string;
  alsoCitedAs?: string[];
}) {
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {kicker}
        {status && ` · ${status}`}
      </p>
      <h1 className="mt-2 font-serif text-3xl leading-tight font-semibold text-balance sm:text-4xl">{title}</h1>
      {alsoCitedAs.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Also cited as {alsoCitedAs.join(" · ")}</p>}
    </>
  );
}
