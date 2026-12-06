import { limitRequestBody } from "../http/body-limit";
import { APP_LABELS, type App } from "../connections/model";
import type { GatedEnv } from "../owner/gate";

const clients: Readonly<Record<string, { app: App; callbacks: readonly string[] | null }>> = {
  "https://claude.ai/oauth/mcp-oauth-client-metadata": {
    app: "claude-hosted",
    callbacks: ["https://claude.ai/api/mcp/auth_callback"],
  },
  "https://claude.ai/oauth/claude-code-client-metadata": {
    app: "claude-code",
    callbacks: null,
  },
  "https://chatgpt.com/oauth/client.json": {
    app: "chatgpt",
    callbacks: ["https://chatgpt.com/connector_platform_oauth_redirect"],
  },
  "https://cursor.com/oauth/mcp-client.json": {
    app: "cursor",
    callbacks: [
      "https://www.cursor.com/agents/mcp/oauth/callback",
      "https://www.cursor.com/bot/mcp/oauth/callback",
      "https://grok.com/connectors-oauth-exchange-code/",
      "http://localhost:8787/callback",
      "http://127.0.0.1:8787/callback",
    ],
  },
  "https://grok.com/oauth/mcp-client.json": {
    app: "grok",
    callbacks: [
      "https://grok.com/connectors-oauth-exchange-code/",
      "https://console.x.ai/connectors-oauth-exchange-code/",
      "http://localhost:8787/callback",
      "http://127.0.0.1:8787/callback",
    ],
  },
};
const redirectedOrigins: Readonly<Record<string, string>> = {
  "https://www.cursor.com": "https://cursor.com",
};
function clientFor(id: string) {
  return Object.hasOwn(clients, id) ? clients[id]! : null;
}
export interface AcceptedClient {
  readonly app: App;
  readonly label: (typeof APP_LABELS)[App];
  readonly callback: URL;
  readonly formAction: readonly string[];
  readonly local: boolean;
}
export const appForClientId = (id: string): App | null => clientFor(id)?.app ?? null;
export function acceptAuthorize(clientId: string, redirectUri: string): AcceptedClient | null {
  const client = clientFor(clientId);
  if (!client) return null;
  if (client.callbacks === null) {
    const match = /^http:\/\/(localhost|127\.0\.0\.1):([0-9]+)\/callback$/.exec(redirectUri);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 65535) return null;
  } else if (!client.callbacks.includes(redirectUri)) return null;
  const callback = new URL(redirectUri);
  return {
    app: client.app,
    label: APP_LABELS[client.app],
    callback,
    formAction: Object.hasOwn(redirectedOrigins, callback.origin)
      ? [callback.origin, redirectedOrigins[callback.origin]!]
      : [callback.origin],
    local: callback.hostname === "localhost" || callback.hostname === "127.0.0.1",
  };
}
function unverifiedIssuer(assertion: string): string | null {
  try {
    const parts = assertion.split(".");
    if (parts.length !== 3 || parts.some((p) => !p)) return null;
    const b64 = parts[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(
      atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=")),
      (c) => c.charCodeAt(0),
    );
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return value !== null &&
      typeof value === "object" &&
      "iss" in value &&
      typeof value.iss === "string" &&
      value.iss.length > 0
      ? value.iss
      : null;
  } catch {
    return null;
  }
}
const invalidClient = () =>
  Response.json(
    { error: "invalid_client", error_description: "Client authentication failed" },
    { status: 401, headers: { "Cache-Control": "no-store", Pragma: "no-cache" } },
  );
export async function screenTokenRequest(request: Request): Promise<Request | Response> {
  try {
    const bounded = await limitRequestBody(request);
    if (bounded instanceof Response) return bounded;
    request = bounded;
  } catch {
    return invalidClient();
  }
  if (
    request.headers.has("Authorization") ||
    request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !==
      "application/x-www-form-urlencoded"
  )
    return invalidClient();
  let form: FormData;
  try {
    form = await request.clone().formData();
  } catch {
    return invalidClient();
  }
  const ids = form.getAll("client_id");
  const assertions = form.getAll("client_assertion");
  if (
    ids.length > 1 ||
    assertions.length > 1 ||
    form.getAll("client_assertion_type").length > 1 ||
    ids[0] === "" ||
    assertions[0] === ""
  )
    return invalidClient();
  const id = ids[0];
  const issuer = typeof assertions[0] === "string" ? unverifiedIssuer(assertions[0]) : null;
  if ((assertions.length && !issuer) || (id !== undefined && issuer !== null && id !== issuer))
    return invalidClient();
  const client = id ?? issuer;
  return typeof client === "string" && appForClientId(client) ? request : invalidClient();
}
type Fetch = (
  request: Request,
  env: GatedEnv,
  ctx: ExecutionContext,
) => Response | Promise<Response>;
export const withClientFilter =
  (inner: Fetch): Fetch =>
  async (request, env, ctx) => {
    if (request.method === "POST" && new URL(request.url).pathname === "/oauth/token") {
      const screened = await screenTokenRequest(request);
      if (screened instanceof Response) return screened;
      request = screened;
    }
    return inner(request, env, ctx);
  };
