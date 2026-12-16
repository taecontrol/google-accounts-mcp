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
const permitted = (row: { connection: string; account: string; approved: string }, now: string) =>
  `EXISTS (SELECT 1 FROM permissions p JOIN accounts pa ON pa.id = p.account_id JOIN connections c ON c.id = p.connection_id
  WHERE p.connection_id = ${row.connection} AND p.account_id = ${row.account} AND p.tool = 'get_attachment'
  AND (p.ask = 0 OR ${row.approved} = 1) AND pa.state = 'live' AND pa.generation = ?2 AND c.generation = ?2
  AND ${activeWhere({ now, ownerEmail: "?4" })})`;
const usable = () =>
  `link_hash = ?1 AND generation = ?2 AND expires_at > ?3 AND ${permitted({ connection: "downloads.connection_id", account: "downloads.account_id", approved: "downloads.approved" }, "?3")}`;
const context = (link: string) => `${link}:download`;
const hashOf = async (link: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(link))),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

export const createDownload = (
  ctx: CallContext,
  call: CallId,
  account: string,
  source: DownloadSource,
) =>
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
        .prepare(`INSERT INTO downloads (link_hash,generation,connection_id,account_id,approved,call_id,expires_at,file)
      SELECT ?1,?2,?5,owner_account.id,?6,?7,?8,?9 FROM accounts owner_account
      WHERE owner_account.email = ?10 AND owner_account.generation = ?2 AND owner_account.state = 'live'
      AND ?8 > ?3 AND ${permitted({ connection: "?5", account: "owner_account.id", approved: "?6" }, "?3")} RETURNING link_hash`)
        .bind(
          await hashOf(link),
          ctx.owner.generation,
          ctx.now(),
          ctx.owner.email,
          ctx.connection.connectionId,
          "ref" in source ? 1 : 0,
          call,
          expiresAt,
          sealed,
          account,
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
