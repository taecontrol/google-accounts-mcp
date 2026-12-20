import { Effect, Result } from "effect";
import { readConfig } from "../config";
import { DOWNLOAD_PATH, fileLinkUnavailable, UPLOAD_PATH } from "../http/file-link";
import type { Page } from "../pages/page";
import { renderPage } from "../pages/render";
import { isLocked, readOwner, type Generation } from "./owner";

export type GatedEnv = Env & { readonly ownerGeneration: Generation };

export type Fetch = (
  request: Request,
  env: GatedEnv,
  ctx: ExecutionContext,
) => Response | Promise<Response>;

function refuse(request: Request, page: Page): Response {
  const path = new URL(request.url).pathname;
  if (path.startsWith(UPLOAD_PATH) || path.startsWith(DOWNLOAD_PATH))
    return fileLinkUnavailable("The server is unavailable. The owner must check its setup.");
  if (path === "/mcp") return new Response("Service unavailable", { status: 503 });
  if (path.startsWith("/oauth/") || path.startsWith("/.well-known/")) {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503 });
  }
  return renderPage(page, { status: 503 });
}

export const withOwnerGate =
  (inner: Fetch) =>
  async (request: Request, env: Env, ctx: ExecutionContext): Promise<Response> => {
    const config = readConfig(env);
    if (Result.isFailure(config))
      return refuse(request, { _tag: "SetupIncomplete", names: config.failure.names });
    const owner = await Effect.runPromise(Effect.result(readOwner(env.DB)));
    if (Result.isFailure(owner)) return refuse(request, { _tag: "Unavailable" });
    if (isLocked(owner.success, config.success)) return refuse(request, { _tag: "Mismatch" });
    return inner(request, { ...env, ownerGeneration: owner.success.generation }, ctx);
  };
