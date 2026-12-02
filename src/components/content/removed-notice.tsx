import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Says nothing about the removed item, including its title. */
export function RemovedNotice() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
      <Alert>
        <AlertTitle>No longer available</AlertTitle>
        <AlertDescription>
          This item is no longer publicly available on the DemocracyCraft forum, so Webcite no
          longer shows it.
        </AlertDescription>
      </Alert>
    </main>
  );
}
