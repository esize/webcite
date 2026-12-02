import Link from "next/link";
export default function Home() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-3 p-6">
      <h1 className="text-2xl font-semibold">Webcite</h1>
      <p className="text-muted-foreground">
        An unofficial, private reference for DemocracyCraft law. Search is coming soon. For now,
        you can <Link className="underline" href="/browse">browse imported documents</Link>.
      </p>
    </main>
  );
}
