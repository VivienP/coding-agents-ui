import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, OrchestrationV2TurnItem, ThreadId } from "@t3tools/contracts";
import { resolveT3McpToolId } from "@t3tools/shared/t3McpToolPresentation";
import * as Schema from "effect/Schema";

import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "../../hooks/useLocalStorage";
import type { SubchatLink, SubchatLinks } from "./subchatTree";

/**
 * Who launched each chat. The server keeps no parent for a chat that an agent launches with
 * `t3_thread_launch`: only the launch call in the parent's history names the child. This client
 * reads that call once and remembers the answer here. Chats made with the sub-chat shortcut are
 * written directly.
 */
const LINKS_KEY = "t3code:sidebar:subchat-links";
/** A null parent records that every possible parent was read and none launched the chat. */
const StoredLinks = Schema.Record(
  Schema.String,
  Schema.Struct({ parentKey: Schema.NullOr(Schema.String), title: Schema.String }),
);
type StoredLinks = typeof StoredLinks.Type;
const NO_STORED_LINKS: StoredLinks = {};
const MAX_STORED_LINKS = 1_000;

const knownLinks = (stored: StoredLinks): SubchatLinks =>
  new Map(
    Object.entries(stored).flatMap(([key, { parentKey, title }]): Array<[string, SubchatLink]> =>
      parentKey === null ? [] : [[key, { parentKey, title }]],
    ),
  );

export function useSubchatLinks(): { links: SubchatLinks; settled: ReadonlySet<string> } {
  const [stored] = useLocalStorage(LINKS_KEY, NO_STORED_LINKS, StoredLinks);
  return { links: knownLinks(stored), settled: new Set(Object.keys(stored)) };
}

export const readSubchatLinks = (): SubchatLinks =>
  knownLinks(readLocalStorageValue(LINKS_KEY, NO_STORED_LINKS, StoredLinks));

export function saveSubchatLinks(
  entries: ReadonlyArray<
    readonly [string, { readonly parentKey: string | null; readonly title: string }]
  >,
): void {
  if (entries.length === 0) return;
  writeLocalStorageValue(
    LINKS_KEY,
    (current: StoredLinks) =>
      Object.fromEntries(
        Object.entries({ ...current, ...Object.fromEntries(entries) }).slice(-MAX_STORED_LINKS),
      ),
    NO_STORED_LINKS,
    StoredLinks,
  );
}

const LAUNCH_TOOLS: ReadonlySet<string | null> = new Set(["t3_thread_launch", "create_threads"]);

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null;

/** The threads that a chat's own launch calls created. */
export function launchedThreadIds(items: readonly OrchestrationV2TurnItem[]): readonly string[] {
  return items.flatMap((item) => {
    if (item.type !== "dynamic_tool" || item.status !== "completed") return [];
    if (!LAUNCH_TOOLS.has(resolveT3McpToolId(item.toolName)) || !isRecord(item.output)) return [];
    const { threadId, threads } = item.output;
    return [
      threadId,
      ...(Array.isArray(threads) ? threads.map((t) => (isRecord(t) ? t.threadId : null)) : []),
    ].filter((id) => typeof id === "string");
  });
}

export interface LinkableThread {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly projectId: string;
  readonly title: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** An agent launched it and the server names no parent. */
  readonly launchedByAgent: boolean;
}

/** The launch call lands in the parent's history a moment after the child appears. */
const LAUNCH_RECORD_DELAY_MS = 60_000;
const RESCAN_MS = 5_000;

const keyOf = (thread: Pick<LinkableThread, "environmentId" | "id">) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

/**
 * Finds the parent of each chat an agent launched, by reading the histories of the chats that
 * could have launched it, one at a time and each once.
 */
export function createSubchatLinkResolver(options: {
  /** Launched thread ids in a chat's recent history, or null when it cannot be read. */
  readonly read: (
    thread: Pick<LinkableThread, "environmentId" | "id">,
  ) => Promise<readonly string[] | null>;
  readonly save: typeof saveSubchatLinks;
  readonly now?: () => number;
  readonly schedule?: (run: () => void, delayMs: number) => () => void;
}) {
  const now = options.now ?? Date.now;
  const schedule =
    options.schedule ??
    ((run, delayMs) => {
      const timer = setTimeout(run, delayMs);
      return () => clearTimeout(timer);
    });
  const readAt = new Map<string, number>();
  const unreadable = new Set<string>();
  // Answers found this session, so a chat is not searched again before its save comes back.
  const answered = new Set<string>();
  let threads: readonly LinkableThread[] = [];
  let settled: ReadonlySet<string> = new Set();
  let reading = false;
  let stopped = false;
  let cancelRescan: (() => void) | null = null;

  const possibleParents = (child: LinkableThread) => {
    const born = Date.parse(child.createdAt);
    return threads
      .filter(
        (thread) =>
          thread.environmentId === child.environmentId &&
          thread.id !== child.id &&
          Date.parse(thread.createdAt) <= born &&
          Date.parse(thread.updatedAt) >= born,
      )
      .sort(
        (left, right) =>
          Number(right.projectId === child.projectId) -
            Number(left.projectId === child.projectId) ||
          Date.parse(right.createdAt) - Date.parse(left.createdAt),
      );
  };

  const step = () => {
    if (reading || stopped) return;
    cancelRescan?.();
    cancelRescan = null;
    const time = now();
    let waits = false;
    for (const child of threads) {
      const childKey = keyOf(child);
      if (!child.launchedByAgent || settled.has(childKey) || answered.has(childKey)) continue;
      const recordedBy = Date.parse(child.createdAt) + LAUNCH_RECORD_DELAY_MS;
      const parents = possibleParents(child);
      let childWaits = false;
      for (const parent of parents) {
        const last = readAt.get(keyOf(parent));
        if (last !== undefined && last >= recordedBy) continue;
        if (last !== undefined && time - last < RESCAN_MS) {
          childWaits = true;
          continue;
        }
        void readParent(parent);
        return;
      }
      if (childWaits || time < recordedBy) waits = true;
      else if (!parents.some((parent) => unreadable.has(keyOf(parent)))) {
        answered.add(childKey);
        options.save([[childKey, { parentKey: null, title: "" }]]);
      }
    }
    if (waits) cancelRescan = schedule(step, RESCAN_MS);
  };

  const readParent = async (parent: LinkableThread) => {
    reading = true;
    const parentKey = keyOf(parent);
    const launched = await options.read(parent).catch(() => null);
    reading = false;
    if (stopped) return;
    readAt.set(parentKey, now());
    if (launched === null) unreadable.add(parentKey);
    else {
      unreadable.delete(parentKey);
      const found = launched
        .map((id) => scopedThreadKey(scopeThreadRef(parent.environmentId, id as ThreadId)))
        .filter((key) => key !== parentKey && !settled.has(key) && !answered.has(key));
      for (const key of found) answered.add(key);
      options.save(found.map((key) => [key, { parentKey, title: parent.title }] as const));
    }
    step();
  };

  return {
    update: (input: {
      readonly threads: readonly LinkableThread[];
      readonly settled: ReadonlySet<string>;
    }) => {
      threads = input.threads;
      settled = input.settled;
      step();
    },
    stop: () => {
      stopped = true;
      cancelRescan?.();
    },
  };
}
