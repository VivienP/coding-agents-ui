import { RegistryContext } from "@effect/atom-react";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  createEnvironmentRpcQueryAtomFamily,
  executeAtomQuery,
} from "@t3tools/client-runtime/state/runtime";
import {
  ORCHESTRATION_V2_WS_METHODS,
  type EnvironmentId,
  type OrchestrationV2ThreadProjection,
  type ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import type { AtomRegistry } from "effect/reactivity";
import { useContext, useEffect, useState } from "react";

import { connectionAtomRuntime } from "../../connection/runtime";
import {
  createSubchatExchangeWatcher,
  showSubchatExchange,
  type AgentMessage,
} from "./subchatExchanges";
import {
  createSubchatLinkResolver,
  launchedThreadIds,
  readSubchatLinks,
  saveSubchatLinks,
  useSubchatLinks,
  type LinkableThread,
} from "./subchatLinks";
import type { SubchatLinks } from "./subchatTree";

const READ_TIMEOUT_MS = 20_000;

const recentHistory = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:orchestration:subchat-history",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadProjection,
  staleTimeMs: 0,
  idleTtlMs: 0,
});

async function readHistory(
  registry: AtomRegistry.AtomRegistry,
  thread: { readonly environmentId: EnvironmentId; readonly id: ThreadId },
  field: "turnItems" | "messages",
): Promise<OrchestrationV2ThreadProjection | null> {
  const result = await executeAtomQuery(
    registry,
    recentHistory({
      environmentId: thread.environmentId,
      input: {
        threadId: thread.id,
        fields: [field],
        acceptPrunedOffWindowMessages: true,
        omitCheckpointFiles: true,
      },
    }),
    {
      label: "sub-chat history",
      reportFailure: false,
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    },
  );
  return result._tag === "Success" ? result.value : null;
}

/** Messages that agents sent to this chat, from its recent history. */
async function readAgentMessages(
  registry: AtomRegistry.AtomRegistry,
  key: string,
): Promise<readonly AgentMessage[] | null> {
  const ref = parseScopedThreadKey(key);
  if (ref === null) return null;
  const { environmentId, threadId } = ref;
  const history = await readHistory(registry, { environmentId, id: threadId }, "messages");
  return (
    history?.messages.flatMap((message) =>
      message.role === "user" && message.createdBy === "agent" && message.senderThreadId
        ? [
            {
              senderKey: scopedThreadKey(scopeThreadRef(environmentId, message.senderThreadId)),
              createdAt: DateTime.toEpochMillis(message.createdAt),
            },
          ]
        : [],
    ) ?? null
  );
}

const linkable = (thread: EnvironmentThreadShell): LinkableThread => ({
  environmentId: thread.environmentId,
  id: thread.id,
  projectId: thread.projectId,
  title: thread.title,
  createdAt: thread.createdAt,
  updatedAt: thread.updatedAt,
  launchedByAgent:
    thread.source.createdBy === "agent" &&
    thread.source.creationSource === "mcp" &&
    thread.lineage.parentThreadId === null,
});

/**
 * Who launched each chat in the list. Also looks for the parents still unknown, and shows the
 * exchanges between family members as they happen.
 */
export function useSubchatTree(threads: readonly EnvironmentThreadShell[]): SubchatLinks {
  const registry = useContext(RegistryContext);
  const { links, settled } = useSubchatLinks();
  const [resolver] = useState(() =>
    createSubchatLinkResolver({
      read: async (thread) => {
        const history = await readHistory(registry, thread, "turnItems");
        return history === null ? null : launchedThreadIds(history.turnItems);
      },
      save: saveSubchatLinks,
    }),
  );
  const [watcher] = useState(() =>
    createSubchatExchangeWatcher({
      read: (key) => readAgentMessages(registry, key),
      // Read when the messages arrive: a new sub-chat's link can land after its first message.
      show: (from, to) => showSubchatExchange(from, to, readSubchatLinks()),
    }),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- feeds thread updates to the history reader, which asks the server
  useEffect(() => {
    resolver.update({ threads: threads.map(linkable), settled });
  }, [resolver, settled, threads]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- feeds thread updates to the exchange watcher, which asks the server
  useEffect(() => {
    watcher.update(
      threads.map((thread) => ({
        key: scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        createdAt: thread.createdAt,
        latestUserMessageAt: thread.latestUserMessageAt,
        latestUserAuthoredMessageAt: thread.latestUserAuthoredMessageAt,
      })),
      links,
    );
  }, [links, threads, watcher]);
  return links;
}
