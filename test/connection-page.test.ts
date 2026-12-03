import { env } from "cloudflare:workers";
import { expect, it } from "vite-plus/test";
import "./support/account-checks";
import { NOW, ownerBrowser, seedAccount } from "./support/accounts";
import { seedConnection } from "./support/connections";
import { fixture, permission, problemCases } from "./support/permissions";
import { textOf } from "./support/worker";
import type { FramePage } from "../src/pages/page";
import { GROUPS } from "../src/mcp/groups";
import { TOOLS } from "../src/mcp/tools";

function pageProps(html: string) {
  const json = /<script\b[^>]*id="page-props"[^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  expect(json, "the server must provide the real connection page's hydration props").toBeDefined();
  return JSON.parse(json!) as Extract<FramePage, { _tag: "Connection" }>;
}

it("links each connection to its own permissions page and shows only the accounts it can see", async () => {
  const f = await fixture();
  await permission(f);
  const empty = await seedConnection();
  const list = await (await f.mcp.browser.get("/connections")).text();
  expect(textOf(list)).toContain("Can see");
  expect(list).toContain(`href="/connections/${f.connection.id}"`);
  expect(list).toContain(`href="/connections/${empty.id}"`);
  const claude = [...list.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].find((m) =>
    m[1]!.includes(f.connection.id),
  )?.[1];
  expect(claude).toBeDefined();
  expect(textOf(claude!)).toContain("Personal");
  expect(textOf(claude!)).not.toContain("Northwind");
  expect(textOf(list)).toMatch(/no access yet/i);
  const response = await f.mcp.browser.get(`/connections/${f.connection.id}`);
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(textOf(html)).toContain("Claude can see Personal.");
  expect(textOf(html)).toContain("Tool permissions");
  const props = pageProps(html);
  expect(props._tag).toBe("Connection");
  expect(props.accounts.map((a) => a.id)).toEqual([f.personal.id, f.northwind.id]);
  expect(props.settings).toEqual({ [`${f.personal.id}:list_labels`]: "allow" });
  for (const tool of props.tools) {
    const control = new RegExp(
      `role="radiogroup"[^>]*aria-label="${tool.label} on Personal for Claude"[^>]*>([\\s\\S]*?)<\\/div>`,
    ).exec(html);
    expect(control).not.toBeNull();
    const setting = props.settings[`${f.personal.id}:${tool.name}`] ?? "deny";
    const label = { deny: "Not allowed", ask: "Ask first", allow: "Allowed" }[setting];
    const segment = [...control![1]!.matchAll(/<button\b[^>]*>/g)].find((match) =>
      match[0].includes(`aria-label="${label}"`),
    );
    expect(segment?.[0]).toContain('aria-checked="true"');
  }
  expect(props.accounts[1]).toMatchObject({ id: f.northwind.id, name: "Northwind" });
  for (const tool of props.tools)
    expect(props.settings[`${f.northwind.id}:${tool.name}`]).toBeUndefined();
});

it("renders the tools in GROUPS order and in tool-list order inside a group", async () => {
  const f = await fixture();
  const html = await (await f.mcp.browser.get(`/connections/${f.connection.id}`)).text();
  const tools = TOOLS.flatMap((tool) => (tool.kind === "account" ? [tool] : []));
  expect(pageProps(html).tools.map((tool) => tool.name)).toEqual(tools.map((tool) => tool.name));
  const first = html.slice(
    html.indexOf("Tool permissions"),
    html.indexOf('aria-label="All tools on Northwind'),
  );
  const used = GROUPS.filter((group) => tools.some((tool) => tool.group === group));
  const positions = used.flatMap((group) => [
    first.indexOf(`>${group}</h5>`),
    ...tools
      .filter((tool) => tool.group === group)
      .map((tool) => first.indexOf(`aria-label="${tool.label} on Personal for Claude"`)),
  ]);
  expect(positions).not.toContain(-1);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
});

it.each(["revoked", "expired"])(
  "shows a %s connection without permission controls",
  async (state) => {
    const f = await fixture();
    if (state === "revoked") await f.mcp.browser.post(`/connections/${f.connection.id}/revoke`);
    else
      await env.DB.prepare("UPDATE connections SET expires_at = ? WHERE id = ?")
        .bind(NOW, f.connection.id)
        .run();
    const response = await f.mcp.browser.get(`/connections/${f.connection.id}`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(textOf(html)).toMatch(/ended connection cannot be given access/i);
    expect(html).not.toContain('role="radiogroup"');
    expect(pageProps(html).accounts).toEqual([]);
  },
);

it("shows an empty connection page with one action leading to Accounts", async () => {
  const f = await fixture();
  await env.DB.prepare("DELETE FROM accounts").run();
  const response = await f.mcp.browser.get(`/connections/${f.connection.id}`);
  expect(response.status).toBe(200);
  const html = await response.text();
  expect(textOf(html)).toMatch(/no Google accounts/i);
  expect(html).not.toContain('role="radiogroup"');
  const empty = /data-slot="empty"[\s\S]*?<\/main>/.exec(html)?.[0];
  expect(empty).toBeDefined();
  expect([...empty!.matchAll(/href="\/accounts"/g)]).toHaveLength(1);
});

it.each(problemCases)(
  "shows the Accounts wording for $status and still permits allowing the account",
  async ({ row, status }) => {
    const f = await fixture(row);
    const response = await f.mcp.browser.get(`/connections/${f.connection.id}`);
    expect(response.status).toBe(200);
    const html = await response.text();
    const text = textOf(html);
    const wording: Record<string, string> = {
      needs_reconnect: "Google stopped accepting this server's access. Reconnect to restore it.",
      blocked_by_admin:
        "The organization's admin blocked this app. The server checks again at most every 10 minutes, when an agent uses this account.",
      missing_access: "Not connected on this account.",
      unreadable: "Can't read its stored access. Check TOKEN_KEY.",
    };
    expect(text).toContain(wording[status]!);
    const accountSection = html.slice(
      html.indexOf("Tool permissions"),
      html.indexOf('aria-label="List labels on Personal for Claude"'),
    );
    expect(accountSection).toContain('href="/accounts"');
    expect(html).toContain('aria-label="List labels on Personal for Claude"');
    await permission(f);
  },
);

it("explains that Chat requires Workspace and offers to reconnect a Workspace account without Chat", async () => {
  const owner = await ownerBrowser();
  const connection = await seedConnection();
  await seedAccount({ name: "Personal" });
  await seedAccount({
    name: "Northwind",
    email: "alex@northwind.example",
    hd: "northwind.example",
    created_at: NOW + 1,
  });
  const response = await owner.get(`/connections/${connection.id}`);
  expect(response.status).toBe(200);
  const html = await response.text();
  const notices = [...html.matchAll(/<h4\b[^>]*>Chat<\/h4>(<p\b[^>]*>[\s\S]*?<\/p>)/g)].map(
    (match) => match[1]!,
  );
  expect(notices).toHaveLength(2);
  const [personal, workspace] = notices;
  expect(textOf(personal!)).toBe("Chat works only with Google Workspace accounts.");
  expect(personal).not.toContain('href="/accounts"');
  expect(textOf(workspace!)).toContain("reconnect the account with Chat chosen.");
  expect(workspace).toContain('href="/accounts"');
});

it.each(["00000000-0000-4000-8000-000000000000", "not-an-id"])(
  "returns a private 404 for absent connection %s",
  async (id) => {
    const f = await fixture();
    const response = await f.mcp.browser.get(`/connections/${id}`);
    expect(response.status).toBe(404);
    const html = await response.text();
    for (const value of [
      "Claude",
      "Personal",
      "Northwind",
      f.personal.email,
      f.northwind.email,
      f.connection.id,
    ])
      expect(html).not.toContain(value);
  },
);

it("marks sends, permanent delete, new events, invitation answers, and Chat messages as irreversible", async () => {
  const f = await fixture();
  const html = await (await f.mcp.browser.get(`/connections/${f.connection.id}`)).text();
  const tools = pageProps(html).tools;
  expect(
    GROUPS.flatMap((group) =>
      tools
        .filter((tool) => tool.group === group && tool.irreversible)
        .map(({ name, label }) => ({ name, label })),
    ),
  ).toEqual([
    { name: "send_message", label: "Send message" },
    { name: "send_reply", label: "Send reply" },
    { name: "forward_message", label: "Forward message" },
    { name: "send_draft", label: "Send draft" },
    { name: "delete_messages", label: "Delete permanently" },
    { name: "create_event", label: "Create event" },
    { name: "update_event", label: "Change event" },
    { name: "delete_event", label: "Delete event" },
    { name: "respond_to_event", label: "Respond to invitation" },
    { name: "send_chat_message", label: "Send Chat message" },
  ]);
  expect(tools.find((tool) => tool.name === "create_draft")!.irreversible).toBe(false);
});

it("shows invitation answers under Respond to invitations with the email and note permission", async () => {
  const f = await fixture();
  const html = await (await f.mcp.browser.get(`/connections/${f.connection.id}`)).text();
  const text = textOf(html);
  const permission =
    "Accept, decline, or answer maybe to invitations in this account's primary calendar, with a note the agent writes. Google emails the answer and the note to the organizer. Other guests who can see the guest list, and people the organizer's calendar is shared with, can read them, and Google may email them to those guests too. An answer without a note removes the earlier note.";
  expect(pageProps(html).tools.find((tool) => tool.name === "respond_to_event")).toEqual({
    name: "respond_to_event",
    label: "Respond to invitation",
    group: "Respond to invitations",
    irreversible: true,
    description: permission,
  });
  expect(text).toContain("Respond to invitations");
  expect(text).toContain(permission);
});
