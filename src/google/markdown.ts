import MarkdownIt, { type Token } from "markdown-it";

const markdown = new MarkdownIt("zero").enable(["list", "emphasis", "link", "newline", "escape"]);
markdown.validateLink = () => true;
const ALLOWED_LINK = /^(?:https:\/\/|mailto:)/i;

export const MARKDOWN_EXPECTS = "Markdown whose links start with https:// or mailto:";

const parse = (source: string) => markdown.parse(source, {});

export const markdownLinksAllowed = (source: string): boolean =>
  parse(source).every(
    (token) =>
      token.type !== "inline" ||
      (token.children ?? []).every(
        (child) =>
          child.type !== "link_open" || ALLOWED_LINK.test(String(child.attrGet("href") ?? "")),
      ),
  );

const inlineText = (token: Token): string => {
  let text = "";
  const links: Array<{ href: string; start: number }> = [];
  for (const child of token.children ?? []) {
    if (child.type === "text") text += child.content;
    else if (child.type === "softbreak") text += " ";
    else if (child.type === "hardbreak") text += "\n";
    else if (child.type === "link_open")
      links.push({
        href: markdown.normalizeLinkText(String(child.attrGet("href") ?? "")),
        start: text.length,
      });
    else if (child.type === "link_close") {
      const link = links.pop()!;
      const label = text.slice(link.start);
      if (label !== link.href && `mailto:${label}` !== link.href) text += ` (${link.href})`;
    }
  }
  return text;
};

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
        .split("\n")
        .forEach((line, index) => {
          if (index === 0 && item?.marker) {
            lines.push(item.indent + item.marker + line);
            item.marker = null;
          } else lines.push(indent + line);
        });
    }
  }
  return lines.join("\n");
};

export const markdownBody = (source: string): { body: string; html: string } => {
  const tokens = parse(source);
  return {
    body: plainText(tokens),
    html: markdown.renderer.render(tokens, markdown.options, {}),
  };
};
