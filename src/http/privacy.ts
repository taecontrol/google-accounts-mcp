import { renderPage } from "../pages/render";

type Handler = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

export const withPrivacyPage =
  (inner: Handler): Handler =>
  (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/privacy") return renderPage({ _tag: "Privacy" });
    if (pathname.startsWith("/privacy/")) return new Response("Not found", { status: 404 });
    return inner(request, env, ctx);
  };
