import {
  ComposerContextId,
  type ComposerContextRecord,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { formatComposerContextReference } from "@t3tools/shared/composerContextReferences";
import {
  parseScopedThreadKey,
  scopedThreadKey,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { readLocalStorageValue, writeLocalStorageValue } from "../../hooks/useLocalStorage";
import { readThreadShell } from "../../state/entities";
import { readSubchatLinks } from "./subchatLinks";
import type { SubchatLinks } from "./subchatTree";

/** The record kind that tells an agent it works in a sub-chat. The app shows it as a small chip. */
export const SUBCHAT_CONTEXT_KIND = "subchat-family";

export interface SubchatFamilyMember {
  readonly environmentId: EnvironmentId;
  readonly id: ThreadId;
  readonly title: string;
}

/** Changes when the parent or the set of siblings does, so each change is told once. */
export const subchatFamilySignature = (
  parent: SubchatFamilyMember,
  siblings: readonly SubchatFamilyMember[],
) => [parent.id, ...siblings.map((sibling) => sibling.id).sort()].join("\n");

/**
 * What the agent of a sub-chat needs to report to its parent and its siblings. The payload goes
 * to the agent only and stays in English, like every agent prompt.
 */
export function subchatFamilyContext(input: {
  readonly parent: SubchatFamilyMember;
  readonly siblings: readonly SubchatFamilyMember[];
  readonly label: string;
  readonly id: string;
}): { readonly text: string; readonly record: ComposerContextRecord } {
  const { parent, siblings, label, id } = input;
  const contextId = ComposerContextId.make(`subchat-${id}`);
  const member = ({ id: threadId, title }: SubchatFamilyMember) => ({ threadId, title });
  return {
    text: formatComposerContextReference({
      kind: SUBCHAT_CONTEXT_KIND,
      contextId,
      label,
    }),
    record: {
      version: 1,
      contextId,
      kind: SUBCHAT_CONTEXT_KIND,
      label,
      payload: {
        role: "This chat is a sub-chat. The user opened it from the parent chat below.",
        parent: member(parent),
        siblings: siblings.map(member),
        instructions: [
          "When you finish the user's request, or learn something the parent chat needs, send it a short summary with t3_thread_send and the parent's threadId. Do this without asking.",
          "When a result matters to a sibling chat, send it to that sibling the same way.",
          "To see what one of these chats already knows, read it with t3_thread_read.",
          "Do not answer a message that only acknowledges or reports, so chats do not loop.",
        ],
      },
    },
  };
}

/** The parent and the other sub-chats of a chat, leaving out those archived or deleted. */
export function subchatFamily<Member extends SubchatFamilyMember>(
  key: string,
  links: SubchatLinks,
  read: (key: string) => Member | null,
): { readonly parent: Member; readonly siblings: readonly Member[] } | null {
  const parentKey = links.get(key)?.parentKey;
  const parent = parentKey === undefined ? null : read(parentKey);
  if (parent === null) return null;
  const siblings = [...links].flatMap(([siblingKey, link]) => {
    if (siblingKey === key || link.parentKey !== parentKey) return [];
    const sibling = read(siblingKey);
    return sibling === null ? [] : [sibling];
  });
  return { parent, siblings };
}

/** What each sub-chat's agent was last told of its family. */
const TOLD_KEY = "t3code:sidebar:subchat-family-told";
const Told = Schema.Record(Schema.String, Schema.String);
const NOTHING_TOLD: typeof Told.Type = {};
const MAX_TOLD = 1_000;

const readMember = (key: string) => {
  const ref = parseScopedThreadKey(key);
  const shell = ref === null ? null : readThreadShell(ref);
  return shell === null || shell.archivedAt !== null ? null : shell;
};

/** The family news the next message to this chat's agent should carry, or null. */
export function pendingSubchatFamily(
  threadRef: ScopedThreadRef,
  id: string,
  labelFor: (parentTitle: string) => string,
): (ReturnType<typeof subchatFamilyContext> & { readonly markTold: () => void }) | null {
  const key = scopedThreadKey(scopeThreadRef(threadRef.environmentId, threadRef.threadId));
  const family = subchatFamily(key, readSubchatLinks(), readMember);
  if (family === null) return null;
  const signature = subchatFamilySignature(family.parent, family.siblings);
  if (readLocalStorageValue(TOLD_KEY, NOTHING_TOLD, Told)[key] === signature) return null;
  return {
    ...subchatFamilyContext({ ...family, id, label: labelFor(family.parent.title) }),
    markTold: () =>
      writeLocalStorageValue(
        TOLD_KEY,
        (told: typeof Told.Type) =>
          Object.fromEntries(Object.entries({ ...told, [key]: signature }).slice(-MAX_TOLD)),
        NOTHING_TOLD,
        Told,
      ),
  };
}
