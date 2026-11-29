import { Effect, Schema } from "effect";
import type { Send } from "../mcp/tools";
import { ToolFailure } from "../mcp/failures";

export const REQUESTS_AT_ONCE = 5;

export const googleRequest =
  (
    url: string,
    options: Pick<RequestInit, "method" | "headers" | "body"> & { json?: unknown } = {},
  ): Parameters<Send>[0] =>
  (token, signal) => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const json = "json" in options;
    if (json) headers.set("Content-Type", "application/json");
    return new Request(url, {
      method: options.method,
      headers,
      body: json ? JSON.stringify(options.json) : options.body,
      redirect: "manual",
      signal,
    });
  };

export const readJson = <A>(
  response: Response,
  schema: Schema.Codec<A, unknown>,
  failure: () => ToolFailure,
) =>
  Effect.tryPromise({ try: (): Promise<unknown> => response.json(), catch: failure }).pipe(
    Effect.flatMap((body) =>
      Schema.decodeUnknownEffect(schema)(body).pipe(Effect.mapError(failure)),
    ),
  );

const unavailable = () => new ToolFailure({ code: "google_unavailable" });

export const decodeResponse = <A>(
  response: Response,
  schema: Schema.Codec<A, unknown>,
  refused: (status: number) => ToolFailure = unavailable,
) =>
  Effect.gen(function* () {
    if (!response.ok) return yield* Effect.fail(refused(response.status));
    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: () => new ToolFailure({ code: "google_unavailable", unknown: true }),
    });
    const body = yield* Effect.try({ try: (): unknown => JSON.parse(text), catch: unavailable });
    return yield* Schema.decodeUnknownEffect(schema)(body).pipe(Effect.mapError(unavailable));
  });

export const getFrom =
  (base: string) =>
  <A>(
    send: Send,
    path: string,
    schema: Schema.Codec<A, unknown>,
    refused: (status: number) => ToolFailure = unavailable,
  ) =>
    send(googleRequest(`${base}/${path}`)).pipe(
      Effect.flatMap((response) => decodeResponse(response, schema, refused)),
    );
