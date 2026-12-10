# ADR-0023: Send Markdown bodies as limited HTML with a plain copy

Date: 2026-12-10
Status: Accepted

## Context

`create_draft`, `send_message`, and `send_reply` wrote every body as one `text/plain` part. Mail apps show plain text as written, so an agent's list items reached clients as hyphens, and line breaks an agent put inside a paragraph stayed where it put them. The owner sends these mails to clients and needs them to look like mail written in Gmail. Gmail accepts any RFC 2822 MIME message, so a body can carry HTML. Agent-written HTML is a risk on its own: hidden text, remote images that track the reader, and links whose visible text differs from their address would all reach the recipient, but ADR-0005 requires the approval page to bind every written value, and the page shows text, not rendered HTML.

## Decision

The three tools take `format`: `plain`, the default and the earlier behavior, or `markdown`. A Markdown body is converted on the server with a fixed subset: paragraphs, bullet and numbered lists nested at most five deep, bold, italic, line breaks marked with a backslash, and links whose address starts with `https://` or `mailto:`. Any other link address, or a deeper list, refuses the call; the parser would otherwise drop the text after a list it cannot nest. Every other construct, including raw HTML, stays escaped text, but a link inside it, such as in a code span, still works, and image syntax becomes a link, never an image. Line breaks inside a paragraph join, so the mail app wraps the text. The mail holds the HTML and a plain text copy derived from the same parse as `multipart/alternative`, and attachments wrap it in `multipart/mixed`. The approval page shows the agent's Markdown source and, from the same parse, each link's exact address, because Markdown can decode an address differently from how its source reads. A note says the mail holds the body as HTML and plain text. The size limit counts both versions, both before approval and when the mail is built.

## Consequences

Agents can produce real lists and wrapped paragraphs without supplying markup the owner cannot review. The server owns a Markdown dependency (`markdown-it`) and its subset. Agents cannot use headings, images, tables, colors, or fonts; widening the subset needs the same review against the approval page. The page shows source rather than the rendered mail, so the owner judges content, not appearance. A plain body is built exactly as before, and choosing a format makes a different call for the same-call rule.

## Alternatives considered

- **Accept HTML from the agent.** It allows any look, but the server would have to sanitize arbitrary markup and the approval page could not show what the recipient sees.
- **Render Markdown in every body.** One less field, but a plain body with `*` or `_` would change meaning without the agent asking for it.
