import { Result } from "effect";
import { readConfig, type Config } from "../config";
import type { GatedEnv } from "../owner/gate";
import type { Owner } from "../owner/owner";

export const UPLOAD_PATH = "/uploads/";
export const DOWNLOAD_PATH = "/downloads/";

export type FileLinkContext = { db: D1Database; files: KVNamespace; config: Config; owner: Owner };

export const fileLinkError = (status: number, code: string, message: string) =>
  Response.json({ code, message }, { status, headers: { "Cache-Control": "no-store" } });

export const fileLinkUnavailable = (message: string) =>
  fileLinkError(503, "server_unavailable", message);

export async function serveFileLink(
  env: GatedEnv,
  unavailableMessage: string,
  respond: (ctx: FileLinkContext) => Promise<Response>,
): Promise<Response> {
  const config = readConfig(env);
  if (Result.isFailure(config)) return fileLinkUnavailable(unavailableMessage);
  const ctx = {
    db: env.DB,
    files: env.FILES_KV,
    config: config.success,
    owner: { generation: env.ownerGeneration, email: config.success.ownerEmail },
  };
  try {
    return await respond(ctx);
  } catch {
    return fileLinkUnavailable(unavailableMessage);
  }
}
