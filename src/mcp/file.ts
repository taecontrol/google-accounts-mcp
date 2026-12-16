import { Buffer } from "node:buffer";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import type { FileData, FileRef } from "../files/store";
import { isoSeconds } from "../approvals/model";
import type { CallId } from "../calls/store";
import { createDownload } from "../downloads/store";
import { DOWNLOAD_PATH } from "../downloads/link";
import type { CallContext } from "./call";
import { ToolFailure } from "./failures";

export const MAX_ATTACHMENT_BYTES = 12_000_000;
export class WithFile {
  constructor(
    readonly value: unknown,
    readonly file: FileData,
    readonly account: string,
    readonly kept: {
      readonly ref: FileRef;
      readonly until: number;
      readonly call: CallId;
    } | null = null,
  ) {}
}
export type Reader = { client: string | null };
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const base64Of = (file: FileData) =>
  Buffer.from(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength).toString("base64");
const textOf = (file: FileData): string | null => {
  let utf8: string | undefined;
  try {
    utf8 = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
  } catch {}
  if (
    utf8 !== undefined &&
    (file.charset === null || (!utf8.includes("\u0000") && !utf8.includes("\u001b")))
  )
    return utf8;
  if (file.charset !== null) {
    try {
      return new TextDecoder(file.charset, { fatal: true }).decode(file.bytes);
    } catch {}
  }
  return null;
};
const inline = (file: FileData): CallToolResult["content"] => {
  const type = file.type.toLowerCase();
  if (IMAGE_TYPES.includes(type)) return [{ type: "image", data: base64Of(file), mimeType: type }];
  const text = type.startsWith("text/") ? textOf(file) : null;
  return text === null ? [] : [{ type: "text", text }];
};
export const contentOf = async (
  ctx: CallContext,
  call: CallId,
  value: unknown,
): Promise<CallToolResult["content"]> => {
  if (!(value instanceof WithFile)) return [{ type: "text", text: JSON.stringify(value) }];
  const { file } = value;
  if (ctx.reader.client === "claude-code")
    return [
      { type: "text", text: JSON.stringify(value.value) },
      {
        type: "resource",
        resource: {
          uri: `attachment://file/${encodeURIComponent(file.filename.toWellFormed())}`,
          mimeType: file.type,
          blob: base64Of(file),
        },
      },
    ];
  const created = await Effect.runPromise(
    createDownload(ctx, value.kept?.call ?? call, value.account, value.kept ?? { file }),
  ).catch(() => null);
  if (!created) throw new ToolFailure({ code: "server_unavailable" });
  const download = {
    url: `${ctx.origin}${DOWNLOAD_PATH}${created.link}`,
    expires_at: isoSeconds(created.expiresAt),
  };
  return [
    { type: "text", text: JSON.stringify({ ...(value.value as object), download }) },
    ...inline(file),
  ];
};
