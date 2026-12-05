import { Page } from "@/components/page";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Says nothing about the removed item, including its title. */
export function RemovedNotice() {
  return (
    <Page>
      <Alert>
        <AlertTitle>No longer available</AlertTitle>
        <AlertDescription>
          This item is no longer publicly available on the DemocracyCraft forum, so WebCite no
          longer shows it.
        </AlertDescription>
      </Alert>
    </Page>
  );
}
