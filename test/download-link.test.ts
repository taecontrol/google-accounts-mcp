import { env } from "cloudflare:workers";
import { expect, it, vi } from "vite-plus/test";
import "./support/account-checks";
import { scheduled } from "../src/approvals/scheduled";
import { readActivity } from "../src/activity/store";
import { readOwner } from "../src/owner/owner";
import { Effect } from "effect";
import { failingKv } from "./support/db";
import { seedAccount } from "./support/accounts";
import { callRows, permission, PERSONAL } from "./support/permissions";
import { google } from "./support/google";
import { askingAttachment, filePart, MESSAGE } from "./support/attachment";
import { approve } from "./support/approvals";
import { ORIGIN, OWNER_EMAIL, testEnv } from "./support/worker";
import {
  allowedAttachment,
  blocks,
  CONTENT,
  download,
  fetchLink,
  fileError,
  linkOf,
  serveAttachment,
} from "./support/attachment";

const downloads = async () =>
  (await env.DB.prepare("SELECT * FROM downloads").all<Record<string, unknown>>()).results;
const linked = async (client: string | null = null) => {
  const f = await allowedAttachment();
  serveAttachment();
  return { f, url: linkOf(await blocks(await download(f, {}, client))) };
};

it("gives the file once with safe headers, records the use, and stores only the link's hash", async () => {
  const { url } = await linked();
  const secret = url.slice(`${ORIGIN}/downloads/`.length);
  const [stored] = await downloads();
  expect(Object.values(stored!).join(" ")).not.toContain(secret);
  expect((await callRows())[0]!.link_used_at).toBeNull();

  const response = await fetchLink(url);
  expect(response.status).toBe(200);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(CONTENT);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": "attachment; filename*=UTF-8''menu.pdf",
    "content-security-policy": "sandbox; default-src 'none'",
    "x-content-type-options": "nosniff",
    "cache-control": "no-store",
  });
  expect((await callRows())[0]!.link_used_at).toEqual(expect.any(Number));
  expect(await downloads()).toEqual([]);

  const again = await fetchLink(url);
  expect(again.status).toBe(404);
  expect(await again.json()).toEqual({
    code: "download_link_not_available",
    message:
      "This download link is not available. A link gives its file once, before it expires, while its connection is active. Call get_attachment again for a new link.",
  });
});

it("shows the use of a link in the call's activity details", async () => {
  const { url } = await linked();
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2030, 10, 9, 12, 5));
  expect((await fetchLink(url)).status).toBe(200);
  vi.restoreAllMocks();
  const owner = await Effect.runPromise(readOwner(env.DB));
  const activity = await Effect.runPromise(
    readActivity(
      env.DB,
      { generation: owner.generation, email: OWNER_EMAIL as never },
      { filter: null, before: null },
      Date.now(),
    ),
  );
  expect(activity.records.map((record) => [record.tool?.name, record.linkUsedOn])).toEqual([
    ["get_attachment", "Sat, Nov 9, 2030 at 12:05 UTC"],
  ]);
});

it.each(["HEAD", "POST", "PUT", "DELETE"])(
  "answers %s with 405 and keeps the link",
  async (method) => {
    const { url } = await linked();
    const response = await fetchLink(url, method);
    expect(response.status).toBe(405);
    expect(response.headers.get("Allow")).toBe("GET");
    expect((await fetchLink(url)).status).toBe(200);
  },
);

it("refuses a path that is not a link without touching other links", async () => {
  const { url } = await linked();
  for (const path of ["", "not-a-link", `${crypto.randomUUID()}`, `${url.slice(-36)}/menu.pdf`])
    expect((await fetchLink(`${ORIGIN}/downloads/${path}`)).status).toBe(404);
  expect((await fetchLink(url)).status).toBe(200);
});

it("returns the owner gate's JSON refusal for downloads when setup is incomplete", async () => {
  const response = await fetchLink(
    `${ORIGIN}/downloads/${crypto.randomUUID()}`,
    "GET",
    testEnv({ TOKEN_KEY: undefined }),
  );
  expect(response.status).toBe(503);
  expect(Object.fromEntries(response.headers)).toEqual({
    "cache-control": "no-store",
    "content-type": "application/json",
  });
  expect(await response.text()).toBe(
    '{"code":"server_unavailable","message":"The server is unavailable. The owner must check its setup."}',
  );
});

it("ends a link after 15 minutes, and scheduled cleanup removes its row", async () => {
  const at = Date.parse("2030-11-09T12:00:00Z");
  vi.spyOn(Date, "now").mockReturnValue(at);
  const f = await allowedAttachment();
  serveAttachment();
  const out = await blocks(await download(f, {}, null));
  expect(
    (JSON.parse((out.content[0] as { text: string }).text) as { download: unknown }).download,
  ).toEqual({
    url: linkOf(out),
    expires_at: "2030-11-09T12:15:00Z",
  });
  vi.spyOn(Date, "now").mockReturnValue(at + 15 * 60_000);
  expect((await fetchLink(linkOf(out))).status).toBe(404);
  expect(await downloads()).toHaveLength(1);
  await scheduled({} as ScheduledController, testEnv());
  expect(await downloads()).toEqual([]);
  expect((await callRows())[0]!.link_used_at).toBeNull();
});

it("ends a link when the owner revokes its connection", async () => {
  const { f, url } = await linked();
  expect(await (await f.mcp.browser.post(`/connections/${f.connection.id}/revoke`)).json()).toEqual(
    { outcome: "ok" },
  );
  expect((await fetchLink(url)).status).toBe(404);
  expect((await callRows())[0]!.link_used_at).toBeNull();
});

