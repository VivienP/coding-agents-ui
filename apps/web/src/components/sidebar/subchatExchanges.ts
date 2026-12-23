import { useSyncExternalStore } from "react";

import type { SubchatLinks } from "./subchatTree";

/** `up`: a sub-chat reported to a chat above it. `down`: a chat sent something to one below. */
export type SubchatDirection = "up" | "down";

/** How long a row shows the arrow of one exchange. The styles in index.css use the same time. */
export const SUBCHAT_EXCHANGE_MS = 3_000;
/** Between siblings, the receiver's arrow follows once the sender's has mostly filled. */
const SIBLING_RELAY_MS = 1_500;
/** Older messages, such as those a reconnect brings in, are not shown as happening now. */
const FRESH_MS = 30_000;

const isAbove = (ancestor: string, key: string, links: SubchatLinks) => {
  const seen = new Set<string>();
  for (let at = links.get(key)?.parentKey; at !== undefined; at = links.get(at)?.parentKey) {
    if (at === ancestor) return true;
    if (seen.has(at)) return false;
    seen.add(at);
  }
  return false;
};

const topOf = (key: string, links: SubchatLinks) => {
  const seen = new Set([key]);
  let top = key;
  for (let at = links.get(key)?.parentKey; at !== undefined; at = links.get(at)?.parentKey) {
    if (seen.has(at)) break;
    seen.add(at);
    top = at;
  }
  return top;
};

/** The rows that show an exchange. Chats of different families show nothing. */
export function routeSubchatExchange(
  from: string,
  to: string,
  links: SubchatLinks,
): ReadonlyArray<{
  readonly key: string;
  readonly direction: SubchatDirection;
  readonly delayMs: number;
}> {
  if (from === to) return [];
  if (isAbove(to, from, links)) return [{ key: from, direction: "up", delayMs: 0 }];
  if (isAbove(from, to, links)) return [{ key: to, direction: "down", delayMs: 0 }];
  if (topOf(from, links) !== topOf(to, links)) return [];
  return [
    { key: from, direction: "up", delayMs: 0 },
    { key: to, direction: "down", delayMs: SIBLING_RELAY_MS },
  ];
}

interface ShownExchange {
  readonly id: number;
  readonly direction: SubchatDirection;
}

let shown: ReadonlyMap<string, ShownExchange> = new Map();
let nextId = 1;
const listeners = new Set<() => void>();
const publish = (next: ReadonlyMap<string, ShownExchange>) => {
  shown = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function showSubchatExchange(from: string, to: string, links: SubchatLinks): void {
  for (const { key, direction, delayMs } of routeSubchatExchange(from, to, links)) {
    const start = () => {
      const id = nextId++;
      publish(new Map(shown).set(key, { id, direction }));
      setTimeout(() => {
        if (shown.get(key)?.id !== id) return;
        const next = new Map(shown);
        next.delete(key);
        publish(next);
      }, SUBCHAT_EXCHANGE_MS);
    };
    if (delayMs === 0) start();
    else setTimeout(start, delayMs);
  }
}

/** The exchange a row shows: its own, or the newest one under its folded branch. */
export function useSubchatExchange(keys: readonly string[]): ShownExchange | null {
  return useSyncExternalStore(subscribe, () => {
    let newest: ShownExchange | null = null;
    for (const key of keys) {
      const exchange = shown.get(key);
      if (exchange && (newest === null || exchange.id > newest.id)) newest = exchange;
    }
    return newest;
  });
}

export interface ExchangeThread {
  readonly key: string;
  readonly createdAt: string;
  readonly latestUserMessageAt: string | null;
  readonly latestUserAuthoredMessageAt?: string | null | undefined;
}

export interface AgentMessage {
  readonly senderKey: string;
  readonly createdAt: number;
}

/**
 * Notices messages that one family member's agent sends to another. A thread shell tells that a
 * message arrived and that the user did not write it; the sender takes one read of its messages.
 */
export function createSubchatExchangeWatcher(options: {
  readonly read: (key: string) => Promise<readonly AgentMessage[] | null>;
  readonly show: (from: string, to: string) => void;
  readonly now?: () => number;
}) {
  const now = options.now ?? Date.now;
  const seen = new Map<string, number>();
  let started = false;
  const time = (value: string | null | undefined) => (value ? Date.parse(value) || 0 : 0);

  return {
    update: (threads: readonly ExchangeThread[], links: SubchatLinks) => {
      if (threads.length === 0) return;
      const parents = new Set([...links.values()].map((link) => link.parentKey));
      for (const thread of threads) {
        const latest = time(thread.latestUserMessageAt);
        const inFamily = links.has(thread.key) || parents.has(thread.key);
        const last = seen.get(thread.key);
        // A chat that appears later is compared with its start, once its parent is known.
        if (!started || (!inFamily && last !== undefined)) {
          seen.set(thread.key, latest);
          continue;
        }
        if (!inFamily) continue;
        const since = last ?? time(thread.createdAt) - 1;
        if (latest <= since) continue;
        seen.set(thread.key, latest);
        if (time(thread.latestUserAuthoredMessageAt) >= latest || now() - latest > FRESH_MS) {
          continue;
        }
        void options.read(thread.key).then(
          (messages) => {
            for (const message of messages ?? []) {
              if (message.createdAt > since) options.show(message.senderKey, thread.key);
            }
          },
          (cause: unknown) => {
            console.warn("[SIDEBAR] Could not read who sent a message between chats.", cause);
          },
        );
      }
      started = true;
    },
  };
}
