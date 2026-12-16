# ADR-0024: Give attachments to other clients by a single-use link

Date: 2026-12-16
Status: Accepted

## Context

`get_attachment` gave any file only to Claude Code, as an embedded resource. Other clients got images and text inline and `attachment_not_readable` for everything else, so an agent outside Claude Code could not open a PDF or a Word file at all. Issue #27 rejected a download link because "it adds an address that returns private mail to whoever holds it"; it then weighed the link only to raise the size limit past 12 MB. Agents the owner runs in other clients have a shell and need the original file to keep or convert it.

## Decision

For every client except Claude Code, the result's JSON carries `download`: a URL under `/downloads/` and its `expires_at`. Images and text still also come inline. A link follows the owner's current setting for `get_attachment` on its account: it is issued, and later works, only while the connection holds that permission, the account is connected, and either the setting allows without asking or the link came from an approved call. Setting the tool to ask ends links issued without approval; setting it to Not allowed, removing the account, or ending the connection ends every link. It gives its file once: the GET deletes its row in the same D1 batch that records `calls.link_used_at` on the `get_attachment` call, and the Activity page shows that time under the call's account. A link from `get_approval` marks the approved `get_attachment` call, so a file collected twice shows its last use there, and each collection stays visible as its own `get_approval` call. It ends after 15 minutes, or at the end of the approval's result hour when it came from `get_approval`, and at an owner reset. A grant that OAuth revokes on its own, such as after a replayed code, leaves the connection row active, so its links last until they expire. D1 holds only the SHA-256 of the link's secret, and the file reference is sealed with the secret as context, so a copy of the table cannot use a link. The file is encrypted with its own key under ADR-0011. A link from an approval reuses the stored file. The answer forces a download (`Content-Disposition: attachment`, a sandboxing CSP, `nosniff`), because the bytes come from a sender.

## Consequences

Any agent that can send an HTTP request gets the original bytes of any type, up to the same 12 MB. Whoever holds an unused link within its 15 minutes can read the file; a later GET by the agent then answers 404, and the owner sees the use time in Activity. The deploy needs `/downloads/*` in the Cloudflare Access Bypass application, which `pnpm run deploy` checks.

## Alternatives considered

- **Embed the file for every client.** Claude chat refuses non-image resources, and other clients would put megabytes of base64 into the model's context.
- **Convert documents to text on the server.** It works without a shell but loses the original file, which the owner's agents need to store and convert.
