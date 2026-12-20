import { Effect } from "effect";
import { isoSeconds } from "../approvals/model";
import { charsetOf } from "../google/attachment";
import { fileFields, MAX_MAIL_BYTES } from "../google/mail";
import { fileLinkError, serveFileLink, UPLOAD_PATH } from "../http/file-link";
import type { Fetch } from "../owner/gate";
import { liveLink, isUuid, storeFile } from "./store";

const unavailableMessage = "The server could not store the file. Try again with a new upload link.";
const missing = () =>
  fileLinkError(
    404,
    "upload_link_not_available",
    "This upload link is not available. A link takes one file, once, before it expires. If your upload did not answer with an upload ID, call create_upload_link for a new link.",
  );
const tooLarge = () =>
  fileLinkError(
    413,
    "upload_too_large",
    `The file is larger than the limit of ${MAX_MAIL_BYTES.toLocaleString("en-US")} bytes.`,
  );
const filenameOf = (raw: string): string | null => {
  try {
    const name = decodeURIComponent(raw);
    // oxlint-disable-next-line no-control-regex -- File names cannot contain controls or path separators.
    return name && Array.from(name).length <= 200 && !/[\u0000-\u001f\u007f-\u009f/\\]/.test(name)
      ? name
      : null;
  } catch {
    return null;
  }
};
export const mediaType = (value: string | null) => {
  const type = (value ?? "").split(";")[0]!.trim().toLowerCase();
  return type.length <= 100 && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(type)
    ? type
    : "application/octet-stream";
};
export const withUploadLink =
  (inner: Fetch): Fetch =>
  async (request, env, execution) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(UPLOAD_PATH)) return inner(request, env, execution);
    const [link, ...rest] = url.pathname.slice(UPLOAD_PATH.length).split("/");
    if (request.method !== "PUT" || !isUuid(link)) return missing();
    return serveFileLink(env, unavailableMessage, async (ctx) => {
      if (!(await Effect.runPromise(liveLink(ctx, link, Date.now())))) return missing();
      const filename = filenameOf(rest.join("/"));
      if (filename === null)
        return fileLinkError(
          400,
          "invalid_upload",
          `Put the file's name after the link, as in ${url.origin}${UPLOAD_PATH}${link}/report.pdf.`,
        );
      const contentType = (request.headers.get("Content-Type") ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      if (
        contentType.startsWith("multipart/") ||
        contentType === "application/x-www-form-urlencoded"
      )
        return fileLinkError(
          400,
          "invalid_upload",
          `Send the file's bytes as the body of the PUT request, not as a form. With curl: curl -T <path> '${request.url}'.`,
        );
      const length = request.headers.get("Content-Length");
      const capacity = length === null ? MAX_MAIL_BYTES : Number(length);
      if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > MAX_MAIL_BYTES)
        return tooLarge();
      const buffer = new Uint8Array(capacity);
      let size = 0;
      const reader = request.body?.getReader();
      if (reader) {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          if (next.value.byteLength > capacity - size) {
            await reader.cancel();
            return tooLarge();
          }
          buffer.set(next.value, size);
          size += next.value.byteLength;
        }
      }
      reader?.releaseLock();
      const bytes = buffer.subarray(0, size);
      const fields = fileFields({ filename, type: mediaType(request.headers.get("Content-Type")) });
      const charset = charsetOf(request.headers.get("Content-Type") ?? "");
      const stored = await Effect.runPromise(
        storeFile(ctx, link, { ...fields, bytes, charset }, Date.now()),
      );
      return stored
        ? Response.json(
            {
              upload: stored.upload,
              ...fields,
              ...(charset ? { charset } : {}),
              size,
              expires_at: isoSeconds(stored.expiresAt),
            },
            { status: 201, headers: { "Cache-Control": "no-store" } },
          )
        : missing();
    });
  };
