import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StandalonePage } from "./standalone";

export function PrivacyPage() {
  return (
    <StandalonePage width="lg">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-xl font-semibold tracking-tight">
            <h1>Privacy policy</h1>
          </CardTitle>
          <CardDescription>
            This is a private server. One person, its owner, runs it so that their AI apps can use
            their Google accounts. Nobody else can sign in.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 pt-2">
          <Section title="What it reads from Google">
            <p>
              The server reads the email address and ID of each Google account the owner connects,
              and the organization's domain for a work account. The owner chooses whether it can
              also use Gmail, Google Calendar, or Google Chat in that account. It reads or changes
              data there only to handle a request from an AI app that the owner connected and
              allowed.
            </p>
          </Section>
          <Section title="Who receives it">
            <p>
              The AI app that made the request receives the answer and handles it under its own
              privacy policy. The server runs on Cloudflare, which stores its data. The server does
              not sell data, show ads, or use data to train AI models.
            </p>
          </Section>
          <Section title="What it stores, and for how long">
            <dl className="flex flex-col gap-3">
              <Stored name="Access to each Google account">
                Encrypted. Deleted when the owner removes the account, or when Google reports that
                the access ended.
              </Stored>
              <Stored name="Requests that need the owner's approval, and their results">
                Encrypted. Each is deleted after about one hour.
              </Stored>
              <Stored name="Email attachments and uploaded files in transit">
                Encrypted. Deleted within about 75 minutes.
              </Stored>
              <Stored name="IDs and links of the messages, drafts, and events that apps create">
                Deleted after 7 days.
              </Stored>
              <Stored name="Activity log">
                The time, app, account, action, and outcome of each request, without the content of
                messages or events. The log and the name and address of each account, even a removed
                one, stay until the owner resets the server.
              </Stored>
              <Stored name="Cloudflare's backups and request logs">
                Cloudflare keeps database backups for 30 days and request logs for 7 days. The
                request logs include the names of uploaded files.
              </Stored>
            </dl>
          </Section>
          <Section title="How to end its access">
            <p>
              The owner can remove a Google account on the server's Accounts page and revoke an AI
              app on its Connections page. Anyone can also remove the server's access to their own
              Google account at{" "}
              <a
                className="font-medium text-foreground underline underline-offset-4"
                href="https://myaccount.google.com/connections"
              >
                myaccount.google.com/connections
              </a>
              .
            </p>
          </Section>
          <Section title="Questions">
            <p>
              Write to the support email that Google shows when you connect an account to this
              server.
            </p>
          </Section>
        </CardContent>
      </Card>
    </StandalonePage>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 text-muted-foreground">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Stored({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-foreground">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
