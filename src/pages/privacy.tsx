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
            One person, its owner, runs this private server so that their AI apps can use their
            Google accounts. Nobody else can sign in.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6 pt-2">
          <Section title="What it reads from Google">
            <p>
              The server reads the email address and Google account ID of each account the owner
              connects, and the organization's domain for a work account. The owner chooses whether
              it can also use Gmail, Google Calendar, or Google Chat in that account. There, it can
              read, send, change, or delete data, but only to handle a request from an AI app that
              the owner connected and allowed.
            </p>
          </Section>
          <Section title="Who receives it">
            <p>
              The AI app that made the request receives the answer and handles it under its own
              privacy policy. For an attachment, the app can receive a link that gives the file
              once, within 15 minutes, to whoever opens it. The server runs on Cloudflare, which
              stores its data. The server does not sell data, show ads, or use data to train AI
              models.
            </p>
          </Section>
          <Section title="What it stores, and for how long">
            <dl className="flex flex-col gap-3">
              <Stored name="Keys that give access to each Google account">
                Encrypted. Deleted when the owner removes the account, or when Google reports that
                the access ended.
              </Stored>
              <Stored name="Requests that need the owner's approval, and their results">
                Encrypted. Each is deleted after about one hour.
              </Stored>
              <Stored name="Email attachments and uploaded files">
                Encrypted. Deleted within about 75 minutes.
              </Stored>
              <Stored name="IDs and links of the messages, drafts, and events that apps create">
                Deleted after 7 days.
              </Stored>
              <Stored name="Details of accounts and AI app connections">
                The address, name, Google account ID, organization's domain, and granted Google
                permissions of each account, and the settings of each connection. They stay until
                the owner resets the server, even after the owner removes the account or revokes the
                connection.
              </Stored>
              <Stored name="Activity log">
                The time, app, account, action, and outcome of each request, without the content of
                messages or events. The log stays until the owner resets the server.
              </Stored>
              <Stored name="Cloudflare's backups and request logs">
                Cloudflare keeps database backups for 30 days, so deleted data can stay in them that
                long. It keeps request logs, which include the names of uploaded files, for 7 days.
              </Stored>
            </dl>
            <p>
              The server deletes expired data every ten minutes. If its setup is broken, deletion
              waits until the owner repairs it.
            </p>
          </Section>
          <Section title="How to end its access">
            <p>
              The owner can remove a Google account on the server's Accounts page and revoke each AI
              app connection on its Connections page. The holder of a connected Google account can
              also remove the server's access at{" "}
              <a
                className="font-medium wrap-anywhere text-foreground underline underline-offset-4"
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
    <section className="flex flex-col gap-3 text-muted-foreground">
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
