import { Effect, Result } from "effect";
import { readConfig } from "../config";
import type { GatedEnv } from "../owner/gate";
import { getFile } from "../files/store";
import { isUuid } from "../uploads/store";
import { mediaType } from "../uploads/link";
import { takeDownload } from "./store";

export const DOWNLOAD_PATH = "/downloads/";
const json = (status: number, code: string, message: string) =>
  Response.json({ code, message }, { status, headers: { "Cache-Control": "no-store" } });
const missing = () =>
  json(
    404,
    "download_link_not_available",
    "This download link is not available. A link gives its file once, before it expires, while its connection is active. Call get_attachment again for a new link.",
  );
const unavailable = () =>
  json(
    503,
    "server_unavailable",
    "The server could not read the file. Call get_attachment again for a new link.",
  );
const disposition = (filename: string) =>
  filename
    ? `attachment; filename*=UTF-8''${encodeURIComponent(filename.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
    : "attachment";
type Fetch = (
  request: Request,
  env: GatedEnv,
  ctx: ExecutionContext,
) => Response | Promise<Response>;
export const withDownloadLink =
  (inner: Fetch): Fetch =>
  async (request, env, execution) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(DOWNLOAD_PATH)) return inner(request, env, execution);
    const link = url.pathname.slice(DOWNLOAD_PATH.length);
    if (!isUuid(link)) return missing();
    if (request.method !== "GET")
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    const config = readConfig(env);
    if (Result.isFailure(config)) return unavailable();
    const ctx = {
      db: env.DB,
      files: env.FILES_KV,
      config: config.success,
      owner: { generation: env.ownerGeneration, email: config.success.ownerEmail },
    };
    try {
      const ref = await Effect.runPromise(takeDownload(ctx, link, Date.now()));
      if (!ref) return missing();
      const file = await Effect.runPromise(getFile(ctx.files, ref));
      if (!file) return unavailable();
      return new Response(file.bytes, {
        headers: {
          "Content-Type": `${mediaType(file.type)}${file.charset && /^[\w.:-]+$/.test(file.charset) ? `; charset=${file.charset}` : ""}`,
          "Content-Disposition": disposition(file.filename),
          "Content-Security-Policy": "sandbox; default-src 'none'",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    } catch {
      return unavailable();
    }
  };
