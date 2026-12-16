import {
  Attachments,
  alsoOf,
  uploadsOf,
  attachingTools,
  attachmentValues,
  attachedFiles,
  attachmentsDescription,
  attachmentsExpect,
  type Item,
} from "./attachments";
import { createLink } from "../uploads/store";
import { UPLOAD_PATH } from "../uploads/link";
import { DOWNLOAD_PATH } from "../downloads/link";
import { DOWNLOAD_LIFETIME } from "../downloads/store";
import type { Tool as McpTool } from "@modelcontextprotocol/server";
import {
  fileText,
  filesText,
  isoSeconds,
  sameValues,
  viewDate,
  type ViewNote,
  type ViewValue,
} from "../approvals/model";
import { getApproval } from "../approvals/result";
import { Effect, Result, Schema, SchemaIssue } from "effect";
import type { Unavailable } from "../db";
import { accountMessage } from "../accounts/model";
import { listVisibleAccounts } from "../accounts/store";
import { findAttachment, partBytes } from "../google/attachment";
import { MAX_ATTACHMENT_BYTES, WithFile } from "./file";
import { BodyBudget, LIMIT, placeOf, readThread, textOf } from "../google/thread";
import { GmailId, listLabels, MAX_ITEMS, searchThreads, threadSummary } from "../google/gmail";
import {
  changeLabels,
  labelChangeNotes,
  labelChangeValues,
  LABELS_EXPECT,
  MAX_LABELS,
  REFUSED,
  REFUSED_ADD,
} from "../google/organize";
import { deleteMessages, messageValues, restoreMessages, trashMessages } from "../google/trash";
import { readListedTools } from "../permissions/store";
import type { CallContext } from "./call";
import type { Check } from "../once/store";
import { creating, tooLarge, ToolFailure, ViewUnavailable } from "./failures";
import { GROUP_SERVICE, type Group } from "./groups";
import { Duplicate, DUPLICATE_EXPECTS, duplicateValue, nextDuplicate } from "./duplicate";
import { SERVICES, type Service } from "../google/services";
import {
  CalendarId,
  CALENDAR_ID_EXPECTS,
  calendarContext,
  calendarLabel,
  readableCalendar,
  listCalendars,
  MAX_CALENDARS,
  MAX_CALENDARS_CHARACTERS,
} from "../google/calendar";
import {
  TimeText,
  ZoneName,
  parseTime,
  rangeOf,
  viewTime,
  viewRange,
} from "../google/calendar-time";
import {
  DEFAULT_EVENT_LIMIT,
  MAX_EVENT_LIMIT,
  MAX_EVENT_CALENDARS,
  MAX_EVENT_QUERY,
  MAX_EVENT_PAGE,
  EventId,
  EVENT_ID_EXPECTS,
  eventView,
  readEvent,
  searchEvents,
} from "../google/events";
import {
  MAX_AVAILABILITY_CALENDARS,
  MAX_AVAILABILITY_DAYS,
  MAX_BUSY_TIMES,
  availabilityCalendars,
  availabilityRange,
  checkAvailability,
} from "../google/availability";
import {
  CONVERSATION_EXPECTS,
  listConversations,
  MAX_CONVERSATIONS,
  MAX_CONVERSATIONS_CHARACTERS,
  MAX_SPACE_PAGES,
  SPACE_PAGE_SIZE,
} from "../google/chat";
import {
  DEFAULT_READ_LIMIT,
  DEFAULT_SEARCH_LIMIT,
  MAX_READ_LIMIT,
  MAX_SEARCH_LIMIT,
  MAX_SEARCH_TEXT,
  MAX_SENDER,
  MAX_SENDER_NAME,
  MAX_WORDS,
  MESSAGES_LIMIT,
  ReadConversationInput,
  readConversation,
  readValues,
  PAGE_EXPECTS,
  SearchMessagesInput,
  searchMessages,
  searchValues,
  THREAD_EXPECTS,
} from "../google/chat-messages";
import {
  ChatSent,
  MAX_CHAT_TEXT,
  OpenDirectMessageInput,
  openDirectMessage,
  SendChatMessageInput,
  sendChatMessage,
  sendNotes,
  sendValues,
  settleChatMessage,
} from "../google/chat-send";
import { EventResponse, invitation, invitationValues, respondPlan } from "../google/respond";
import { Created, createDraft, readDraft, uploadDraft } from "../google/draft";
import {
  DeleteEventInput,
  UpdateEventInput,
  deletePlan,
  updatePlan,
  runChange,
} from "../google/event-change";
import {
  type BodyFormat,
  formattedBody,
  MARKDOWN_EXPECTS,
  markdownAllowed,
  markdownLinks,
} from "../google/markdown";
import {
  bodyBytes,
  checkMailSize,
  MAX_MAIL_BYTES,
  MAX_SUBJECT,
  mailboxText,
  messageText,
  parseMailbox,
  rawMessage,
  mixedMessage,
  type Mailbox,
  type Outgoing,
} from "../google/mail";
import { replyPlan, type ReplyPlan } from "../google/reply";
import { normalizeEmail } from "../email";
import {
  MAX_BODY_PARTS,
  MAX_REPLY_HEADER,
  MAX_TEXT,
  PAGE_BODY_BYTES,
  shorten,
  unfold,
} from "../google/bounds";
import { sendExisting, sendStaged } from "../google/send";
import { forwardFiles, forwardPlan, MAX_FORWARD_FILES } from "../google/forward";
import { addresses, header, readMessage, attachmentParts, otherParts } from "../google/message";
import { DESCRIPTION_EXPECTS } from "../google/event-write";
import {
  CreateEventInput,
  CreatedEvent,
  createEventPlan,
  insertEvent,
  settleEvent,
} from "../google/event-create";
type AccountExecution<A, S> =
  | {
      run: (
        send: Send,
        account: { email: string },
        args: A,
        context: { confirm: Confirm; approved: ReadonlyArray<ViewValue> | null },
      ) => Effect.Effect<unknown, ToolFailure>;
      create?: never;
      unknown?: never;
      stored?: never;
      answer?: never;
      settle?: never;
      repeated?: never;
    }
  | {
      create: (
        send: Send,
        account: { email: string },
        args: A,
        confirm: Confirm,
        sources: Sources,
        context: { approved: ReadonlyArray<ViewValue> | null; key: string },
      ) => Effect.Effect<S, ToolFailure>;
      stored: Schema.Codec<S, unknown>;
      answer: (stored: S, args: A) => Record<string, unknown>;
      settle?: (read: Send, args: A, key: string) => Effect.Effect<S | null, ToolFailure>;
      defaults: Readonly<Partial<A>>;
      unknown: (email: string, until: number, args: A, checked: Check | null) => string;
      repeated?: (at: string, next: number | null, args: A) => string;
      run?: never;
    };
export type DecodedArgs = { readonly account: string };
export type AccountTool = string & { readonly __accountTool: unique symbol };
export type Send = (
  build: (accessToken: string, signal: AbortSignal) => Request,
) => Effect.Effect<Response, ToolFailure>;
export interface Uploaded {
  filename: string;
  type: string;
  size: number;
  charset?: string | null;
  bytes: Effect.Effect<Uint8Array<ArrayBuffer>, ToolFailure>;
}
export interface Sources {
  from: (account: string) => Send;
  uploads: ReadonlyMap<string, Uploaded>;
}
export type Sending = Send & { readonly __sending: unique symbol };
export type Confirm = { readonly check: Effect.Effect<Sending, ToolFailure>; readonly late: Send };
export type ToolAnnotations =
  | { readOnlyHint: true }
  | { readOnlyHint: false; destructiveHint: boolean; idempotentHint: boolean };
export type Tool =
  | {
      kind: "plain";
      name: "list_accounts" | "get_approval" | "create_upload_link";
      label: string;
      inputSchema?: McpTool["inputSchema"];
      description: string;
      annotations: ToolAnnotations;
      run: (
        ctx: CallContext,
        args: Record<string, unknown> | undefined,
      ) => Effect.Effect<unknown, Unavailable | ToolFailure>;
    }
  | ({
      kind: "account";
      name: AccountTool;
      label: string;
      group: Group;
      irreversible: boolean;
      permissionDescription: string;
      description: string;
      annotations: ToolAnnotations;
      input: Schema.Codec<DecodedArgs, unknown>;
      onExcessProperty: "error" | "ignore";
      expects: Readonly<Record<string, string>>;
      also?: (args: DecodedArgs) => ReadonlyArray<{ account: string; tool: string }>;
      uploads?: (args: DecodedArgs) => ReadonlyArray<string>;
      view: {
        action: string;
        joiner: string;
        empty: string;
        asItIs?: true;
        notes?: (args: DecodedArgs) => ReadonlyArray<ViewNote>;
        values: (
          args: DecodedArgs,
          send: Send,
          sources: Sources,
        ) => Effect.Effect<ReadonlyArray<ViewValue>, ViewUnavailable | ToolFailure>;
      };
    } & AccountExecution<DecodedArgs, unknown>);
type AccountDefinition<A extends DecodedArgs, S> = {
  name: string;
  label: string;
  group: Group;
  irreversible: boolean;
  permissionDescription: string;
  description: string;
  annotations: ToolAnnotations;
  input: Schema.Codec<A, unknown>;
  onExcessProperty?: "error";
  expects: Readonly<Record<keyof A & string, string>>;
  also?: (args: A) => ReadonlyArray<{ account: string; tool: string }>;
  uploads?: (args: A) => ReadonlyArray<string>;
  view: {
    action: string;
    joiner: string;
    asItIs?: true;
    notes?: (args: A) => ReadonlyArray<ViewNote>;
    values: (
      args: A,
      send: Send,
      sources: Sources,
    ) => Effect.Effect<ReadonlyArray<ViewValue>, ViewUnavailable | ToolFailure>;
  };
} & AccountExecution<A, S>;
const accountTool = <A extends DecodedArgs, S = never>(definition: AccountDefinition<A, S>) =>
  ({
    kind: "account",
    ...definition,
    onExcessProperty: definition.onExcessProperty ?? (definition.create ? "error" : "ignore"),
    view: {
      ...definition.view,
      empty: "This call has no other values. The sentence above is the whole call.",
    },
  }) as unknown as Extract<Tool, { kind: "account" }>;
export const decodeArgs = (
  tool: Extract<Tool, { kind: "account" }>,
  args: unknown,
): { ok: true; value: DecodedArgs } | { ok: false; field: string | null; expects?: string } => {
  const result = Schema.decodeUnknownResult(tool.input, {
    onExcessProperty: tool.onExcessProperty,
  })(args);
  if (Result.isSuccess(result)) return { ok: true, value: result.success };
  let issue: unknown = result.failure.issue;
  while (typeof issue === "object" && issue !== null) {
    if ("path" in issue && Array.isArray(issue.path) && typeof issue.path[0] === "string") {
      const extra =
        "issue" in issue &&
        SchemaIssue.isIssue(issue.issue) &&
        issue.issue._tag === "UnexpectedKey";
      return {
        ok: false,
        field: issue.path[0],
        ...(extra ? { expects: "left out: this tool has no such field" } : {}),
      };
    }
    issue =
      "issues" in issue && Array.isArray(issue.issues)
        ? issue.issues[0]
        : "issue" in issue
          ? issue.issue
          : null;
  }
  return { ok: false, field: null };
};
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 25;
const MAX_QUERY = 2000;
const MAX_PAGE = 500;
const LabelIds = Schema.Array(
  Schema.String.check(
    Schema.isBetweenLength(1, 100),
    Schema.isPattern(/^[A-Za-z0-9_-]+$/),
    Schema.makeFilter((id) => !REFUSED.has(id)),
  ),
).check(Schema.isMaxLength(MAX_LABELS));
const labelChange = (args: {
  threads: readonly string[];
  add?: readonly string[];
  remove?: readonly string[];
}) => ({ threads: args.threads, add: args.add ?? [], remove: args.remove ?? [] });
const Mailboxes = Schema.Array(
  Schema.String.check(Schema.makeFilter((value) => parseMailbox(value) !== null)),
);
const mailboxesExpects = "a list of mailboxes, each an address or Name <address>";
const recipientsExpects = "a list of at least one mailbox, each an address or Name <address>";
const messageExpects =
  "a message ID of 1 to 64 letters, digits, hyphens, or underscores from this account";
const Subject = Schema.String.check(
  Schema.isMaxLength(MAX_SUBJECT),
  Schema.isPattern(/^[^\p{Cc}]*$/u),
);
const allowedMarkdown = Schema.makeFilter(
  (args: { readonly body: string; readonly format?: BodyFormat }) =>
    args.format !== "markdown" || markdownAllowed(args.body)
      ? true
      : { path: ["body"], issue: MARKDOWN_EXPECTS },
);
const DraftInput = Schema.Struct({
  account: Schema.String,
  to: Schema.optionalKey(Mailboxes),
  cc: Schema.optionalKey(Mailboxes),
  bcc: Schema.optionalKey(Mailboxes),
  subject: Schema.optionalKey(Subject),
  body: Schema.String,
  format: Schema.optionalKey(Schema.Literals(["plain", "markdown"])),
  attachments: Schema.optionalKey(Attachments),
  reply_to: Schema.optionalKey(GmailId),
  reply_all: Schema.optionalKey(Schema.Boolean),
  duplicate: Schema.optionalKey(Duplicate),
}).check(
  Schema.makeFilter((args) => {
    if (
      args.reply_all &&
      (!args.reply_to || [args.to, args.cc, args.bcc].some((list) => list?.length))
    )
      return { path: ["reply_all"], issue: "requires reply_to and no given recipients" };
    if (args.reply_to && args.subject)
      return { path: ["subject"], issue: "cannot be given for a reply" };
    return true;
  }),
  allowedMarkdown,
);
type DraftArgs = typeof DraftInput.Type;
const draftRecipients = (args: Pick<DraftArgs, "to" | "cc" | "bcc">) => ({
  to: (args.to ?? []).map((text) => parseMailbox(text)!),
  cc: (args.cc ?? []).map((text) => parseMailbox(text)!),
  bcc: (args.bcc ?? []).map((text) => parseMailbox(text)!),
});
const givenRecipients = (boxes: { to: Mailbox[]; cc: Mailbox[]; bcc: Mailbox[] }) =>
  boxes.to.length || boxes.cc.length || boxes.bcc.length ? boxes : null;
