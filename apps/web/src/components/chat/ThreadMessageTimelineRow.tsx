import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { SentThreadMessage } from "@t3tools/client-runtime/work-log/item-detail";
import type { AssistantCitation, EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { T, useGT, Var } from "gt-react";
import { ArrowDownIcon, ArrowRightIcon, ArrowUpIcon } from "lucide-react";
import { use, type ReactNode } from "react";

import { useQuietThreadShellSelector } from "../../state/entities";
import { textDirection } from "~/textDirection";
import { routeSubchatExchange } from "../sidebar/subchatExchanges";
import { useSubchatLinks } from "../sidebar/subchatLinks";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useCitationSourceLinkProps } from "./AssistantCitationChip";
import { TimelineRowCtx, type TimelineRow } from "./timelineRowContext";
import { TimelineRowTimestamp } from "./TimelineRowParts";
import { ThreadTitleLink, useThreadLinkTarget } from "./TimelineWorkEntryRow";
import { WorkLogBlock, WorkLogRow } from "./WorkLog";

const MAX_PREVIEW_LENGTH = 280;
const DIRECTION_ICONS = { up: ArrowUpIcon, down: ArrowDownIcon, across: ArrowRightIcon };

const readParentId = (shell: EnvironmentThreadShell | null) =>
  shell?.lineage.parentThreadId ?? null;

/** Where the receiver sits in the family tree, seen from the chat that sent the message. */
function useSendDirection(from: ScopedThreadRef, to: ScopedThreadRef): "up" | "down" | "across" {
  const { links } = useSubchatLinks();
  const fromParentId = useQuietThreadShellSelector(from, readParentId);
  const toParentId = useQuietThreadShellSelector(to, readParentId);
  if (from.environmentId === to.environmentId) {
    if (fromParentId === to.threadId) return "up";
    if (toParentId === from.threadId) return "down";
  }
  const route = routeSubchatExchange(scopedThreadKey(from), scopedThreadKey(to), links);
  return route.length === 1 ? route[0]!.direction : "across";
}

/** Names the received message, so the link lands on it through the citation machinery. */
const messageCitation = (
  environmentId: EnvironmentId,
  sent: SentThreadMessage,
): AssistantCitation => {
  const text = sent.text.slice(0, 80) || "…";
  return {
    version: 1,
    environmentId,
    threadId: sent.threadId,
    messageId: sent.messageId,
    text,
    start: 0,
    end: text.length,
    prefix: "",
    suffix: "",
  };
};

function SentMessageLink({
  citation,
  children,
}: {
  citation: AssistantCitation;
  children: ReactNode;
}) {
  return (
    <Link
      {...useCitationSourceLinkProps(citation)}
      data-markdown-copy={undefined}
      className="flex min-w-0 rounded-sm underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
    >
      {children}
    </Link>
  );
}

/** One line for each message this chat's agent put into another chat. It opens that message. */
export function ThreadMessageTimelineRow({
  row,
}: {
  row: Extract<TimelineRow, { kind: "thread-message" }>;
}) {
  const ctx = use(TimelineRowCtx);
  const gt = useGT();
  const { sent } = row;
  const source = ctx.activeThreadEnvironmentId;
  const environmentId = sent.environmentId ?? source;
  const to = scopeThreadRef(environmentId, sent.threadId);
  const canOpen = ctx.threadRef !== null;
  const direction = useSendDirection(ctx.threadRef ?? to, to);
  const target = useThreadLinkTarget({ ref: to, title: null }, source, canOpen);
  const Icon = DIRECTION_ICONS[direction];
  const title = target?.title ?? gt`another chat`;
  // A thread this client reaches only through a link opens at its end: its route takes no message.
  const viaLink = target !== null && (target.useLinkedRoute || target.checkLinkedRoute);
  const label = (
    <T>
      <span className="shrink-0">Sent to “</span>
      <Var>
        {canOpen && viaLink ? (
          <ThreadTitleLink label={target} linked />
        ) : (
          <span className="min-w-0 truncate text-info-foreground" dir={textDirection(title)}>
            {title}
          </span>
        )}
      </Var>
      <span className="shrink-0">”</span>
    </T>
  );
  const preview =
    sent.text.length > MAX_PREVIEW_LENGTH
      ? `${sent.text.slice(0, MAX_PREVIEW_LENGTH).trimEnd()}…`
      : sent.text;
  return (
    <WorkLogBlock>
      <WorkLogRow
        data-testid="thread-message"
        data-direction={direction}
        icon={<Icon aria-hidden className="size-4 shrink-0 stroke-2 text-info-foreground" />}
        label={
          <SharedTooltipTrigger
            render={<div className="flex max-w-full min-w-0" />}
            label={
              <span className="block max-w-80 whitespace-pre-wrap wrap-anywhere">
                {preview || gt`Open the message`}
              </span>
            }
          >
            {canOpen && !viaLink ? (
              <SentMessageLink citation={messageCitation(environmentId, sent)}>
                {label}
              </SentMessageLink>
            ) : (
              label
            )}
          </SharedTooltipTrigger>
        }
        trailing={
          <TimelineRowTimestamp createdAt={row.createdAt} timestampFormat={ctx.timestampFormat} />
        }
      />
    </WorkLogBlock>
  );
}
