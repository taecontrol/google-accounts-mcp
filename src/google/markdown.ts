import MarkdownIt, { type Token } from "markdown-it";

const markdown = new MarkdownIt("zero").enable(["list", "emphasis", "link", "escape"]);
markdown.validateLink = () => true;
const ALLOWED_LINK = /^(?:https:\/\/|mailto:)/i;
const MAX_LIST_DEPTH = 5;

export type BodyFormat = "plain" | "markdown";
export const MARKDOWN_EXPECTS = `Markdown whose links start with https:// or mailto: and whose lists nest at most ${MAX_LIST_DEPTH} deep`;

const parse = (source: string) => markdown.parse(source, {});
const hrefOf = (token: Token) => String(token.attrGet("href") ?? "");

const inlineText = (token: Token) => {
  let text = "";
  const links: Array<{ label: string; href: string }> = [];
  const open: Array<{ href: string; start: number }> = [];
  for (const child of token.children ?? []) {
    if (child.type === "text") text += child.content.replace(/[ \t]*\n[ \t]*/g, " ");
    else if (child.type === "hardbreak") text += "\n";
    else if (child.type === "link_open") open.push({ href: hrefOf(child), start: text.length });
    else if (child.type === "link_close") {
      const link = open.pop()!;
      const label = text.slice(link.start);
      links.push({ label, href: link.href });
      if (label !== link.href && `mailto:${label}` !== link.href) text += ` (${link.href})`;
    }
  }
  return { text, links };
};

const listDepth = (tokens: readonly Token[]) => {
  let depth = 0;
  let deepest = 0;
  for (const token of tokens) {
    if (token.type === "bullet_list_open" || token.type === "ordered_list_open")
      deepest = Math.max(deepest, ++depth);
    else if (token.type === "bullet_list_close" || token.type === "ordered_list_close") depth--;
  }
  return deepest;
};

export const markdownAllowed = (source: string): boolean => {
  const tokens = parse(source);
  return (
    listDepth(tokens) <= MAX_LIST_DEPTH &&
    tokens.every(
      (token) =>
        token.type !== "inline" ||
        (token.children ?? []).every(
          (child) => child.type !== "link_open" || ALLOWED_LINK.test(hrefOf(child)),
        ),
    )
  );
};

export const markdownLinks = (source: string): Array<{ label: string; href: string }> =>
  parse(source).flatMap((token) => (token.type === "inline" ? inlineText(token).links : []));

const plainText = (tokens: readonly Token[]): string => {
  const lines: string[] = [];
  const lists: Array<{ ordered: boolean; next: number }> = [];
  const items: Array<{ marker: string | null; indent: string }> = [];
  let indent = "";
  const blank = () => {
    if (lines.length && lines.at(-1) !== "") lines.push("");
  };
  for (const token of tokens) {
    if (token.type === "paragraph_open" && !token.hidden) blank();
    else if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
      if (!lists.length) blank();
      lists.push({
        ordered: token.type === "ordered_list_open",
        next: Number(token.attrGet("start") ?? 1),
      });
    } else if (token.type === "bullet_list_close" || token.type === "ordered_list_close")
      lists.pop();
    else if (token.type === "list_item_open") {
      const list = lists.at(-1)!;
      const parent = items.at(-1);
      if (parent?.marker) {
        lines.push(parent.indent + parent.marker.trimEnd());
        parent.marker = null;
      }
      const marker = list.ordered ? `${list.next++}. ` : "- ";
      items.push({ marker, indent });
      indent += " ".repeat(marker.length);
    } else if (token.type === "list_item_close") {
      const item = items.pop()!;
      if (item.marker !== null) lines.push(item.indent + item.marker.trimEnd());
      indent = item.indent;
    } else if (token.type === "inline") {
      const item = items.at(-1);
      inlineText(token)
        .text.split("\n")
        .forEach((line, index) => {
          if (index === 0 && item?.marker) {
            lines.push(item.indent + item.marker + line);
            item.marker = null;
          } else lines.push(indent + line);
        });
    }
  }
  return lines.join("\r\n");
};

export const formattedBody = (args: {
  readonly body: string;
  readonly format?: BodyFormat | undefined;
}): { body: string; html?: string } => {
  if (args.format !== "markdown") return { body: args.body };
  const tokens = parse(args.body);
  return {
    body: plainText(tokens),
    html: markdown.renderer.render(tokens, markdown.options, {}).replaceAll("\n", "\r\n"),
  };
};