const draftMail = (
  args: Pick<DraftArgs, "body" | "format" | "subject">,
  boxes: ReturnType<typeof draftRecipients>,
  plan?: ReplyPlan,
): Outgoing => ({
  ...boxes,
  ...(plan
    ? { to: plan.to, cc: plan.cc, inReplyTo: plan.inReplyTo, references: plan.references }
    : {}),
  subject: plan?.subject ?? args.subject ?? "",
  ...formattedBody(args),
});
const formatNotes = (args: { format?: BodyFormat }): ViewNote[] =>
  args.format === "markdown"
    ? [
        {
          text: "The body is Markdown. The mail holds it as formatted HTML, with a plain text copy for mail apps that show no HTML.",
          warning: false,
        },
      ]
    : [];
const MessagesInput = Schema.Struct({
  account: Schema.String,
  messages: Schema.Array(GmailId).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(MAX_ITEMS),
    Schema.isUnique(),
  ),
});
const SearchEventsInput = Schema.Struct({
  account: Schema.String,
  calendars: Schema.optionalKey(
    Schema.Array(CalendarId).check(Schema.isBetweenLength(1, MAX_EVENT_CALENDARS)),
  ),
  from: TimeText,
  to: TimeText,
  time_zone: Schema.optionalKey(ZoneName),
  query: Schema.optionalKey(Schema.String.check(Schema.isBetweenLength(1, MAX_EVENT_QUERY))),
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_EVENT_LIMIT })),
  ),
  page: Schema.optionalKey(Schema.String.check(Schema.isBetweenLength(1, MAX_EVENT_PAGE))),
}).check(
  Schema.makeFilter((args) => {
    if (args.page !== undefined && (args.calendars?.length ?? 1) > 1)
      return { path: ["page"], issue: "requires exactly one calendar" };
    if (
      args.time_zone !== undefined ||
      (parseTime(args.from).kind === "instant") === (parseTime(args.to).kind === "instant")
    ) {
      const range = rangeOf(args.from, args.to, args.time_zone ?? "UTC");
      if (Result.isFailure(range)) return { path: ["to"], issue: range.failure.field!.expects };
    }
    return true;
  }),
);
const zoneExpects = "UTC or an IANA zone name with a slash, such as America/Bogota";
const instantExpects =
  "an instant YYYY-MM-DDTHH:MM with optional seconds and up to nine fractional second digits, ending in Z or ±HH:MM, with a year from 2000 to 2999";
const CheckAvailabilityInput = Schema.Struct({
  account: Schema.String,
  from: TimeText,
  to: TimeText,
  time_zone: Schema.optionalKey(ZoneName),
  calendars: Schema.optionalKey(
    Schema.Array(CalendarId).check(
      Schema.isBetweenLength(1, MAX_AVAILABILITY_CALENDARS),
      Schema.isUnique(),
    ),
  ),
}).check(
  Schema.makeFilter((args) => {
    const fromInstant = parseTime(args.from).kind === "instant";
    const toInstant = parseTime(args.to).kind === "instant";
    if (args.time_zone !== undefined || fromInstant === toInstant) {
      const range =
        args.time_zone !== undefined || !fromInstant
          ? availabilityRange(args.from, args.to, args.time_zone ?? "UTC")
          : rangeOf(args.from, args.to, "UTC");
      if (Result.isFailure(range)) return { path: ["to"], issue: range.failure.field!.expects };
    }
    return true;
  }),
);
const timeExpects =
  "a valid date or date-time in years 1900 to 2999: YYYY-MM-DD or YYYY-MM-DDTHH:MM[:SS[.fff]], with an optional Z or ±HH:MM offset";
const messagesExpects = {
  account: "a string",
  messages: `a list of 1 to ${MAX_ITEMS} different message IDs that read_thread returned`,
};

const mailHeaderValues = (
  mail: Pick<Outgoing, "to" | "cc" | "bcc" | "subject">,
  from: { recipients: "agent" | "gmail"; subject: "agent" | "gmail" },
): ViewValue[] => {
  const values: ViewValue[] = [];
  for (const [name, recipients] of [
    ["To", mail.to],
    ["Cc", mail.cc],
    ["Bcc", mail.bcc],
  ] as const)
    if (recipients.length)
      values.push({ name, text: recipients.map(mailboxText).join(", "), from: from.recipients });
  if (mail.subject) values.push({ name: "Subject", text: mail.subject, from: from.subject });
  return values;
};

const draftValues = (
  args: { body: string; format?: BodyFormat; duplicate?: number },
  mail: Outgoing,
  boxes: ReturnType<typeof draftRecipients>,
  plan?: ReplyPlan,
  files: readonly ViewValue[] = [],
): ViewValue[] => {
  const values: ViewValue[] = [];
  if (plan) {
    values.push(
      {
        name: "Answers a message from",
        text: shorten(plan.answered.from, 1000),
        from: "gmail",
      },
      { name: "Its subject", text: shorten(plan.answered.subject, 1000), from: "gmail" },
      { name: "Its date", text: viewDate(plan.answered.date), from: "gmail" },
    );
  }
  values.push(
    ...mailHeaderValues(mail, {
      recipients: plan && !givenRecipients(boxes) ? "gmail" : "agent",
      subject: plan ? "gmail" : "agent",
    }),
    ...files,
  );
  values.push(...duplicateValue(args.duplicate));
  values.push({ name: "Body", text: args.body, from: "agent" });
  const links = args.format === "markdown" ? markdownLinks(args.body) : [];
  if (links.length)
    values.push({
      name: "Link addresses",
      text: links.map((link) => `${link.label} → ${link.href}`).join("\n"),
      from: "agent",
    });
  return values;
};

const draftExpects = {
  attachments: attachmentsExpect,
  account: "a string",
  to: "a list of mailboxes, empty or absent when reply_all is true",
  cc: "a list of mailboxes, empty or absent when reply_all is true",
  bcc: "a list of mailboxes, empty or absent when reply_all is true",
  subject: `a string of at most ${MAX_SUBJECT} characters without control characters, empty or absent for a reply`,
  body: `a string; with format markdown, ${MARKDOWN_EXPECTS}`,
  format: "plain or markdown",
  reply_to:
    "a message ID of 1 to 64 letters, digits, hyphens, or underscores from this account; a reply requires an empty or absent subject",
  reply_all: "a boolean, true only with reply_to and no given recipients",
  duplicate: DUPLICATE_EXPECTS,
};

const bodyFormatDescription =
  "`format` is `plain` (the default) or `markdown`. Write each paragraph as one line and let the mail app wrap it; do not break lines by hand. With `markdown`, `body` is Markdown and the mail holds it as formatted HTML, with a plain text copy: separate paragraphs with a blank line, start list items with `- ` or `1. `, and write **bold**, *italic*, and links as [text](https://…) or [text](mailto:…). A line break inside a paragraph becomes a space; end a line with a backslash to keep the break, as between a closing and a name. Links must start with https:// or mailto:, and lists nest at most 5 deep. Other Markdown, such as headings, quotes, code, tables, and HTML, stays as written text, though a link inside it still works; image syntax gives a link to the image, never an image.";
const repeatSend =
  "Repeating: a call with the same arguments as a call of the last 7 days is the same call. It never sends a second message. It returns the first call's result with repeat_of, or its pending approval. So when you get no answer or an error that says to try again, call again with exactly the same arguments. Copy them; do not reword the text, because changed text is a new message. When the answer says that the outcome is unknown, do not try another wording: ask the owner to look in Gmail.";
const deliberateSend =
  " To send one more message with the same content on purpose, add duplicate: 2 (then 3).";
const unknownSend = (
  email: string,
  until: number,
  args: { duplicate?: number; attachments?: readonly Item[] },
) => {
  const next = nextDuplicate(args.duplicate);
  return `The server does not know whether this mail went out from ${email}. Ask the owner to look in Sent. If it is not there, it may still be in Drafts, and the owner can send it from Gmail. Until ${isoSeconds(until)}, repeating this call does not send it again.${next !== null ? ` Only if the owner says that it is in neither place, call again with duplicate: ${next}${uploadsOf(args.attachments).length ? " and a new upload of each file" : ""}.` : ""}`;
};
const composedDraft = (
  send: Send,
  mail: Outgoing,
  items: readonly Item[] | undefined,
  sources: Sources,
  thread?: string,
) =>
  Effect.gen(function* () {
    if (!items?.length)
      return createDraft(send, {
        raw: rawMessage(messageText(mail)),
        ...(thread ? { thread } : {}),
      });
    const files = yield* attachedFiles(items, sources, bodyBytes(mail));
    return uploadDraft(send, {
      message: mixedMessage(mail, files),
      ...(thread ? { thread } : {}),
    });
  });
const sendMail = (
  send: Send,
  confirm: Confirm,
  mail: Outgoing,
  items: readonly Item[] | undefined,
  sources: Sources,
  thread?: string,
) =>
  composedDraft(send, mail, items, sources, thread).pipe(
    Effect.flatMap((stage) => sendStaged(confirm, stage)),
  );
const replyExpects =
  "a message whose recipients the server can fill in. For this one, create a draft with create_draft, reply_to, and the recipients, and send it with send_draft";
const sendReplyPlan = (
  send: Send,
  args: { account: string; message: string; reply_all?: boolean },
) =>
  replyPlan(send, {
    account: normalizeEmail(args.account)!,
    message: args.message,
    all: args.reply_all ?? false,
    given: null,
  }).pipe(
    Effect.mapError((failure) =>
      failure.code === "invalid_arguments" && failure.field?.name === "to"
        ? new ToolFailure({
            code: "invalid_arguments",
            field: { name: "message", expects: replyExpects },
          })
        : failure,
    ),
  );
const MAX_DRAFT_FILES = 20;
const MAX_DRAFT_HEADERS = 20_000;
const fileValues = (
  files: ReadonlyArray<{ filename: string; type: string; size: number }>,
): ViewValue[] => {
  if (!files.length) return [];
  return [
    { name: "Attachments", text: filesText(files), from: "gmail" },
    ...files.map((file, i) => ({
      name: `Attachment ${i + 1}`,
      text: fileText(file),
      from: "gmail" as const,
    })),
  ];
};
const forwardBody = (quoted: string, note?: string) => (note ? `${note}\n\n${quoted}` : quoted);
const draftNote =
  "This is the draft as it is in Gmail now. It is sent as it is at the moment you approve, also if it changed after this page loaded.";

