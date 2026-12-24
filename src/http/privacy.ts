import { renderPage } from "../pages/render";

type Handler = (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;

export const withPrivacyPage =
  (inner: Handler): Handler =>
  (request, env, ctx) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/privacy") {
      if (request.method !== "GET" && request.method !== "HEAD")
        return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
      const page = renderPage({ _tag: "Privacy" });
      return request.method === "HEAD" ? new Response(null, page) : page;
    }
    if (pathname.startsWith("/privacy/")) return new Response("Not found", { status: 404 });
    return inner(request, env, ctx);
  };
