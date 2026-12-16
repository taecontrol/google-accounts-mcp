import { Effect, Schema } from "effect";
import type { Config } from "../config";
import { Unavailable } from "../db";
import { activeWhere } from "../connections/store";
import { FileRef, putFile, type FileData } from "../files/store";
import type { CallId } from "../calls/store";
import type { CallContext } from "../mcp/call";
import type { Owner } from "../owner/owner";
import { open, seal, type Sealed } from "../seal";

export const DOWNLOAD_LIFETIME = 15 * 60_000;
export type DownloadSource =
  | { readonly file: FileData }
  | { readonly ref: FileRef; readonly until: number };
type LinkContext = { db: D1Database; files: KVNamespace; config: Config; owner: Owner };
const usable = () => `link_hash = ?1 AND generation = ?2 AND expires_at > ?3 AND EXISTS (
  SELECT 1 FROM connections c WHERE c.id = downloads.connection_id AND c.generation = downloads.generation
  AND ${activeWhere({ now: "?3", ownerEmail: "?4" })})`;
const context = (link: string) => `${link}:download`;
const hashOf = async (link: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(link))),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

export const createDownload = (ctx: CallContext, call: CallId, source: DownloadSource) =>
  Effect.tryPromise({
    try: async () => {
      const link = crypto.randomUUID();
      const expiresAt = Math.min(
        ctx.now() + DOWNLOAD_LIFETIME,
        "until" in source ? source.until : Infinity,
      );
      const ref =
        "ref" in source
          ? source.ref
          : await Effect.runPromise(putFile(ctx.files, source.file, expiresAt));
      const sealed = await seal(ctx.config.tokenKey, context(link), JSON.stringify(ref));
      const row = await ctx.db
        .prepare(`INSERT INTO downloads (link_hash,generation,connection_id,call_id,expires_at,file)
      SELECT ?1,?2,c.id,?3,?4,?5 FROM connections c WHERE c.id = ?6 AND c.generation = ?2
      AND ?4 > ?7 AND ${activeWhere({ now: "?7", ownerEmail: "?8" })} RETURNING link_hash`)
        .bind(
          await hashOf(link),
          ctx.owner.generation,
          call,
          expiresAt,
          sealed,
          ctx.connection.connectionId,
          ctx.now(),
          ctx.owner.email,
        )
        .first();
      return row ? { link, expiresAt } : null;
    },
    catch: () => new Unavailable(),
  });

export const takeDownload = (ctx: LinkContext, link: string, now: number) =>
  Effect.tryPromise({
    try: async () => {
      const values = [await hashOf(link), ctx.owner.generation, now, ctx.owner.email] as const;
      const [, taken] = await ctx.db.batch([
        ctx.db
          .prepare(
            `UPDATE calls SET link_used_at = ?3 WHERE id = (SELECT call_id FROM downloads WHERE ${usable()})`,
          )
          .bind(...values),
        ctx.db.prepare(`DELETE FROM downloads WHERE ${usable()} RETURNING file`).bind(...values),
      ]);
      const row = taken!.results[0] as { file: string } | undefined;
      if (!row) return null;
      const opened = await open(ctx.config.tokenKey, context(link), row.file as Sealed);
      if (!opened.ok) throw new Unavailable();
      return Schema.decodeUnknownSync(FileRef)(JSON.parse(opened.value));
    },
    catch: () => new Unavailable(),
  });

export const cleanupDownloadsStatement = (db: D1Database, now: number) =>
  db.prepare("DELETE FROM downloads WHERE expires_at <= ?1").bind(now);