export const TOOLS: ReadonlyArray<Tool> = [
  {
    kind: "plain",
    name: "list_accounts",
    label: "List accounts",
    annotations: { readOnlyHint: true },
    description:
      "Lists the Google accounts this connection can use, as a JSON array. Each entry has account (its email address), name, and services, with any of gmail, calendar, and chat, and each service's status and optional message. Only services with at least one tool set to ask or allow on that account appear. An empty array means the owner has not given this connection access to any account.",
    run: (ctx) =>
      listVisibleAccounts(ctx).pipe(
        Effect.map((accounts) =>
          accounts.map((a) => ({
            account: a.email,
            name: a.name,
            services: Object.fromEntries(
              SERVICES.flatMap((service) => {
                const access = a.services[service];
                if (!access) return [];
                const status = access.status.kind;
                return [
                  [
                    service,
                    {
                      status,
                      ...(status === "ready"
                        ? {}
                        : { message: accountMessage(status, a.email, ctx.origin, service) }),
                    },
                  ],
                ];
              }),
            ),
          })),
        ),
      ),
  },
  accountTool({
    name: "list_labels",
    annotations: { readOnlyHint: true },
    group: "Find and read",
    irreversible: false,
    label: "List labels",
    permissionDescription: "See the names of this account's Gmail labels.",
    description:
      "Lists the Gmail labels of one Google account. `account` is the address of an account that list_accounts returns. When the owner sets this tool to ask, it returns a pending approval with a link instead of labels; get_approval returns the labels after the owner approves.",
    input: Schema.Struct({ account: Schema.String }),
    expects: { account: "a string" },
    view: {
      action: "list the Gmail labels",
      joiner: "of",
      values: () => Effect.succeed([]),
    },
    run: (send, account) =>
      listLabels(send).pipe(Effect.map((labels) => ({ account: account.email, labels }))),
  }),
  accountTool({
    name: "search_threads",
    annotations: { readOnlyHint: true },
    group: "Find and read",
    irreversible: false,
    label: "Search mail",
    permissionDescription:
      "Find threads with a Gmail search, and see each thread's subject, sender, date, and snippet.",
    description: `Searches the mail of one Google account and returns its threads, newest first. \`account\` is the address of an account that list_accounts returns; to search every account, call this tool once for each of them. \`query\` uses the syntax of Gmail's search box, for example \`in:inbox is:unread\` for unread inbox mail or \`from:alex subject:invoice\`. A search leaves out Spam and Trash unless the query names them, as \`in:trash\` does. \`limit\` is the largest number of threads, ${DEFAULT_LIMIT} by default and ${MAX_LIMIT} at most. When the result has \`next_page\`, send the same call with \`page\` set to that value to get more. Each thread has its ID, the subject of its first message, the sender and date of its last message, a snippet, its number of messages, and whether any message is unread. When the owner sets this tool to ask, it returns a pending approval with a link instead of threads; get_approval returns the threads after the owner approves.`,
    input: Schema.Struct({
      account: Schema.String,
      query: Schema.String.check(Schema.isBetweenLength(1, MAX_QUERY)),
      limit: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: MAX_LIMIT })),
      ),
      page: Schema.optionalKey(Schema.String.check(Schema.isBetweenLength(1, MAX_PAGE))),
    }),
    expects: {
      account: "a string",
      query: `a string of 1 to ${MAX_QUERY} characters`,
      limit: `a whole number from 1 to ${MAX_LIMIT}`,
      page: "the next_page value of an earlier result",
    },
    view: {
      action: "search the mail",
      joiner: "of",
      values: (args) =>
        Effect.succeed([
          { name: "Query", text: args.query, from: "agent" },
          { name: "Limit", text: String(args.limit ?? DEFAULT_LIMIT), from: "agent" },
          ...(args.page === undefined
            ? []
            : [{ name: "Page", text: args.page, from: "agent" as const }]),
        ]),
    },
    run: (send, account, args) =>
      searchThreads(send, {
        query: args.query,
        limit: args.limit ?? DEFAULT_LIMIT,
        page: args.page,
      }).pipe(Effect.map((found) => ({ account: account.email, ...found }))),
  }),
  accountTool({
    name: "read_thread",
    annotations: { readOnlyHint: true },
    label: "Read thread",
    group: "Find and read",
    irreversible: false,
    permissionDescription:
      "Read every message of a thread in full, and see the names of its attachments.",
    description: `Returns the messages of one thread of one Google account, oldest first, as plain text. \`account\` is the address of an account that list_accounts returns. \`thread\` is a thread ID that search_threads returned for that account; an ID works only in the account that returned it. \`message_count\` is the number of messages in the thread. Each message has its ID, its position in the thread, \`from\`, \`to\`, \`cc\`, its date, its label IDs, its text, and its attachments. When a message has Reply-To, \`reply_to\` is that header, unfolded and shortened to ${MAX_REPLY_HEADER} characters; a reply goes there instead of to \`from\` when it is not empty. A reply to the account's own message goes to that message's To. \`bcc\` is present when the message has that header, which is normally mail that the account wrote. A message that is a draft has \`draft\`, its draft ID. HTML mail is converted to plain text, and a link keeps its address in parentheses. An attachment has an ID, a file name, a media type, and a size in bytes; the result holds no file. \`inline: true\` marks an image that stands inside the body; converted HTML says \`[image: name]\` where it stood. A very long field is shortened: a list of recipients ends with \`… and N more\`, and \`attachments_left_out\` counts the attachments that are not listed. A result has at most ${LIMIT.toLocaleString("en-US")} characters. When it has \`next_page\`, it stops before the end of the thread: send the same call with \`page\` set to that value to get the rest. A message with \`text_cut\` does not hold its whole text: \`end\` means that the next page continues it, \`start\` that it continues the page before, and \`both\` means both. Reading changes nothing in Gmail: unread mail stays unread. When the owner sets this tool to ask, it returns a pending approval with a link instead of messages; get_approval returns the messages after the owner approves.`,
    input: Schema.Struct({
      account: Schema.String,
      thread: GmailId,
      page: Schema.optionalKey(
        Schema.String.check(
          Schema.isBetweenLength(1, 100),
          Schema.makeFilter((page) => placeOf(page) !== null),
        ),
      ),
    }),
    expects: {
      account: "a string",
      thread: "a thread ID that search_threads returned",
      page: "the next_page value of an earlier result",
    },
    view: {
      action: "read a thread",
      joiner: "in",
      values: (args, send) =>
        Effect.gen(function* () {
          const summary = yield* threadSummary(send, args.thread);
          const values: ViewValue[] = [
            { name: "Subject", text: summary.subject, from: "gmail" },
            { name: "Messages", text: String(summary.messages.length), from: "gmail" },
            { name: "Last message from", text: summary.from, from: "gmail" },
            { name: "Last message date", text: viewDate(summary.date), from: "gmail" },
          ];
          if (args.page !== undefined) {
            const place = placeOf(args.page);
            const position = place ? summary.messages.indexOf(place.message) : -1;
            if (!place || position < 0) return yield* Effect.fail(new ViewUnavailable());
            values.push({
              name: "Starts at",
              from: "agent",
              text: `Message ${position + 1} of ${summary.messages.length}${place.offset ? `, after its first ${place.offset.toLocaleString("en-US")} characters` : ""}`,
            });
          }
          return values;
        }),
    },
    run: (send, account, args) =>
      readThread(send, { account: account.email, thread: args.thread, page: args.page }),
  }),
  accountTool({
    name: "change_labels",
    label: "Change labels",
    group: "Organize",
    irreversible: false,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    permissionDescription:
      "Archive threads, mark them read or unread, and add or remove labels. It cannot move mail to the trash or to spam, or take it out.",
    description: `Adds and removes labels on threads of one Google account. \`account\` is the address of an account that list_accounts returns. \`threads\` is a list of 1 to ${MAX_ITEMS} thread IDs that search_threads returned for that account. \`add\` and \`remove\` are lists of label IDs that list_labels returned for that account, at most ${MAX_LABELS} each; the call needs at least one label, and no label in both lists. The change applies to every message of each thread. To archive a thread, remove \`INBOX\`. The tool cannot add \`INBOX\`, because that would also take mail out of the trash or spam. To mark it as read, remove \`UNREAD\`; to mark it as unread, add \`UNREAD\`. To star it, add \`STARRED\`. Of the system labels, the tool accepts only \`UNREAD\`, \`STARRED\`, \`IMPORTANT\`, and the five \`CATEGORY_\` labels, and \`INBOX\` in \`remove\`: it does not move mail to the trash or to spam or take it out, and it creates no label. The result's \`threads\` has one entry for each thread that changed: its ID and \`labels\`, the IDs of the labels that at least one of its messages has after the change. \`not_found\` lists the threads that the account does not have. \`unconfirmed\` lists the threads whose change Google did not confirm: send the call again with those threads, because repeating a change is safe. Each of the two is left out when it is empty. The call fails as a whole only when no thread is confirmed changed. When it fails with a message that Google did not confirm the request, a thread may have changed, and sending the same call again is safe. When the owner sets this tool to ask, it returns a pending approval with a link instead of a result; get_approval returns the result after the owner approves.`,
    input: Schema.Struct({
      account: Schema.String,
      threads: Schema.Array(GmailId).check(Schema.isBetweenLength(1, MAX_ITEMS), Schema.isUnique()),
      add: Schema.optionalKey(
        LabelIds.check(Schema.makeFilter((ids) => !ids.some((id) => REFUSED_ADD.has(id)))),
      ),
      remove: Schema.optionalKey(LabelIds),
    }).check(
      Schema.makeFilter((args) => {
        const { add, remove } = labelChange(args);
        if (add.length + remove.length === 0)
          return { path: ["add"], issue: "At least one label is required" };
        if (remove.some((id) => add.includes(id)))
          return { path: ["remove"], issue: "A label cannot be added and removed" };
        return undefined;
      }),
    ),
    expects: {
      account: "a string",
      threads: `a list of 1 to ${MAX_ITEMS} different thread IDs that search_threads returned`,
      add: LABELS_EXPECT,
      remove: LABELS_EXPECT,
    },
    view: {
      action: "add or remove labels on threads",
      joiner: "in",
      notes: (args) => labelChangeNotes(labelChange(args)),
      values: (args, send) => labelChangeValues(send, labelChange(args)),
    },
    run: (send, account, args) =>
      changeLabels(send, {
        account: account.email,
        ...labelChange(args),
      }),
  }),
  accountTool({
    name: "create_draft",
    label: "Create draft",
    group: "Draft",
    irreversible: false,
    permissionDescription: "Write a draft, new or as a reply. Nothing is sent.",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    description:
      "Creates a draft, new or as a reply, in one Google account. Nothing is sent. `account` is the address of an account that list_accounts returns. `to`, `cc`, and `bcc` are optional lists of mailboxes, each an address or Name <address>. A draft needs no recipients or subject. `subject` is optional for a new draft, at most 998 characters, with no control characters. `body` is required and may be empty. A reply includes no quote of the answered message unless you write one in body. `reply_to` is a message ID from read_thread for this account. A reply takes its recipients from the message's Reply-To when it has one (the reply_to field of read_thread), else from its From, and its subject from the message with Re: added when needed. A reply to the account's own message goes to that message's To. `reply_all: true` also includes the other To and Cc addresses, without the account's own address or repeated addresses. When you give a non-empty to, cc, or bcc, the reply has exactly the recipients you give. Give to when you must be sure where a reply goes. `reply_all: true` requires reply_to and cannot be combined with given recipients; a non-empty subject cannot be combined with reply_to. The result has account, draft, message, and thread. draft is the ID that stays while the draft exists; message and thread are the IDs at creation and can change when it is edited. `duplicate` is an optional whole number from 2 to 100 for a deliberate copy.\n\nRepeating: a call with the same arguments as a call of the last 7 days is the same call. It never creates a second draft. It returns the first call's result with `repeat_of`, or its pending approval. So when you get no answer or an error that says to try again, call again with exactly the same arguments. Copy them; do not reword the text, because changed text is a new draft. When the answer says that the outcome is unknown, do not try another wording: ask the owner to look in Gmail. To create one more draft with the same content on purpose, add `duplicate: 2` (then 3).\n\nWith ask, a reply that cannot be built appears on the owner's page, not in the agent's answer. When the owner sets this tool to ask, it returns a pending approval with a link instead of a draft; get_approval returns the draft after the owner approves." +
      "\n\n" +
      bodyFormatDescription +
      "\n\n" +
      attachmentsDescription,
    input: DraftInput,
    also: (args) => alsoOf(args.attachments),
    uploads: (args) => uploadsOf(args.attachments),
    defaults: {
      to: [],
      cc: [],
      bcc: [],
      subject: "",
      format: "plain",
      reply_all: false,
      attachments: [],
    },
    unknown: (email, until, args) => {
      const next = nextDuplicate(args.duplicate);
      return `The server does not know whether the draft was created in ${email}. Ask the owner to look in Drafts. Until ${isoSeconds(until)}, repeating this call does not create it again.${next !== null ? ` If the owner says that the draft is missing, call again with duplicate: ${next}${uploadsOf(args.attachments).length ? " and a new upload of each file" : ""}.` : ""}`;
    },
    expects: draftExpects,
    view: {
      action: "create a draft",
      notes: formatNotes,
      joiner: "in",
      values: (args, send, sources) =>
        Effect.gen(function* () {
          const boxes = draftRecipients(args);
          const plan = args.reply_to
            ? yield* replyPlan(send, {
                account: normalizeEmail(args.account)!,
                message: args.reply_to,
                all: args.reply_all ?? false,
                given: givenRecipients(boxes),
              })
            : undefined;
          const mail = draftMail(args, boxes, plan);
          return draftValues(
            args,
            mail,
            boxes,
            plan,
            yield* attachmentValues(args.attachments ?? [], sources),
          );
        }),
    },
    stored: Created,
    answer: (stored) => ({ ...stored }),
    create: (send, account, args, confirm, sources) =>
      Effect.gen(function* () {
        const boxes = draftRecipients(args);
        const plan = args.reply_to
          ? yield* replyPlan(send, {
              account: account.email,
              message: args.reply_to,
              all: args.reply_all ?? false,
              given: givenRecipients(boxes),
            })
          : undefined;
        const stage = yield* composedDraft(
          send,
          draftMail(args, boxes, plan),
          args.attachments,
          sources,
          plan?.thread,
        );
        if (alsoOf(args.attachments).length) yield* confirm.check;
        return yield* creating(stage);
      }),
  }),
  accountTool({
    name: "trash_messages",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    label: "Move to trash",
    group: "Trash and delete",
    irreversible: false,
    permissionDescription:
      "Move messages to the trash. Gmail deletes a message for good after 30 days there.",
    description: `Moves messages of one Google account to the trash. \`account\` is the address of an account that list_accounts returns. \`messages\` is a list of 1 to ${MAX_ITEMS} different message IDs that read_thread returned for that account; an ID works only in the account that returned it. Only the named messages move: the other messages of their threads stay where they are. In the trash, a message loses the label INBOX and keeps its other labels. Gmail deletes a message for good after 30 days in the trash, and restore_messages takes it out before that. In the result, \`messages\` holds each message that moved, with its label IDs after the change. \`not_found\` lists the IDs that the account does not have. \`unconfirmed\` lists the IDs for which Google did not confirm the change: call again with those IDs. Each of the two is present only when it is not empty. When no message moved, the call returns an error. Calling again with the same IDs is safe: a message that is already in the trash stays there. When the owner sets this tool to ask, it returns a pending approval with a link instead; get_approval returns the result after the owner approves.`,
    input: MessagesInput,
    expects: messagesExpects,
    view: {
      action: "move messages to the trash",
      joiner: "in",
      values: (args, send) => messageValues(send, args.messages),
    },
    run: (send, account, args) =>
      trashMessages(send, { account: account.email, messages: args.messages }),
  }),
  accountTool({
    name: "restore_messages",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    label: "Restore from trash",
    group: "Trash and delete",
    irreversible: false,
    permissionDescription: "Take messages out of the trash.",
    description: `Takes messages of one Google account out of the trash. \`account\` is the address of an account that list_accounts returns. \`messages\` is a list of 1 to ${MAX_ITEMS} different message IDs that read_thread returned for that account; an ID works only in the account that returned it. Only the named messages are restored. In the result, \`messages\` holds each restored message with its label IDs after the change. A restored message is not back in the inbox: Gmail removes the label INBOX when a message goes to the trash and does not add it back, while the message keeps its other labels, such as UNREAD, STARRED, and the owner's own labels. It stays out of the trash and out of the inbox. \`not_found\` lists the IDs that the account does not have, which includes messages that were deleted for good. \`unconfirmed\` lists the IDs for which Google did not confirm the change: call again with those IDs. Each of the two is present only when it is not empty. When no message was restored, the call returns an error. Calling again with the same IDs is safe. When the owner sets this tool to ask, it returns a pending approval with a link instead; get_approval returns the result after the owner approves.`,
    input: MessagesInput,
    expects: messagesExpects,
    view: {
      action: "take messages out of the trash",
      joiner: "in",
      values: (args, send) => messageValues(send, args.messages),
    },
    run: (send, account, args) =>
      restoreMessages(send, { account: account.email, messages: args.messages }),
  }),
  accountTool({
    name: "delete_messages",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    label: "Delete permanently",
    group: "Trash and delete",
    irreversible: true,
    permissionDescription: "Delete messages for good, without the trash. Nobody can recover them.",
    description: `Deletes messages of one Google account for good. Gmail cannot bring them back, and they do not go to the trash. Use trash_messages when the owner may want a message back. \`account\` is the address of an account that list_accounts returns. \`messages\` is a list of 1 to ${MAX_ITEMS} different message IDs that read_thread returned for that account; an ID works only in the account that returned it. Only the named messages are deleted: the other messages of their threads stay. In the result, \`messages\` holds the IDs that were deleted. \`not_found\` lists the IDs that the account does not have. \`unconfirmed\` lists the IDs for which Google did not confirm the delete: call again with those IDs. Each of the two is present only when it is not empty. When no message was deleted, the call returns an error. A deleted message counts as not found. So when an ID was unconfirmed, or a call failed, got no answer, or ended as unknown, and a later call reports that ID as not found, the message is gone. When the owner sets this tool to ask, it returns a pending approval with a link instead; get_approval returns the result after the owner approves.`,
    input: MessagesInput,
    expects: messagesExpects,
    view: {
      action: "delete messages permanently",
      joiner: "from",
      notes: () => [
        {
          text: "These messages cannot be recovered. They do not go to the trash: Gmail deletes them at once and for good.",
          warning: true,
        },
      ],
      values: (args, send) => messageValues(send, args.messages),
    },
    run: (send, account, args) =>
      deleteMessages(send, { account: account.email, messages: args.messages }),
  }),
  accountTool({
    name: "get_attachment",
    label: "Download attachment",
    group: "Download attachments",
    irreversible: false,
    permissionDescription:
      "Download a file attached to a message of this account, or copy it into mail that this connection writes from any account.",
    annotations: { readOnlyHint: true },
    description: `Returns one attachment of a message of one Google account. \`account\` is the address of an account that list_accounts returns. \`message\` is a message ID and \`attachment\` an attachment ID that read_thread returned for that account; both work only in that account. The first part of the result is JSON with the account, the message, the attachment, and the file's name, media type, and size in bytes. In Claude Code a second part holds the file as an embedded resource of any type: Claude Code saves it to disk and gives its path. In other clients the JSON also has \`download\`, with \`url\` and \`expires_at\`: get the file with one GET request to \`url\`, for example \`curl -fsS -o <path> '<url>'\`. The answer has the file's bytes, its media type in Content-Type, and its name in Content-Disposition. A link gives its file once, before \`expires_at\` (${DOWNLOAD_LIFETIME / 60_000} minutes), while this connection is active; for another copy, call this tool again. An image (PNG, JPEG, GIF, or WebP) also comes as an image and a text file as text in a second part. If the answer to the link is a sign-in page and not the file, the owner has not opened \`${DOWNLOAD_PATH}*\` in Cloudflare Access yet; tell the owner. An attachment larger than 12 MB returns attachment_too_large with its size. Downloading changes nothing in Gmail. When the owner sets this tool to ask, it returns a pending approval with a link instead of the file; get_approval returns the file after the owner approves, for one hour.`,
    input: Schema.Struct({
      account: Schema.String,
      message: GmailId,
      attachment: Schema.String.check(Schema.isMaxLength(64), Schema.isPattern(/^\d+(\.\d+)*$/u)),
    }),
    expects: {
      account: "a string",
      message: "a message ID that read_thread returned",
      attachment: "an attachment ID that read_thread returned",
    },
    view: {
      action: "download an attachment",
      joiner: "from",
      values: (args, send) =>
        Effect.gen(function* () {
          const found = yield* findAttachment(send, args);
          return [
            { name: "File", text: found.filename || "(no name)", from: "gmail" as const },
            { name: "Type", text: found.type, from: "gmail" as const },
            {
              name: "Size",
              text: `${found.size.toLocaleString("en-US")} bytes`,
              from: "gmail" as const,
            },
            { name: "From", text: shorten(found.from, 500), from: "gmail" as const },
            { name: "Subject", text: shorten(found.subject, 500), from: "gmail" as const },
            { name: "Date", text: viewDate(found.date), from: "gmail" as const },
          ];
        }),
    },
    run: (send, account, args) =>
      Effect.gen(function* () {
        const found = yield* findAttachment(send, args);
        if (found.size > MAX_ATTACHMENT_BYTES)
          return yield* Effect.fail(tooLarge(found, MAX_ATTACHMENT_BYTES));
        const bytes = yield* partBytes(send, args.message, found.part);
        if (bytes.byteLength > MAX_ATTACHMENT_BYTES)
          return yield* Effect.fail(
            tooLarge({ ...found, size: bytes.byteLength }, MAX_ATTACHMENT_BYTES),
          );
        return new WithFile(
          {
            account: account.email,
            message: args.message,
            attachment: args.attachment,
            filename: found.filename,
            type: found.type,
            size: found.size,
          },
          { bytes, filename: found.filename, type: found.type, charset: found.charset },
          account.email,
        );
      }),
  }),
  accountTool({
    name: "send_message",
    label: "Send message",
    group: "Send",
    irreversible: true,
    permissionDescription:
      "Send a new message from this account. A sent message cannot be taken back.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: `Sends a new message from one Google account. A sent message cannot be taken back. \`account\` is the address of an account that list_accounts returns. \`to\` is a required non-empty list of mailboxes, each an address or Name <address>; \`cc\` and \`bcc\` are optional lists. \`subject\` is required, 1 to 998 characters without control characters. \`body\` is required and may be empty. \`duplicate\` is an optional whole number from 2 to 100 for a deliberate copy. The result has account, message, and thread, the IDs of the sent message and its thread.\n\n${repeatSend}${deliberateSend}\n\nWith ask, a send that cannot be built appears on the owner's page, not in your answer. When the owner sets this tool to ask, it returns a pending approval with a link instead of sending; get_approval returns the result after the owner approves.\n\n${bodyFormatDescription}\n\n${attachmentsDescription}`,
    input: Schema.Struct({
      account: DraftInput.fields.account,
      to: Mailboxes.check(Schema.isMinLength(1)),
      cc: DraftInput.fields.cc,
      bcc: DraftInput.fields.bcc,
      subject: Subject.check(Schema.isMinLength(1)),
      body: DraftInput.fields.body,
      format: DraftInput.fields.format,
      duplicate: DraftInput.fields.duplicate,
      attachments: DraftInput.fields.attachments,
    }).check(allowedMarkdown),
    expects: {
      account: draftExpects.account,
      to: recipientsExpects,
      cc: mailboxesExpects,
      bcc: mailboxesExpects,
      subject: `a string of 1 to ${MAX_SUBJECT} characters without control characters`,
      body: draftExpects.body,
      format: draftExpects.format,
      duplicate: draftExpects.duplicate,
      attachments: attachmentsExpect,
    },
    also: (args) => alsoOf(args.attachments),
    uploads: (args) => uploadsOf(args.attachments),
    defaults: { cc: [], bcc: [], format: "plain", attachments: [] },
    unknown: unknownSend,
    view: {
      action: "send a message",
      notes: (args) => [
        { text: "A sent message cannot be taken back.", warning: true },
        ...formatNotes(args),
      ],
      joiner: "from",
      values: (args, _send, sources) =>
        Effect.gen(function* () {
          const boxes = draftRecipients(args);
          return draftValues(
            args,
            draftMail(args, boxes),
            boxes,
            undefined,
            yield* attachmentValues(args.attachments ?? [], sources),
          );
        }),
    },
    stored: Created,
    answer: (stored) => ({ ...stored }),
    create: (send, _account, args, confirm, sources) =>
      sendMail(send, confirm, draftMail(args, draftRecipients(args)), args.attachments, sources),
  }),
  accountTool({
    name: "send_reply",
    label: "Send reply",
    group: "Send",
    irreversible: true,
    permissionDescription:
      "Reply to a message in its thread: to its reply address or its sender, or to everyone on it. A sent reply cannot be taken back.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: `Sends a reply in a message's thread. A sent reply cannot be taken back. \`account\` is the address of an account that list_accounts returns. \`message\` is a message ID from read_thread for this account, 1 to 64 letters, digits, hyphens, or underscores. The recipients and subject come from that message, as in create_draft with reply_to and no given recipients: Reply-To (the reply_to field of read_thread) or From, or To for the account's own message, and Re: when needed. \`reply_all: true\` adds the message's other To and Cc recipients, without the account's own address or repeated addresses; it defaults to false. \`body\` is required and may be empty. The body holds no quote unless you write one. \`duplicate\` is an optional whole number from 2 to 100 for a deliberate copy. The result has account, message, and thread, the IDs of the sent message and its thread.\n\n${repeatSend}${deliberateSend}\n\nWith ask, a send that cannot be built appears on the owner's page, not in your answer. When the owner sets this tool to ask, it returns a pending approval with a link instead of sending; get_approval returns the result after the owner approves.\n\n${bodyFormatDescription}\n\n${attachmentsDescription}`,
    input: Schema.Struct({
      account: DraftInput.fields.account,
      message: GmailId,
      body: DraftInput.fields.body,
      format: DraftInput.fields.format,
      reply_all: DraftInput.fields.reply_all,
      duplicate: DraftInput.fields.duplicate,
      attachments: DraftInput.fields.attachments,
    }).check(allowedMarkdown),
    expects: {
      account: draftExpects.account,
      message: messageExpects,
      body: draftExpects.body,
      format: draftExpects.format,
      reply_all: "a boolean",
      duplicate: draftExpects.duplicate,
      attachments: attachmentsExpect,
    },
    also: (args) => alsoOf(args.attachments),
    uploads: (args) => uploadsOf(args.attachments),
    defaults: { format: "plain", reply_all: false, attachments: [] },
    unknown: unknownSend,
    view: {
      action: "send a reply",
      notes: (args) => [
        { text: "A sent message cannot be taken back.", warning: true },
        ...formatNotes(args),
      ],
      joiner: "from",
      values: (args, send, sources) =>
        Effect.gen(function* () {
          const plan = yield* sendReplyPlan(send, args);
          const boxes = draftRecipients({});
          return draftValues(
            args,
            draftMail(args, boxes, plan),
            boxes,
            plan,
            yield* attachmentValues(args.attachments ?? [], sources),
          );
        }),
    },
    stored: Created,
    answer: (stored) => ({ ...stored }),
    create: (send, _account, args, confirm, sources) =>
      sendReplyPlan(send, args).pipe(
        Effect.flatMap((plan) =>
          sendMail(
            send,
            confirm,
            draftMail(args, draftRecipients({}), plan),
            args.attachments,
            sources,
            plan.thread,
          ),
        ),
      ),
  }),
  accountTool({
    name: "forward_message",
    label: "Forward message",
    group: "Send",
    irreversible: true,
    permissionDescription:
      "Forward a message, with its text and its attachments, to the addresses the agent gives. It cannot be taken back.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: `Forwards a message's original text and every attachment, including inline images, as plain text with files. A sent message cannot be taken back. \`account\` is the address of an account that list_accounts returns. \`message\` is a message ID from read_thread for this account, 1 to 64 letters, digits, hyphens, or underscores. \`to\` is a required non-empty list of mailboxes, each an address or Name <address>; \`cc\` and \`bcc\` are optional lists. \`body\` is an optional plain text note before the forwarded text, empty by default. The forward stays in the original's thread in this account and adds Fwd: to its subject when needed. The limit is ${MAX_MAIL_BYTES.toLocaleString("en-US")} bytes of attachments and text, and ${MAX_FORWARD_FILES} attachments. The original's text must fit ${PAGE_BODY_BYTES.toLocaleString("en-US")} bytes of body, ${MAX_TEXT.toLocaleString("en-US")} characters, and ${MAX_BODY_PARTS} body parts that Gmail gives apart; if it cannot be forwarded whole, nothing is sent. Parts that are neither plain/HTML text nor attachments are omitted, such as a calendar invitation without a file name or attachment ID. It needs only forward_message's setting. \`duplicate\` is an optional whole number from 2 to 100 for a deliberate copy. The result has account, message, and thread, the IDs of the sent message and its thread.\n\n${repeatSend}${deliberateSend}\n\nWith ask, a send that cannot be built appears on the owner's page, not in your answer. When the owner sets this tool to ask, it returns a pending approval with a link instead of sending; get_approval returns the result after the owner approves.`,
    input: Schema.Struct({
      account: DraftInput.fields.account,
      message: GmailId,
      to: Mailboxes.check(Schema.isMinLength(1)),
      cc: DraftInput.fields.cc,
      bcc: DraftInput.fields.bcc,
      body: Schema.optionalKey(DraftInput.fields.body),
      duplicate: DraftInput.fields.duplicate,
    }),
    expects: {
      account: draftExpects.account,
      message: messageExpects,
      to: recipientsExpects,
      cc: mailboxesExpects,
      bcc: mailboxesExpects,
      body: "a string",
      duplicate: draftExpects.duplicate,
    },
    defaults: { cc: [], bcc: [], body: "" },
    unknown: unknownSend,
    view: {
      action: "forward a message",
      notes: () => [{ text: "A sent message cannot be taken back.", warning: true }],
      joiner: "from",
      values: (args, send) =>
        Effect.gen(function* () {
          const plan = yield* forwardPlan(send, args.message);
          if (plan.files.length > MAX_FORWARD_FILES)
            return yield* Effect.fail(new ViewUnavailable());
          yield* checkMailSize(
            plan.files.map((file) => file.size),
            bodyBytes({ body: forwardBody(plan.quoted, args.body) }),
          );
          return [
            { name: "Forwards a message from", text: plan.original.from, from: "gmail" as const },
            { name: "Its subject", text: plan.original.subject, from: "gmail" as const },
            { name: "Its date", text: viewDate(plan.original.date), from: "gmail" as const },
            ...mailHeaderValues(
              { ...draftRecipients(args), subject: plan.subject },
              { recipients: "agent", subject: "gmail" },
            ),
            ...fileValues(plan.files),
            ...(plan.omitted
              ? [
                  {
                    name: "Not forwarded",
                    text:
                      plan.omitted === 1
                        ? "1 part that is neither text nor a file, such as a calendar invitation"
                        : `${plan.omitted} parts that are neither text nor files, such as a calendar invitation`,
                    from: "gmail" as const,
                  },
                ]
              : []),
            ...duplicateValue(args.duplicate),
            ...(args.body ? [{ name: "Note", text: args.body, from: "agent" as const }] : []),
            { name: "Forwarded text", text: plan.quoted, from: "gmail" as const },
          ];
        }),
    },
    stored: Created,
    answer: (stored) => ({ ...stored }),
    create: (send, _account, args, confirm) =>
      Effect.gen(function* () {
        const plan = yield* forwardPlan(send, args.message);
        const body = forwardBody(plan.quoted, args.body);
        const files = yield* forwardFiles(send, args.message, plan, bodyBytes({ body }));
        const message = mixedMessage(
          draftMail({ body, subject: plan.subject }, draftRecipients(args)),
          files,
        );
        return yield* sendStaged(confirm, uploadDraft(send, { message, thread: plan.thread }));
      }),
  }),
  accountTool({
    name: "send_draft",
    label: "Send draft",
    group: "Send",
    irreversible: true,
    permissionDescription:
      "Send a draft that exists in this account, as it is in Gmail at that moment. It cannot be taken back.",
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: `Sends an existing draft as it is in Gmail at that moment, including changes made there. With ask, a draft that the page cannot show whole cannot be approved: more than ${MAX_DRAFT_FILES} attachments, text that cannot be shown whole (${PAGE_BODY_BYTES.toLocaleString("en-US")} bytes of body, ${MAX_TEXT.toLocaleString("en-US")} characters, or ${MAX_BODY_PARTS} body parts that Gmail gives apart, or HTML that could not be converted), more than ${MAX_DRAFT_HEADERS.toLocaleString("en-US")} characters in its From, To, Cc, Bcc, and Subject, a repeated From, To, Cc, Bcc, Subject or Reply-To header, or a part that is neither text nor a file. A sent message cannot be taken back, and the draft is gone from Drafts afterwards. \`account\` is the address of an account that list_accounts returns. \`draft\` is a draft ID from create_draft or read_thread for this account, 1 to 64 letters, digits, hyphens, or underscores. The result has account, message, and thread, the IDs of the sent message and its thread.\n\n${repeatSend}\n\nWith ask, a send that cannot be built appears on the owner's page, not in your answer. When the owner sets this tool to ask, it returns a pending approval with a link instead of sending; get_approval returns the result after the owner approves.`,
    input: Schema.Struct({ account: DraftInput.fields.account, draft: GmailId }),
    expects: {
      account: draftExpects.account,
      draft: "a draft ID of 1 to 64 letters, digits, hyphens, or underscores from this account",
    },
    defaults: {},
    unknown: (email, until, args) =>
      `The server does not know whether draft "${args.draft}" went out from ${email}. Ask the owner to look in Sent. If the draft is still in Drafts, the owner can send it from Gmail. Until ${isoSeconds(until)}, repeating this call does not send it again.`,
    view: {
      action: "send a draft",
      joiner: "from",
      notes: () => [{ text: draftNote, warning: true }],
      asItIs: true,
      values: (args, send) =>
        Effect.gen(function* () {
          const raw = yield* readDraft(send, args.draft);
          const names = ["From", "To", "Cc", "Bcc", "Subject", "Reply-To"];
          const headers = raw.payload.headers ?? [];
          if (
            names.some(
              (name) =>
                headers.filter((field) => field.name.toLowerCase() === name.toLowerCase()).length >
                1,
            )
          )
            return yield* Effect.fail(new ViewUnavailable());
          const fields = names.map((name) => ({
            name,
            text: header(raw.payload.headers, name),
          }));
          const files = attachmentParts(raw);
          if (
            fields
              .filter((field) => field.name !== "Reply-To")
              .reduce((n, f) => n + f.text.length, 0) > MAX_DRAFT_HEADERS ||
            files.length > MAX_DRAFT_FILES ||
            otherParts(raw).length > 0
          )
            return yield* Effect.fail(new ViewUnavailable());
          const parsed = yield* Effect.try({
            try: () => readMessage(raw),
            catch: () => new ToolFailure({ code: "google_unavailable" }),
          });
          const body = yield* textOf(send, parsed, new BodyBudget());
          if (!body.whole) return yield* Effect.fail(new ViewUnavailable());
          return [
            ...fields
              .filter((f) => f.text)
              .map((f) => ({
                ...f,
                text: ["To", "Cc", "Bcc"].includes(f.name) ? addresses(f.text).join(", ") : f.text,
                from: "draft" as const,
              })),
            ...fileValues(
              files.map((part) => ({
                filename: part.filename,
                type: part.mimeType,
                size: part.body.size,
              })),
            ).map((value) => ({ ...value, from: "draft" as const })),
            { name: "Body", text: body.text, from: "draft" as const },
          ];
        }),
    },
    stored: Created,
    answer: (stored) => ({ ...stored }),
    create: (_send, _account, args, confirm) => sendExisting(confirm, args.draft),
  }),
  accountTool({
    name: "create_event",
    label: "Create event",
    group: "Create and change events",
    irreversible: true,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    permissionDescription:
      "Create events in calendars where this account can add events. Google emails an invitation to every guest, and an invitation cannot be taken back. It can also create repeating events, including series with no end date.",
    description:
      "Creates an event in one Google account and invites its guests. Google emails an invitation to every guest, and an invitation cannot be taken back. `account` is an address from list_accounts. `calendar` is an optional calendar ID from list_calendars, 1 to 254 characters without line breaks or control characters; without it, the event goes in the primary calendar. The alias `primary` and unlisted IDs get not_found. The calendar must have access owner or writer; reader and free_busy get invalid_arguments naming calendar. `title` is required, 1 to 1,000 characters without control characters. `start` and `end` are required and must both be dates (YYYY-MM-DD) or both times (YYYY-MM-DDTHH:MM, optionally with :00 seconds and Z or ±HH:MM). Years are 1900 to 2999; seconds other than 00 and fractions are refused because approvals show minutes. A local time without an offset uses the call's zone; a time with an offset names an instant. A local time that does not exist during a daylight-saving change is refused: give another time or an offset. `end` must be after start; an all-day end is exclusive, so a one-day event on 2026-11-20 ends on 2026-11-21. `time_zone` is UTC or an IANA zone with a slash, such as America/Bogota; without it the call uses the primary calendar's zone, even for another calendar. This is also the timed event's own zone. Leave time_zone out for all-day events. `location` is optional, up to 1,000 characters without control characters; empty means none. `description` is optional plain text, empty by default. It is limited to 8,000 UTF-8 bytes as sent to Google after escaping HTML; line breaks, tabs, quotes, and backslashes count 2 each. Controls other than line breaks and tabs are refused. Text with <, >, or & is escaped so guests see it as written; such a text is refused when HTML would change its characters, for example repeated spaces, tabs, or leading or trailing whitespace. Text without those characters goes unchanged. `guests` defaults to [], with at most 50 different bare email addresses, unique ignoring case. Each is at most 254 characters, with one @, a non-empty local part, and a domain with a dot; no whitespace, control or format characters, or display names. Leave the account's own address out. In a secondary calendar, guests see that calendar as the organizer; the invitation comes from account. Google emails each address; a group's address reaches its members. `meet: true` asks Google to add a Google Meet link; it defaults to false. `duplicate` is an optional whole number from 2 to 100 for a deliberate copy. The calendar's default reminders stay in place; no color or attachments are set. The result has account, calendar (the real ID), event, optional link to Google Calendar, and meet only when Google confirms a Meet link. A note explains when the Meet link is pending or absent, or when a recovered event is no longer in the calendar. read_event gives a pending Meet link once Google adds it.\n\n`repeat` is optional. Its `every` is day, week, or month. `interval` is a whole number from 1 to 99, with 1 when absent. `weekdays` is 1 to 7 distinct lowercase names spelled monday through sunday, only with every week. Without weekdays, a weekly rule repeats on the weekday of start; a monthly rule repeats on the day of the month of start. The rule repeats in the event's zone. `start` is the first occurrence and must fall on a listed weekday. `until` is a YYYY-MM-DD date from 1900 to 2999, on or after the date of start, and includes that whole day. `count` is a whole number from 1 to 730. Give at most one of until and count. Monthly events on days 29 to 31 skip months without that day. Weeks run Monday to Sunday, and an interval counts from the week of start. Without until or count, the stored rule has no end date; Google may return no occurrences far ahead. For a repeating event, the result's `event` is the series ID.\n\nCalling again: a call with the same arguments as a call of the last 7 days is the same call. It never creates a second event. It returns the first call's result with repeat_of, or its pending approval. When you get no answer or an error that says to try again, call again with exactly the same arguments. Copy them; do not reword the text, because changed text is a new event. When the outcome is unknown, call again with exactly the same arguments in a minute: the server checks Google Calendar by its chosen event ID and never creates it twice. If that read still finds nothing, ask the owner to look in Google Calendar and use duplicate only if the owner says it is missing. To create one more on purpose, for example after the owner deleted it, add duplicate: 2 (then 3).\n\nWith ask, a call that cannot be built appears on the owner's page without Approve. The tool returns a pending approval with a link instead of creating the event; get_approval returns the result after the owner approves.",
    input: CreateEventInput,
    expects: {
      account: "a string",
      calendar: `${CALENDAR_ID_EXPECTS}, with access owner or writer`,
      title: "a string of 1 to 1,000 characters without control characters",
      start: `${timeExpects}, with seconds omitted or 00 and no fractions`,
      end: `${timeExpects}, in the same date or time form as start, after start, with seconds omitted or 00 and no fractions`,
      time_zone: `${zoneExpects}, left out for all-day dates`,
      repeat:
        'an object with every: "day", "week", or "month"; optional interval: a whole number from 1 to 99, 1 when absent; optional weekdays: 1 to 7 distinct lowercase day names spelled monday through sunday, only with every "week", including the weekday of start in the event\'s zone; optional until: a valid YYYY-MM-DD date from 1900 to 2999, on or after the date of start in that zone; optional count: a whole number from 1 to 730; until and count cannot be given together; without either, the rule has no end date',
      location: "a string of at most 1,000 characters without control characters",
      description: DESCRIPTION_EXPECTS,
      guests:
        "a list of at most 50 different bare email addresses, unique ignoring case, each at most 254 characters with one @ and a domain with a dot, without whitespace, control or format characters, display names, or the account's own address",
      meet: "a boolean",
      duplicate: DUPLICATE_EXPECTS,
    },
    defaults: { location: "", description: "", guests: [], meet: false },
    stored: CreatedEvent,
    answer: (stored, args) => {
      const notes: string[] = [];
      if (stored.meet_status === "pending")
        notes.push(
          "Google has not given the Meet link yet. read_event gives it once Google adds it.",
        );
      if (stored.meet_status === "failure" || stored.meet_status === "none")
        notes.push("The event exists without a Meet link.");
      if (stored.cancelled) {
        const next = nextDuplicate(args.duplicate);
        notes.push(
          `This call created the event and it is no longer in the calendar.${next !== null ? ` To create another, call again with duplicate: ${next}.` : ""}`,
        );
      }
      return {
        calendar: stored.calendar,
        event: stored.event,
        ...(stored.link === undefined ? {} : { link: stored.link }),
        ...(stored.meet === undefined ? {} : { meet: stored.meet }),
        ...(notes.length ? { note: notes.join(" ") } : {}),
      };
    },
    repeated: (at, next) =>
      `This call already ran at ${at}. Nothing was created again. This is its result.${next === null ? "" : ` To create one more on purpose, for example after the owner deleted it, call again with duplicate: ${next}.`}`,
    unknown: (email, until, args, checked) => {
      if (checked === null)
        return `The server does not know yet whether the event was created in ${email}. Call again with exactly the same arguments in a minute: the server checks Google Calendar and never creates it twice.`;
      if (checked === "failed")
        return `The server could not check Google Calendar for the event in ${email} just now. Call again with exactly the same arguments in a minute: the server checks again and never creates it twice. If this keeps happening, ask the owner to look in Google Calendar. Until ${isoSeconds(until)}, repeating this call does not create it.`;
      const next = nextDuplicate(args.duplicate);
      return `Google Calendar does not show the event. Ask the owner to look in Google Calendar. Until ${isoSeconds(until)}, repeating this call does not create it.${next !== null ? ` If the owner says that it is missing, call again with duplicate: ${next}.` : ""}`;
    },
    view: {
      action: "create an event",
      joiner: "in",
      notes: (args) => [
        ...(args.guests?.length
          ? [{ text: "A group's address reaches each of its members.", warning: false }]
          : []),
        ...(args.repeat && args.repeat.until === undefined && args.repeat.count === undefined
          ? [
              {
                text: "The rule has no end date. It ends only when someone deletes the series or gives it an end date in Google Calendar.",
                warning: true,
              },
            ]
          : []),
      ],
      values: (args, send) =>
        calendarContext(send, args.time_zone).pipe(
          Effect.flatMap((ctx) => createEventPlan(args, ctx)),
          Effect.map((plan) => plan.values),
        ),
    },
    create: (send, _account, args, confirm, _sources, { approved, key }) =>
      Effect.gen(function* () {
        const ctx = yield* calendarContext(send, args.time_zone);
        const plan = yield* createEventPlan(args, ctx);
        if (approved !== null && !sameValues(approved, plan.values))
          return yield* Effect.fail(
            new ToolFailure({
              code: "invalid_arguments",
              said: "The calendar or time zone changed after approval. Nothing was created. Call again to approve the current values.",
            }),
          );
        const sending = yield* confirm.check;
        return yield* insertEvent(sending, plan, args, key);
      }),
    settle: settleEvent,
  }),
  accountTool({
    name: "list_calendars",
    annotations: { readOnlyHint: true },
    group: "See calendars and events",
    irreversible: false,
    label: "List calendars",
    permissionDescription:
      "See the names of this account's calendars, what it can do in each, and their time zones.",
    description: `Lists the calendars in one account's Google Calendar list. \`account\` is the address of an account that list_accounts returns. The result has account and calendars. Each calendar has calendar (its ID), name (the account's name for it, shortened to 100 characters), primary (true for the primary calendar), access (owner, writer, reader, or free_busy), and time_zone (Google's time zone, omitted when Google gives none). Hidden and deleted calendars are left out, as in the account's Google Calendar list. Calendars come primary first, then by access in the order owner, writer, reader, free_busy, then by name and ID in locale-independent order. The server reads at most eight pages of 250 calendars. The result holds at most ${MAX_CALENDARS} calendars and ${MAX_CALENDARS_CHARACTERS.toLocaleString("en-US")} characters in the serialized calendars array. When calendars are left out, omitted counts those read but left out, and note explains the cut. A left-out calendar's ID still works in other tools. When the page cap is reached, note says that the account has more calendars than the server counted. When the owner sets this tool to ask, it returns a pending approval with a link instead of calendars; get_approval returns the calendars after the owner approves.`,
    input: Schema.Struct({ account: Schema.String }),
    expects: { account: "a string" },
    view: { action: "list the calendars", joiner: "of", values: () => Effect.succeed([]) },
    run: (send, account) =>
      listCalendars(send).pipe(Effect.map((list) => ({ account: account.email, ...list }))),
  }),
  accountTool({
    name: "search_events",
    label: "Search events",
    group: "See calendars and events",
    irreversible: false,
    annotations: { readOnlyHint: true },
    permissionDescription:
      "See the events of this account's calendars in a time range: their titles, times, places, organizers, and number of guests.",
    description:
      "Lists events in a time range in one Google account, grouped by calendar and ordered by start time. `account` is an address from list_accounts. `calendars` is an optional list of 1 to 20 calendar IDs from list_calendars, each 1 to 254 characters without line breaks or control characters; without it, the tool searches the primary calendar. Google's alias `primary` is not an ID from list_calendars. Unlisted calendars get not_found. Calendars where the account sees only busy times get invalid_arguments; use check_availability for those. `from` and `to` are required: a date means the start of that day, a date-time without an offset is read in the call's zone, and a date-time with Z or ±HH:MM names an instant. Years are 1900 to 2999, seconds are optional, and fractions of a second are ignored. `to` is exclusive and must be after `from`. `time_zone` is UTC or an IANA name with a slash, such as America/Bogota; without it the call uses the primary calendar's zone. Every timed result has seconds and the call zone's offset, as YYYY-MM-DDTHH:MM:SS±HH:MM. All-day start and end stay dates, and end is the day after the last day. An event is in range when it ends after from and starts before to. Repeating events appear as occurrences, with `series` naming the series; cancelled events and working locations are left out. Other special events have `type`: out_of_office, focus_time, birthday, or from_gmail. `query` is optional Google free-text search, 1 to 500 characters, over titles, descriptions, locations, and guest and organizer names and addresses. `limit` is 1 to 50 events per calendar, 25 by default; the range has no length limit. `next_page` means there is more, even next to empty `events`: repeat the same call with calendars set to that one calendar and `page` set to next_page, at most 2,000 characters. A page needs exactly one calendar. A calendar-local failure has `error: { code, message }` instead of events. Account-wide and server failures fail the call; when every calendar fails, the call returns a tool error. Each event has its ID, title, start, end, all_day, optional location and organizer, and guest_count without rooms. `my_response`, when present, is the account's own guest answer: accepted, declined, tentative, or needs_action. On the primary calendar it uses Google's self entry; elsewhere it matches the account's address. `guests_hidden` means the organizer hid the guests or Google omitted them, so guest_count counts only the visible guests. Titles and locations are cut with … to 200 JSON characters each. Organizer is cut with … to 320 JSON characters. A result has at most 32,000 JSON characters. At its size limit, `note` explains the cut, and later calendars have `not_read: true` and no events. Call again for each calendar with next_page or not_read. When the owner sets this tool to ask, it returns a pending approval with a link instead of events; get_approval returns the result after the owner approves.",
    input: SearchEventsInput,
    expects: {
      account: "a string",
      calendars:
        "a list of 1 to 20 calendar IDs from list_calendars, each 1 to 254 characters without line breaks or control characters",
      from: timeExpects,
      to: `${timeExpects}, after from in the call's time zone`,
      time_zone: zoneExpects,
      query: "a string of 1 to 500 characters",
      limit: "a whole number from 1 to 50",
      page: "the next_page value of an earlier result, 1 to 2,000 characters, with exactly one calendar",
    },
    view: {
      action: "search the calendar events",
      joiner: "of",
      values: (args, send) =>
        Effect.gen(function* () {
          const ctx = yield* calendarContext(send, args.time_zone);
          const range = yield* Effect.fromResult(rangeOf(args.from, args.to, ctx.zone));
          const listed: string[] = [];
          const unlisted: string[] = [];
          const busy: string[] = [];
          for (const id of args.calendars ?? [undefined]) {
            const calendar = readableCalendar(ctx, id, "calendars");
            if (Result.isSuccess(calendar)) listed.push(calendarLabel(calendar.success));
            else if (calendar.failure.code === "not_found") {
              if (id === undefined) return yield* Effect.fail(calendar.failure);
              unlisted.push(id);
            } else {
              const entry = ctx.calendars.find(
                (calendar) => calendar.calendar === (id ?? ctx.primary?.calendar),
              )!;
              busy.push(calendarLabel(entry));
            }
          }
          const values: ViewValue[] = [];
          if (listed.length)
            values.push({ name: "Calendars", text: listed.join("\n"), from: "calendar" });
          if (unlisted.length)
            values.push({
              name: "Not calendars of this account",
              text: unlisted.join("\n"),
              from: "agent",
            });
          if (busy.length)
            values.push({
              name: "Only busy times visible",
              text: busy.join("\n"),
              from: "calendar",
            });
          values.push({
            name: "Range",
            text: viewRange(range, ctx.zone),
            from: "agent",
          });
          if (args.query !== undefined)
            values.push({ name: "Query", text: args.query, from: "agent" });
          values.push({
            name: "Limit",
            text: String(args.limit ?? DEFAULT_EVENT_LIMIT),
            from: "agent",
          });
          if (args.page !== undefined)
            values.push({ name: "Page", text: args.page, from: "agent" });
          return values;
        }),
    },
    run: (send, account, args) => searchEvents(send, { ...args, account: account.email }),
  }),
  accountTool({
    name: "read_event",
    label: "Read event",
    group: "See calendars and events",
    irreversible: false,
    annotations: { readOnlyHint: true },
    permissionDescription: "Read one event in full: its description, guests, and their answers.",
    description:
      "Reads one event of one Google account, with its description and guests. `account` is an address from list_accounts. `calendar` is an optional calendar ID from list_calendars, 1 to 254 characters without line breaks or control characters; without it the tool reads the primary calendar. Google's alias `primary` is not an ID from list_calendars. Unlisted calendars get not_found; a calendar where the account sees only busy times gets invalid_arguments, and check_availability gives those times. `event` is an event ID from search_events or create_event, 1 to 1,024 letters, digits, hyphens, or underscores; it works only in the calendar and account that returned it. An occurrence ID reads that occurrence, with `series` naming its series. A series ID reads the series and adds `recurrence`, Google's rule lines as given. A missing or cancelled event gets not_found. `time_zone` is UTC or an IANA name with a slash, such as America/Bogota; without it the call uses the primary calendar's zone. All times use that zone, have seconds, and have the format YYYY-MM-DDTHH:MM:SS±HH:MM. All-day start and end are dates, and end is the day after the last day. The result has account, calendar, time_zone, event, title, start, end, all_day, optional location and organizer, description, guests, status (confirmed or tentative), and link to Google Calendar. Description is plain text, with HTML converted when present. Each guest has email, optional name, response (accepted, declined, tentative, or needs_action), and optional as a boolean; rooms are left out. `my_response` is the account's own guest answer when an entry exists: Google's self entry in the primary calendar, or an address match elsewhere. `guests_hidden` means the organizer hid the list or Google omitted guests; guests then holds only what Google gave. `meet` is the Google Meet link when present. Non-regular events have `type`: out_of_office, focus_time, birthday, from_gmail, or working_location. Title and location are cut with … to 1,000 JSON characters each. Organizer is cut with … to 320 JSON characters. Meet is left out and link is empty when the corresponding value exceeds 2,000 JSON characters. Description is at most 10,000 JSON characters and a cut ends with [The rest of the description was left out.]. Guests are at most 8,000 JSON characters, with guests_left_out counting the rest; recurrence is at most 4,000 JSON characters, keeping whole lines, with recurrence_left_out counting the rest. The result stays within 32,000 JSON characters. When the owner sets this tool to ask, it returns a pending approval with a link instead of the event; get_approval returns the result after the owner approves.",
    input: Schema.Struct({
      account: Schema.String,
      calendar: Schema.optionalKey(CalendarId),
      event: EventId,
      time_zone: Schema.optionalKey(ZoneName),
    }),
    expects: {
      account: "a string",
      calendar: CALENDAR_ID_EXPECTS,
      event: EVENT_ID_EXPECTS,
      time_zone: zoneExpects,
    },
    view: {
      action: "read a calendar event",
      joiner: "in",
      values: (args, send) =>
        Effect.gen(function* () {
          const ctx = yield* calendarContext(send, args.time_zone);
          const calendar = yield* Effect.fromResult(
            readableCalendar(ctx, args.calendar, "calendar"),
          );
          const event = yield* eventView(send, calendar, args.event, {
            account: normalizeEmail(args.account)!,
            zone: ctx.zone,
          });
          return [
            {
              name: "Calendar",
              text: calendarLabel(calendar),
              from: "calendar" as const,
            },
            { name: "Event", text: unfold(event.title), from: "calendar" as const },
            {
              name: "Starts",
              text: `${viewTime(event.start, ctx.zone)}${event.own_zone ? `; event's own zone: ${event.own_zone}` : ""}`,
              from: "calendar" as const,
            },
          ];
        }),
    },
    run: (send, account, args) => readEvent(send, { ...args, account: account.email }),
  }),
  accountTool({
    name: "check_availability",
    label: "Check availability",
    group: "See calendars and events",
    irreversible: false,
    annotations: { readOnlyHint: true },
    permissionDescription:
      "See the busy times of this account's calendars and of other people's calendars that the account can see, without the details of their events.",
    description: `Returns busy times, not free times, for calendars visible to one Google account, without event titles or details. \`account\` is an address from list_accounts. To find a time free in every account, call once per account and compare the busy times. \`calendars\` is an optional list of 1 to ${MAX_AVAILABILITY_CALENDARS} different calendar IDs from list_calendars or people's addresses, each 1 to 254 characters without line breaks; without it, the tool checks the primary calendar. Google's alias \`primary\` is not an ID. Calendars where the account sees only busy times are supported. \`from\` and \`to\` are required: a date means the start of that day, a date-time without an offset is read in the call's zone, and a date-time with Z or ±HH:MM names an instant. Years are 1900 to 2999, seconds are optional, and fractions of a second are ignored. \`time_zone\` is UTC or an IANA name with a slash, such as America/Bogota; without it the call uses the primary calendar's zone. \`to\` is exclusive, must be after \`from\`, and must be at most ${MAX_AVAILABILITY_DAYS} days later on the call zone's wall clock. The result has account, time_zone, and calendars, with one entry per named ID in call order. Each entry has calendar and busy, a list of { start, end } with start included and end excluded, clipped to the range and sorted by start. Times use the call's zone, with seconds and its offset, as YYYY-MM-DDTHH:MM:SS±HH:MM, also for all-day events. An all-day event on a calendar in another zone is busy from midnight to midnight in that calendar's zone, so its busy time may not line up with the days of the call's zone. A calendar Google cannot check, a group address, or an ID Google answers under another ID has error: { code, message } instead of busy. Groups are not expanded; name each person's address instead. A result holds at most ${MAX_BUSY_TIMES} busy times, filled in the order of calendars. A calendar that does not fit gets error with no partial busy list; later calendars still fit if space remains, so name the most important calendars first. Shorten the range or name fewer calendars to avoid that error. When every calendar fails, the call returns a tool error. When the owner sets this tool to ask, it returns a pending approval with a link instead of busy times; get_approval returns the result after the owner approves.`,
    input: CheckAvailabilityInput,
    expects: {
      account: "a string",
      from: timeExpects,
      to: `${timeExpects}, after from in the call's time zone and at most 31 days after from`,
      time_zone: zoneExpects,
      calendars:
        "a list of 1 to 20 different calendar IDs from list_calendars or people's addresses, each 1 to 254 characters without line breaks or control characters",
    },
    view: {
      action: "check the busy times",
      joiner: "of",
      values: (args, send) =>
        Effect.gen(function* () {
          const ctx = yield* calendarContext(send, args.time_zone);
          const range = yield* Effect.fromResult(rangeOf(args.from, args.to, ctx.zone));
          const calendars = yield* Effect.fromResult(availabilityCalendars(ctx, args.calendars));
          const listed: string[] = [];
          const others: string[] = [];
          for (const id of calendars) {
            const calendar =
              id === "primary" ? undefined : ctx.calendars.find((entry) => entry.calendar === id);
            if (calendar) listed.push(calendarLabel(calendar));
            else others.push(id);
          }
          const values: ViewValue[] = [];
          if (listed.length)
            values.push({ name: "Calendars", text: listed.join("\n"), from: "calendar" });
          if (others.length)
            values.push({
              name: "Other calendars and people",
              text: others.join("\n"),
              from: "agent",
            });
          values.push({
            name: "Range",
            text: viewRange(range, ctx.zone),
            from: "agent",
          });
          return values;
        }),
    },
    run: (send, account, args) => checkAvailability(send, { ...args, account: account.email }),
  }),
  accountTool({
    name: "respond_to_event",
    label: "Respond to invitation",
    group: "Respond to invitations",
    irreversible: true,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    permissionDescription:
      "Accept, decline, or answer maybe to invitations in this account's primary calendar, with a note the agent writes. Google emails the answer and the note to the organizer. Other guests who can see the guest list, and people the organizer's calendar is shared with, can read them, and Google may email them to those guests too. An answer without a note removes the earlier note.",
    description: `Answers a calendar invitation only for this account, in its primary calendar. \`account\` is an address from list_accounts. \`event\` is an event ID from the account's primary calendar, as search_events or read_event return it without \`calendar\`: 1 to 1,024 letters, digits, hyphens, or underscores. The tool takes no calendar. An occurrence ID answers that occurrence; a series ID answers every occurrence and replaces answers given before to single occurrences. \`response\` is accepted, declined, or tentative (maybe); needs_action is refused with invalid_arguments naming response. \`note\` is optional, 1 to 1,000 Unicode code points, may include line breaks, and must hold at least one visible character. Google emails the answer and the note to the organizer. Other guests who can see the guest list, and people the organizer's calendar is shared with, can read them, and Google may email them to those guests too. An answer without \`note\` removes the note of an earlier answer. The tool refuses with invalid_arguments naming event when this account is the organizer, is not a guest (including an invitation received only through a Google Group), or the event is not a regular event. A missing or cancelled event gets not_found. After a lost response, a retry changes nothing more, but Google may email the organizer again. The result has account, event, and my_response, the account's answer confirmed by Google. When the owner sets this tool to ask, it returns a pending approval with a link instead; get_approval returns the result after the owner approves.`,
    input: Schema.Struct({
      account: Schema.String,
      event: EventId,
      response: EventResponse,
      note: Schema.optionalKey(
        Schema.String.check(
          Schema.makeFilter((note) => {
            // oxlint-disable-next-line typescript/no-misused-spread -- The contract counts code points, not grapheme clusters or UTF-16 code units.
            const length = [...note].length;
            return (
              length >= 1 &&
              length <= 1_000 &&
              /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(note)
            );
          }),
        ),
      ),
    }),
    onExcessProperty: "error",
    expects: {
      account: "a string",
      event:
        "an event ID from this account's primary calendar of 1 to 1,024 letters, digits, hyphens, or underscores",
      response: "accepted, declined, or tentative",
      note: "a string of 1 to 1,000 Unicode code points with at least one visible character; line breaks are allowed",
    },
    view: {
      action: "answer a calendar invitation",
      joiner: "from",
      notes: (args) => [
        {
          text: "Google emails the answer to the organizer. Other guests who can see the guest list can read it, and Google may email them too.",
          warning: false,
        },
        ...(args.note === undefined
          ? []
          : [
              {
                text: "The note goes with the answer. The organizer gets it by email. Other guests who can see the guest list, and people the organizer's calendar is shared with, can read it, and Google may email it to those guests too.",
                warning: true,
              },
            ]),
      ],
      values: (args, send) =>
        invitation(send, { ...args, account: normalizeEmail(args.account)! }).pipe(
          Effect.flatMap((found) => invitationValues(found, args)),
        ),
    },
    run: (send, account, args, approval) =>
      runChange(respondPlan(send, { ...args, account: account.email }), approval),
  }),
  accountTool({
    name: "update_event",
    label: "Change event",
    group: "Create and change events",
    irreversible: true,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    permissionDescription:
      "Change events in this account's calendars: their title, time, place, description, and guests. Google emails the guests about each change.",
    description:
      "Changes one event in one Google account. `account` is an address from list_accounts. `calendar` is an optional calendar ID from list_calendars, 1 to 254 characters without line breaks or control characters; leave it out to use the primary calendar. Google's alias `primary` and unlisted calendars get not_found. A calendar with reader or free_busy access gets invalid_arguments. `event` is an event ID from search_events, 1 to 1,024 letters, digits, hyphens, or underscores, valid only in the calendar and account that returned it. An occurrence ID changes that occurrence only. A series ID, including an occurrence's `series`, cannot be changed with this tool: change occurrences one at a time, or ask the owner to change the series in Google Calendar. Only the organizer's copy and only regular events can be changed. On a guest's copy, use respond_to_event to decline. Missing and cancelled events get not_found. Give at least one change. `title` is 1 to 1,000 characters, and `location` is 0 to 1,000; neither accepts control characters. `description` is plain text, at most 8,000 UTF-8 bytes as sent to Google, after HTML encoding; line breaks, tabs, quotes and backslashes count as 2. Newlines and tabs are allowed; other controls are refused. Text with <, >, or & is HTML-escaped; it is refused if that encoding would lose characters, such as tabs, repeated spaces, or leading or trailing whitespace. An empty location or description removes it. `start` and `end` are dates (YYYY-MM-DD) or date-times (YYYY-MM-DDTHH:MM, optionally :00 and Z or ±HH:MM), in years 1900 to 2999. Seconds other than 00 and fractions are refused. All-day end is exclusive, the day after the last day. With only start the event keeps its length; with only end the start stays. End must be after start. To switch between dates and times, give both. `time_zone` is UTC or an IANA zone name with a slash, such as Europe/Madrid; without it the call uses the primary calendar's zone. A date-time without an offset is read in the call's zone; a time that does not exist because of a DST change is refused. Zones are written and compared in their canonical spelling. Each written point keeps its own zone, else the call's zone, unless time_zone sets both. time_zone alone keeps the same instants, and cannot be used with dates or on an event that stays all-day. `add_guests` and `remove_guests` are lists of up to 50 different bare email addresses each, at most 254 characters per address, compared without regard to case. No address may be in both lists. The account's own address and rooms cannot be added or removed. Adding a present guest or removing an absent one changes nothing. A cut guest list refuses guest edits. Google emails added guests an invitation, staying guests the change, and removed guests a cancellation. Only changed fields are sent; when nothing differs, no request is sent, so a retry with the same arguments emails nobody again. The result has account, calendar, event, and link. If the event changes after approval or during the call, nothing is changed and calling again is safe. After a lost answer the change may have been made, and calling again is safe. When the owner sets this tool to ask, it returns a pending approval with a link instead of a result; get_approval returns the result after the owner approves.",
    input: UpdateEventInput,
    onExcessProperty: "error",
    expects: {
      account: "a string",
      calendar: CALENDAR_ID_EXPECTS,
      event: EVENT_ID_EXPECTS,
      title:
        "a string of 1 to 1,000 characters without control characters; give at least one change",
      location: "a string of at most 1,000 characters without control characters",
      description: DESCRIPTION_EXPECTS,
      start:
        "a valid date or date-time in years 1900 to 2999: YYYY-MM-DD or YYYY-MM-DDTHH:MM[:00], with an optional Z or ±HH:MM offset; fractions are not allowed",
      end: "a valid date or date-time in years 1900 to 2999: YYYY-MM-DD or YYYY-MM-DDTHH:MM[:00], with an optional Z or ±HH:MM offset; fractions are not allowed",
      time_zone: zoneExpects,
      add_guests:
        "a list of at most 50 different bare email addresses, at most 254 characters each, compared without regard to case; no account address or room",
      remove_guests:
        "a list of at most 50 different bare email addresses, at most 254 characters each, compared without regard to case; none also in add_guests, no account address or room",
    },
    view: {
      action: "change an event",
      joiner: "in",
      values: (args, send) =>
        updatePlan(send, { ...args, account: normalizeEmail(args.account)! }).pipe(
          Effect.map((plan) => plan.values),
        ),
    },
    run: (send, account, args, approval) =>
      runChange(updatePlan(send, { ...args, account: account.email }), approval),
  }),
  accountTool({
    name: "delete_event",
    label: "Delete event",
    group: "Create and change events",
    irreversible: true,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    permissionDescription:
      "Delete events from this account's calendars. Google emails the guests a cancellation.",
    description:
      "Deletes one event in one Google account. `account` is an address from list_accounts. `calendar` is an optional calendar ID from list_calendars, 1 to 254 characters without line breaks or control characters; leave it out to use the primary calendar. Google's alias `primary` and unlisted calendars get not_found. A calendar with reader or free_busy access gets invalid_arguments. `event` is an event ID from search_events, 1 to 1,024 letters, digits, hyphens, or underscores, valid only in the calendar and account that returned it. An occurrence ID deletes that occurrence only; the rest of the series stays. A series ID, including an occurrence's `series`, deletes the whole series, every occurrence. A whole series with past occurrences cannot be deleted: delete occurrences one at a time, or ask the owner to use \"This and following events\" in Google Calendar. A series must start in the future and have no occurrence moved into the past. Only the organizer's copy and only regular events can be deleted. On a guest's copy, use respond_to_event to decline. Google emails the guests a cancellation. When deleting a whole series, guests invited only to single occurrences also get a cancellation. The result has account, calendar, and event. Missing or cancelled events get not_found, so after a lost answer, a later not_found means the event is gone. If the event changes after approval or during the call, nothing is changed and calling again is safe. When the owner sets this tool to ask, it returns a pending approval with a link instead of a result; get_approval returns the result after the owner approves.",
    input: DeleteEventInput,
    onExcessProperty: "error",
    expects: {
      account: "a string",
      calendar: CALENDAR_ID_EXPECTS,
      event: EVENT_ID_EXPECTS,
    },
    view: {
      action: "delete an event",
      joiner: "from",
      notes: () => [{ text: "Google emails each guest a cancellation.", warning: true }],
      values: (args, send) =>
        deletePlan(send, { ...args, account: normalizeEmail(args.account)! }).pipe(
          Effect.map((plan) => plan.values),
        ),
    },
    run: (send, account, args, approval) =>
      runChange(deletePlan(send, { ...args, account: account.email }), approval),
  }),
  accountTool({
    name: "list_conversations",
    annotations: { readOnlyHint: true },
    group: "See conversations and messages",
    irreversible: false,
    label: "List conversations",
    permissionDescription:
      "See this account's most recent Google Chat conversations: their names, kinds, when each was last active, and who each direct message is with.",
    description: `Lists the most recent Google Chat conversations of one Google Workspace account: direct messages, group conversations, and spaces. \`account\` is the address of an account that list_accounts returns with chat. The result has account and conversations, most recent first. Each conversation has conversation (its ID, such as spaces/AAAA), kind (direct_message, group, or space), name (the space's name in Google, or for a direct message with a person, that person's name; omitted when Google gives none, as for an unnamed group conversation), and last_active (when the conversation was last active, in UTC as Google gives it, YYYY-MM-DDTHH:MM:SSZ with up to nine fractional second digits, such as 2026-11-22T10:30:00.123456Z; omitted when Google gives none). For a direct message with a person, \`with\` contains the other person's email and their name when available. If Google does not supply a usable email distinct from the account's address, the tool omits \`with\` for that person. For an identified Chat app, \`with\` is \`{ app: true }\`. Google lists a direct message or group conversation only after its first message. The server reads at most ${MAX_SPACE_PAGES} pages of up to ${SPACE_PAGE_SIZE.toLocaleString("en-US")} conversations. The result holds at most ${MAX_CONVERSATIONS} conversations and ${MAX_CONVERSATIONS_CHARACTERS.toLocaleString("en-US")} characters in the serialized conversations array, cutting the oldest first. When conversations are left out, omitted counts those read but left out, and note explains the cut. A left-out conversation's ID still identifies the same conversation. When the page cap is reached, note says that the account has more conversations than the server read, and that the unread pages may hold more recent ones. When the owner sets this tool to ask, it returns a pending approval with a link instead of conversations; get_approval returns the conversations after the owner approves.`,
    input: Schema.Struct({ account: Schema.String }),
    expects: { account: "a string" },
    view: { action: "list the conversations", joiner: "of", values: () => Effect.succeed([]) },
    run: (send, account) => listConversations(send, account.email),
  }),
  accountTool({
    name: "read_conversation",
    annotations: { readOnlyHint: true },
    group: "See conversations and messages",
    irreversible: false,
    label: "Read conversation",
    permissionDescription:
      "Read the messages of any conversation of this account: direct messages, group conversations, and spaces, with who wrote each one and when.",
    description: `Reads the messages of one Google Chat conversation of one Google Workspace account, newest first: a direct message, a group conversation, or a space. \`account\` is the address of an account that list_accounts returns with chat. \`conversation\` is a conversation ID, such as spaces/AAAA, that list_conversations or search_messages returned: spaces/ and 1 to 100 letters, digits, hyphens, or underscores. \`thread\` is optional: a thread ID from a message's \`thread\` in that conversation, the conversation ID, /threads/, and 1 to 100 of the same characters; with it, only that thread's messages come back. \`limit\` is 1 to ${MAX_READ_LIMIT} messages, ${DEFAULT_READ_LIMIT} by default. The result has account, conversation, and messages. Each message has message (its ID), conversation, thread (the ID of its thread; every message has one), thread_reply (present and true only when Google marks the message as a reply in a thread), from, time (when it was sent, in UTC as Google gives it, such as 2026-11-22T10:30:00.123456Z), and text (Google's plain text, where a mention reads as @Name; empty when the message has only an attachment or a card). from has user (Google's user ID, such as users/123) and, when Google gives them, name and email; a Chat app has app: true, a name when Google gives one, and no email. Google gives a person's name and email only for members of the conversation and people the account has talked with. A name is cut with … to ${MAX_SENDER_NAME} JSON characters. Replies in threads come among the other messages, in time order. A result has at most ${MESSAGES_LIMIT.toLocaleString("en-US")} JSON characters. When it has \`next_page\`, older messages remain: send the same call with \`page\` set to that value. Without next_page, the conversation, or the thread, has no older messages. When Google answers with no messages but says that more remain, the call gets google_unavailable: try again. A message whose text alone does not fit comes alone, with its text cut and \`text_cut: true\`; the rest of that text cannot be read through this server. A conversation that the account cannot see gets not_found, and so does a thread that the conversation does not have on a call without page; with page, empty messages mean the thread has no older messages. Reading changes nothing in Chat: unread messages stay unread. Unlike search_messages, it reads muted spaces, messages from Chat apps, and direct messages with apps. When the owner sets this tool to ask, it returns a pending approval with a link instead of messages; get_approval returns the messages after the owner approves.`,
    input: ReadConversationInput,
    expects: {
      account: "a string",
      conversation: CONVERSATION_EXPECTS,
      thread: THREAD_EXPECTS,
      limit: `a whole number from 1 to ${MAX_READ_LIMIT}`,
      page: "the next_page value of an earlier result: a UTC time YYYY-MM-DDTHH:MM:SS with up to nine fractional second digits and Z",
    },
    view: {
      action: "read a conversation",
      joiner: "in",
      values: (args, send) => readValues(send, args),
    },
    run: (send, account, args) => readConversation(send, account.email, args),
  }),
  accountTool({
    name: "search_messages",
    annotations: { readOnlyHint: true },
    group: "See conversations and messages",
    irreversible: false,
    label: "Search Chat messages",
    permissionDescription:
      "Search this account's Chat messages in every conversation by words, sender, conversation, date, unread, or mentions, and see the start of each message found.",
    description: `Searches the Google Chat messages of one Google Workspace account in all its conversations. \`account\` is the address of an account that list_accounts returns with chat. Give at least one criterion; a message must match every criterion given. \`text\` is 1 to ${MAX_WORDS} characters without " or \\: every word, as separated by spaces, must appear in the message. \`from\` is the sender's email address, at most ${MAX_SENDER} characters, without ", \\, or spaces. \`conversation\` is a conversation ID, such as spaces/AAAA, from list_conversations or read_conversation; one that the account cannot see gets not_found. \`after\` and \`before\` are instants, YYYY-MM-DDTHH:MM with optional seconds and up to nine fractional second digits, ending in Z or ±HH:MM, with years 2000 to 2999; \`after\` includes its instant, \`before\` leaves it out, and after must be earlier than before. \`unread: true\` keeps only unread messages, and \`mentions_me: true\` only messages that mention this account. Setting both keeps only unread messages that mention it, because Google cannot search for unread or mentions in one call. \`limit\` is 1 to ${MAX_SEARCH_LIMIT} messages, ${DEFAULT_SEARCH_LIMIT} by default. The result has account and messages. Each message has message (its ID), conversation, thread, thread_reply, from, time, and text, as read_conversation describes them, with text cut to ${MAX_SEARCH_TEXT.toLocaleString("en-US")} JSON characters and \`text_cut: true\` when cut. Messages come in Google's order, which is not strictly newest first; a thread's messages come next to each other. When the result has \`next_page\`, send the same call, with the same criteria and limit, with \`page\` set to that value; a next_page from another search, or with another limit, is refused. Google can return a short page that still has a next page, so only a missing next_page means the end. Messages that arrive, or whose unread state changes, while you page may be missed or repeated: dedupe by message, and search again to see new ones. To catch up, call once with \`unread: true\` and once with \`mentions_me: true\`, page each with its own next_page, and dedupe by message. When list_conversations is allowed, it names the conversations among the up to 50 most recent it returns; when read_conversation is allowed, it reads a cut message whole in its thread. Google's search leaves out messages in spaces the account muted, messages that Chat apps posted in spaces and group conversations, messages in direct messages with Chat apps, private messages, and messages from people the account blocked; read_conversation reads a conversation without those exclusions. Searching changes nothing in Chat: unread messages stay unread. When the owner sets this tool to ask, it returns a pending approval with a link instead of messages; get_approval returns the messages after the owner approves.`,
    input: SearchMessagesInput,
    expects: {
      account: "a string",
      text: `1 to ${MAX_WORDS} characters with at least one word, without " or \\, and a search needs at least one of text, from, conversation, after, before, unread, or mentions_me`,
      from: `an email address of at most ${MAX_SENDER} characters, without ", \\, or whitespace`,
      conversation: CONVERSATION_EXPECTS,
      after: instantExpects,
      before: `${instantExpects}, later than after`,
      unread: "true, to keep only unread messages",
      mentions_me: "true, to keep only messages that mention this account",
      limit: `a whole number from 1 to ${MAX_SEARCH_LIMIT}`,
      page: PAGE_EXPECTS,
    },
    view: {
      action: "search the Chat messages",
      joiner: "of",
      values: (args, send) => searchValues(send, args),
    },
    run: (send, account, args) => searchMessages(send, account.email, args),
  }),
  accountTool({
    name: "open_direct_message",
    label: "Open direct message",
    group: "Send messages",
    irreversible: false,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    permissionDescription:
      "Open a direct message between this account and any person, by email address, so that Send Chat message can write to them. Opening sends no message.",
    description: `Opens the Google Chat direct message between one Google Workspace account and one person, by the person's email address, and returns its conversation ID for send_chat_message. It sends no message. \`account\` is the address of an account that list_accounts returns with chat. \`to\` is one bare email address of at most 254 characters, with one @, a non-empty local part, and a domain with a dot; no whitespace, control or format characters, or display names, and not the account's own address. When the direct message already exists, the same conversation comes back: Google keeps one direct message for each pair of people. The result has account and conversation. When Google Chat would not open a direct message with the address, for example because it has no Chat user or an organization's policy blocks it, the call gets invalid_arguments naming to, and nothing is created. After a lost answer, sending the same call again is safe and returns the same conversation. list_conversations may leave out a direct message that has no messages yet. chat_app_not_configured means that the owner must save the Chat app configuration in Google Cloud. When the owner sets this tool to ask, each call returns its own pending approval with a link instead; get_approval returns the result after the owner approves.`,
    input: OpenDirectMessageInput,
    onExcessProperty: "error",
    expects: {
      account: "a string",
      to: "one bare email address of at most 254 characters with one @ and a domain with a dot, without whitespace, control or format characters, display names, or the account's own address",
    },
    view: {
      action: "open a direct message",
      joiner: "from",
      values: (args) => Effect.succeed([{ name: "With", text: args.to, from: "agent" }]),
    },
    run: (_send, account, args, { confirm }) =>
      confirm.check.pipe(
        Effect.flatMap((sending) => openDirectMessage(sending, account.email, args)),
      ),
  }),
  accountTool({
    name: "send_chat_message",
    label: "Send Chat message",
    group: "Send messages",
    irreversible: true,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    permissionDescription:
      "Send Google Chat messages from this account, with text the agent writes, in any conversation it belongs to, as new messages or as replies in threads. People in the conversation can see the message as soon as it is sent. They may receive a notification. Deleting the message later cannot take back a notification they already received.",
    description: `Sends a Google Chat message from one Google Workspace account in a conversation it belongs to, or as a reply in a thread of that conversation. People in the conversation can see the message as soon as it is sent. They may receive a notification. Deleting the message later cannot take back a notification they already received. \`account\` is the address of an account that list_accounts returns with chat. \`conversation\` is a conversation ID, such as spaces/AAAA, from list_conversations, read_conversation, search_messages, or open_direct_message: spaces/ and 1 to 100 letters, digits, hyphens, or underscores. To write to a person by email, call open_direct_message first. \`text\` is 1 to ${MAX_CHAT_TEXT.toLocaleString("en-US")} UTF-8 bytes. It goes to Google unchanged, and Google Chat applies its own formatting to it. \`thread\` is optional: a thread ID from a message's \`thread\` in this conversation, the conversation ID, /threads/, and 1 to 100 of the same characters; with it, the message is a reply in that thread. A reply works only in a conversation where Google Chat reports that threads work; elsewhere the call gets invalid_arguments naming thread, and you should send without thread. A thread that the conversation does not have gets not_found. \`duplicate\` is an optional whole number from 2 to 100 for a deliberate copy. The result has account, conversation, message (the message's ID, as read_conversation returns it), and thread (the thread where the message landed). A conversation that the account cannot see gets not_found. Google Chat allows about one message per second in each conversation; when it limits a call, the call gets google_unavailable, nothing was sent, and you can call again in a few seconds. chat_app_not_configured means that the owner must save the Chat app configuration in Google Cloud. Google shows these messages with the name of the owner's Chat app.

Calling again: a call with the same arguments as a call of the last 7 days is the same call. It never sends a second message. It returns the first call's result with repeat_of, or its pending approval. When you get no answer or an error that says to try again, call again with exactly the same arguments. Copy them; do not reword the text, because changed text is a new message. When the outcome is unknown, call again with exactly the same arguments in a minute: the server checks Google Chat by the message's ID and never sends it twice. If that check still finds nothing, ask the owner to look in the conversation, and use duplicate only if the owner says it is missing. To send the same text once more on purpose, add duplicate: 2 (then 3).

With ask, a call that cannot be shown appears on the owner's page without Approve. The tool returns a pending approval with a link instead of sending; get_approval returns the result after the owner approves.`,
    input: SendChatMessageInput,
    expects: {
      account: "a string",
      conversation: CONVERSATION_EXPECTS,
      text: `a string of 1 to ${MAX_CHAT_TEXT.toLocaleString("en-US")} UTF-8 bytes`,
      thread: THREAD_EXPECTS,
      duplicate: DUPLICATE_EXPECTS,
    },
    defaults: {},
    stored: ChatSent,
    answer: (stored) => ({ ...stored }),
    repeated: (at, next) =>
      `This call already ran at ${at}. Nothing was sent again. This is its result.${next === null ? "" : ` To send the same text once more on purpose, call again with duplicate: ${next}.`}`,
    unknown: (email, until, args, checked) => {
      if (checked === null)
        return `The server does not know yet whether the message was sent from ${email}. Call again with exactly the same arguments in a minute: the server checks Google Chat by the message's ID and never sends it twice.`;
      if (checked === "failed")
        return `The server could not check Google Chat for the message from ${email} just now. Call again with exactly the same arguments in a minute: the server checks again and never sends it twice. If this keeps happening, ask the owner to look in the conversation. Until ${isoSeconds(until)}, repeating this call does not send it.`;
      const next = nextDuplicate(args.duplicate);
      return `Google Chat does not show the message. Ask the owner to look in conversation ${args.conversation}. Until ${isoSeconds(until)}, repeating this call does not send it.${next !== null ? ` If the owner says that it is missing, call again with duplicate: ${next}.` : ""}`;
    },
    view: {
      action: "send a Chat message",
      joiner: "in",
      notes: sendNotes,
      values: (args, send) => sendValues(send, args),
    },
    create: (send, account, args, confirm, _sources, { approved, key }) =>
      sendChatMessage(send, account.email, args, confirm, approved, key),
    settle: settleChatMessage,
  }),
  {
    kind: "plain",
    name: "get_approval",
    label: "Get approval result",
    annotations: { readOnlyHint: true },
    inputSchema: {
      type: "object",
      properties: { approval: { type: "string" } },
      required: ["approval"],
    },
    description:
      "Returns the state of a call that waits for the owner's approval, and the call's result once the owner approved it. `approval` is the approval ID from the pending answer. Call it after the owner tells you that they decided. It answers at once and never waits for the owner. When the approved call returns a file, the answer carries the file in the form that get_attachment describes, with a new download link at each call. The status running can also mean that the owner approved and the file is not ready yet.",
    run: (ctx, args) => getApproval(ctx, args),
  },
  {
    kind: "plain",
    name: "create_upload_link",
    label: "Create upload link",
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description: `Gives a link that takes one local file, so that create_draft, send_message, or send_reply can attach it to mail. It needs a client that can read the owner's local files and send an HTTP request, such as Claude Code. It takes no input and returns \`url\` and \`expires_at\`. Send the file with one PUT request to \`url\` followed by the file's name, with the file's bytes as the body and its media type in the Content-Type header. With curl: \`curl -sS -T <path> -H 'Content-Type: <media type>' '<url>'\`. \`url\` ends with a slash, so curl adds the file's name itself. The answer to that request is JSON with \`upload\`, the ID of the stored file, and the name, type, and size that the server stored; check them against the file. Only that answer gives the ID. Then name the file as \`{ "upload": "<upload>" }\` in \`attachments\`. A link takes one file of at most ${MAX_MAIL_BYTES / 1_000_000} MB, once. The link, and a file that no call has used, end at \`expires_at\`. One upload attaches to one message; for another message, ask for another link. Never put a file's content into a tool argument. If the answer is a sign-in page and not JSON, the owner has not opened \`/uploads/*\` in Cloudflare Access yet; tell the owner. It returns tool_not_allowed when the owner has not allowed any tool that attaches files.`,
    run: (ctx) =>
      Effect.gen(function* () {
        const listed = yield* readListedTools(
          ctx.db,
          ctx.owner,
          ctx.connection.connectionId,
          ctx.now(),
        );
        if (!listed.tools.some((name) => attachingTools().includes(name as AccountTool)))
          return yield* Effect.fail(
            new ToolFailure({
              code: "tool_not_allowed",
              said: `The owner has not allowed create_draft, send_message, or send_reply on any account for this connection, so it cannot attach a file. The owner can change this at ${ctx.origin}/connections/${ctx.connection.connectionId}.`,
            }),
          );
        const created = yield* createLink(ctx);
        if (!created) return yield* Effect.fail(new ToolFailure({ code: "server_unavailable" }));
        return {
          url: `${ctx.origin}${UPLOAD_PATH}${created.link}/`,
          expires_at: isoSeconds(created.expiresAt),
        };
      }),
  },
];
export const parseAccountTool = (raw: unknown): AccountTool | null => {
  const tool = TOOLS.find((t) => t.kind === "account" && t.name === raw);
  return tool?.kind === "account" ? tool.name : null;
};
export const serviceOf = (name: string): Service | null => {
  const tool = TOOLS.find((tool) => tool.kind === "account" && tool.name === name);
  return tool?.kind === "account" ? GROUP_SERVICE[tool.group] : null;
};

export type ListedTools = {
  readonly active: boolean;
  readonly tools: ReadonlyArray<Tool>;
};
export const listedTools = (ctx: CallContext): Effect.Effect<ListedTools, Unavailable> =>
  readListedTools(ctx.db, ctx.owner, ctx.connection.connectionId, ctx.now()).pipe(
    Effect.map(({ active, tools }) => ({
      active,
      tools: TOOLS.filter((tool) => tool.kind === "plain" || tools.includes(tool.name)),
    })),
  );
