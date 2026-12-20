import { Effect } from "effect";
import { getFile } from "../files/store";
import {
  DOWNLOAD_PATH,
  fileLinkError,
  fileLinkUnavailable,
  serveFileLink,
} from "../http/file-link";
import type { Fetch } from "../owner/gate";
import { isUuid } from "../uploads/store";
import { mediaType } from "../uploads/link";
import { takeDownload } from "./store";

const missing = () =>
  fileLinkError(
    404,
    "download_link_not_available",
    "This download link is not available. A link gives its file once, before it expires, while its connection is active. Call get_attachment again for a new link.",
  );
const unavailableMessage =
  "The server could not read the file. Call get_attachment again for a new link.";
const disposition = (filename: string) =>
  filename
    ? `attachment; filename*=UTF-8''${encodeURIComponent(filename.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`
    : "attachment";
export const withDownloadLink =
  (inner: Fetch): Fetch =>
  async (request, env, execution) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(DOWNLOAD_PATH)) return inner(request, env, execution);
    const link = url.pathname.slice(DOWNLOAD_PATH.length);
    if (!isUuid(link)) return missing();
    if (request.method !== "GET")
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    return serveFileLink(env, unavailableMessage, async (ctx) => {
      const ref = await Effect.runPromise(takeDownload(ctx, link, Date.now()));
      if (!ref) return missing();
      const file = await Effect.runPromise(getFile(ctx.files, ref));
      if (!file) return fileLinkUnavailable(unavailableMessage);
      return new Response(file.bytes, {
        headers: {
          "Content-Type": `${mediaType(file.type)}${file.charset && /^[\w.:-]+$/.test(file.charset) ? `; charset=${file.charset}` : ""}`,
          "Content-Disposition": disposition(file.filename),
          "Content-Security-Policy": "sandbox; default-src 'none'",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    });
  };
