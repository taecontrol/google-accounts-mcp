import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_LABELS } from "../connections/model";
import { StandalonePage } from "./standalone";

const supportedApps = new Intl.ListFormat("en", { type: "conjunction" }).format(
  Object.values(APP_LABELS),
);

export function ClientRefusedPage() {
  return (
    <StandalonePage>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-xl">
            <h1>This app can't connect</h1>
          </CardTitle>
          <CardDescription>
            Only {supportedApps} can connect to this server. Nothing changed.
          </CardDescription>
        </CardHeader>
      </Card>
    </StandalonePage>
  );
}