it("answers 503 when KV cannot read the file, and the link stays used", async () => {
  const { url } = await linked();
  const broken = testEnv({ FILES_KV: failingKv("all", env.FILES_KV) });
  const response = await fetchLink(url, "GET", broken);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    code: "server_unavailable",
    message: "The server could not read the file. Call get_attachment again for a new link.",
  });
  expect((await fetchLink(url)).status).toBe(404);
});

it("fails the call with server_unavailable and issues no link when KV cannot store the file", async () => {
  const f = await allowedAttachment();
  serveAttachment();
  await fileError(
    await download(f, {}, null, testEnv({ FILES_KV: failingKv("all", env.FILES_KV) })),
    "server_unavailable",
    /./,
  );
  expect(await downloads()).toEqual([]);
  expect((await callRows())[0]!.outcome).toBe("failed");
});

it("issues no link to Claude Code, which gets the file in the answer", async () => {
  const f = await allowedAttachment();
  serveAttachment();
  const out = await blocks(await download(f));
  expect(JSON.parse((out.content[0] as { text: string }).text)).not.toHaveProperty("download");
  expect(await downloads()).toEqual([]);
});

const setting = (
  f: Awaited<ReturnType<typeof allowedAttachment>>,
  value: "allow" | "ask" | "deny",
) =>
  f.mcp.browser.post(`/connections/${f.connection.id}/permissions`, {
    account: f.personal.id,
    tool: "get_attachment",
    setting: value,
  });

it.each(["ask", "deny", "remove"] as const)(
  "ends a link issued without approval when the owner changes access by %s",
  async (change) => {
    const { f, url } = await linked();
    if (change === "remove")
      expect(await (await f.mcp.browser.post(`/accounts/${f.personal.id}/remove`)).json()).toEqual({
        outcome: "ok",
      });
    else expect(await (await setting(f, change)).json()).toEqual({ outcome: "ok" });
    expect((await fetchLink(url)).status).toBe(404);
    expect((await callRows())[0]!.link_used_at).toBeNull();
  },
);

it("issues no link when the owner sets the tool to ask while Gmail answers", async () => {
  const f = await allowedAttachment();
  const raw = serveAttachment();
  google.messageAnswers.set(MESSAGE, async () => {
    expect(await (await setting(f, "ask")).json()).toEqual({ outcome: "ok" });
    return Response.json(raw);
  });
  await fileError(await download(f, {}, null), "server_unavailable", /./);
  expect(await downloads()).toEqual([]);
});

it("keeps an approved link while the tool asks, and ends it when the tool is not allowed", async () => {
  const kept = await askingAttachment();
  await approve(kept, kept.id);
  const first = linkOf(
    await blocks(await kept.mcp.namedCall("get_approval", { approval: kept.id }, null)),
  );
  const second = linkOf(
    await blocks(await kept.mcp.namedCall("get_approval", { approval: kept.id }, null)),
  );
  expect((await fetchLink(first)).status).toBe(200);
  await permission(kept, kept.personal, false, "get_attachment");
  expect((await fetchLink(second)).status).toBe(404);
});

it("records an approved file's link uses on its get_attachment call, under its account", async () => {
  const f = await askingAttachment(filePart());
  await approve(f, f.id);
  const collect = async () =>
    linkOf(await blocks(await f.mcp.namedCall("get_approval", { approval: f.id }, null)));
  const first = await collect();
  const second = await collect();
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2030, 10, 9, 12, 1));
  expect((await fetchLink(first)).status).toBe(200);
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2030, 10, 9, 12, 2));
  expect((await fetchLink(second)).status).toBe(200);
  expect((await callRows()).map((row) => [row.tool, row.link_used_at])).toEqual([
    ["get_attachment", Date.UTC(2030, 10, 9, 12, 2)],
    ["get_approval", null],
    ["get_approval", null],
  ]);
  vi.restoreAllMocks();
  const owner = await Effect.runPromise(readOwner(env.DB));
  const activity = await Effect.runPromise(
    readActivity(
      env.DB,
      { generation: owner.generation, email: OWNER_EMAIL as never },
      { filter: { kind: "account", id: f.personal.id as never }, before: null },
      Date.now(),
    ),
  );
  expect(activity.records.map((record) => [record.tool?.name, record.linkUsedOn])).toEqual([
    ["get_attachment", "Sat, Nov 9, 2030 at 12:02 UTC"],
  ]);
});

it("issues no link when the owner sets the tool to ask while Gmail answers, with another account still allowed", async () => {
  const f = await allowedAttachment();
  await permission(f, f.northwind, true, "get_attachment");
  const raw = serveAttachment();
  google.messageAnswers.set(MESSAGE, async () => {
    expect(await (await setting(f, "ask")).json()).toEqual({ outcome: "ok" });
    return Response.json(raw);
  });
  await fileError(await download(f, {}, null), "server_unavailable", /./);
  expect(await downloads()).toEqual([]);
});

it("gives links for an account that the owner removed and connected again", async () => {
  const f = await allowedAttachment();
  expect(await (await f.mcp.browser.post(`/accounts/${f.personal.id}/remove`)).json()).toEqual({
    outcome: "ok",
  });
  const again = await seedAccount({ name: "Personal", email: PERSONAL });
  await permission(f, again, true, "get_attachment");
  serveAttachment();
  const out = await blocks(await download(f, {}, null));
  expect((await fetchLink(linkOf(out))).status).toBe(200);
});
