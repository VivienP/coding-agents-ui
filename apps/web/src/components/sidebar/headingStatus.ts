import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
  type ThreadListStatus,
} from "@t3tools/client-runtime/state/thread-status";

import { resolveThreadLastVisitedAt } from "../Sidebar.logic";

// Lower is more urgent. A status left out, like offline, leaves the heading its count.
const HEADING_STATUS_RANK: Partial<Record<ThreadListStatus, number>> = {
  input: 0,
  approval: 1,
  request: 2,
  limited: 2,
  failed: 3,
  preparing: 4,
  working: 4,
  waiting: 5,
};
const UNREAD_DONE_RANK = 6;

/** How urgent a row's own status is. Lower is more urgent; Infinity has nothing to show. */
export const threadStatusRank = (status: ThreadListStatus, unread: boolean): number =>
  (status === "ready" ? (unread ? UNREAD_DONE_RANK : undefined) : HEADING_STATUS_RANK[status]) ??
  Number.POSITIVE_INFINITY;

/** The status of the member whose row status is most urgent, or null when none has one. */
export function resolveHeadingStatus(
  members: readonly EnvironmentThreadShell[],
  localLastVisitedAtById: Readonly<Record<string, string>>,
) {
  let best: {
    status: ThreadListStatus;
    unread: boolean;
    goal: boolean;
    rank: number;
    thread: EnvironmentThreadShell;
  } | null = null;
  for (const thread of members) {
    const lastVisitedAt = resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      localLastVisitedAtById[scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))],
    );
    const row = { ...thread, lastVisitedAt };
    const status = resolveThreadListRowStatus(row);
    const unread = status === "ready" && hasUnseenCompletion(row);
    const rank = threadStatusRank(status, unread);
    if (Number.isFinite(rank) && (best === null || rank < best.rank)) {
      best = { status, unread, goal: thread.goal?.status === "active", rank, thread };
    }
  }
  return best;
}
