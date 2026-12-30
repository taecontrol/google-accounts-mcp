import { Effect, Schema } from "effect";
import { ToolFailure } from "../mcp/failures";
import { hasHtmlFormatting, htmlToText } from "./html";

const MAX_DESCRIPTION = 8_000;
export const DESCRIPTION_EXPECTS =
  "plain text of at most 8,000 UTF-8 bytes after HTML encoding, counting each line break, tab, quote, and backslash as 2, without other control characters";

const descriptionForGoogle = (text: string): string =>
  /[<>&]/.test(text)
    ? `<span>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>")}</span>`
    : text;

export const descriptionSize = (text: string): number => {
  const sent = descriptionForGoogle(text);
  return new TextEncoder().encode(sent).byteLength + (sent.match(/[\n\t"\\]/g)?.length ?? 0);
};

export const Description = Schema.String.check(
  Schema.makeFilter((text) => !/\p{Cc}/u.test(text.replaceAll("\n", "").replaceAll("\t", ""))),
  Schema.makeFilter((text) => descriptionSize(text) <= MAX_DESCRIPTION),
);

export const plainDescription = (text: string): Effect.Effect<string, ToolFailure> =>
  hasHtmlFormatting(text)
    ? Effect.tryPromise({
        try: () => htmlToText(text),
        catch: () => new ToolFailure({ code: "google_unavailable" }),
      })
    : Effect.succeed(text);

export const checkedDescription = (text: string): Effect.Effect<string, ToolFailure> =>
  Effect.gen(function* () {
    const encoded = descriptionForGoogle(text);
    if ((yield* plainDescription(encoded)) !== text)
      return yield* Effect.fail(
        new ToolFailure({
          code: "invalid_arguments",
          field: {
            name: "description",
            expects:
              "text that Google Calendar can keep exactly: remove tabs, repeated spaces, leading or trailing whitespace, and line breaks that collapse in HTML",
          },
        }),
      );
    return encoded;
  });
