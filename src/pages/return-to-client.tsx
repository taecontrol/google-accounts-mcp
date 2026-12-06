import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { StandalonePage } from "./standalone";
export function ReturnToClientPage({ target }: { readonly target: string }) {
  const host = new URL(target).host;
  return (
    <StandalonePage>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-xl">
            <h1>
              Returning to <span className="wrap-anywhere">{host}</span>
            </h1>
          </CardTitle>
          <CardDescription>If nothing happens in a few seconds, continue below.</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <a href={target}>Continue</a>
          </Button>
        </CardFooter>
      </Card>
    </StandalonePage>
  );
}
