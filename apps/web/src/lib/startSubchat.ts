import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { AnyRouter } from "@tanstack/react-router";
import { msg, type M } from "gt-react";

import { saveSubchatLinks } from "../components/sidebar/subchatLinks";
import { toastManager } from "../components/ui/toast";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readThreadShell, waitForThreadShell } from "../state/entities";
import { threadEnvironment } from "../state/threads";
import { buildThreadRouteParams } from "../threadRoutes";
import { newThreadId } from "./utils";

/**
 * Ctrl+Shift+U. Fixed: the server checks the names of rebindable commands, and it comes with the
 * app, so a command of this frontend's own cannot be one of them.
 */
export const isSubchatShortcut = (
  event: Pick<
    KeyboardEvent,
    "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "repeat" | "isComposing"
  >,
) =>
  (event.ctrlKey || event.metaKey) &&
  event.shiftKey &&
  !event.altKey &&
  !event.repeat &&
  !event.isComposing &&
  event.key.toLowerCase() === "u";

/**
 * Opens an empty chat under the one on screen, with the same project, folder, model and
 * permissions. Its first message tells its agent about the family (subchatContext.ts).
 */
export async function startSubchat(
  router: Pick<AnyRouter, "navigate">,
  parentRef: ScopedThreadRef | null,
  m: M,
): Promise<void> {
  const parent = parentRef === null ? null : readThreadShell(parentRef);
  if (parentRef === null || parent === null) {
    toastManager.add({
      type: "info",
      title: m(msg("Send a first message here before you open a sub-chat")),
    });
    return;
  }
  const { environmentId } = parentRef;
  const threadId = newThreadId();
  const childRef = scopeThreadRef(environmentId, threadId);
  const created = await runAtomCommand(
    appAtomRegistry,
    threadEnvironment.create,
    {
      environmentId,
      input: {
        threadId,
        projectId: parent.projectId,
        // The server names a thread after its first message only while it has this exact title.
        // oxlint-disable-next-line t3code/no-untranslated-copy -- the placeholder title the server knows
        title: "New thread",
        modelSelection: parent.modelSelection,
        runtimeMode: parent.runtimeMode,
        interactionMode: parent.interactionMode,
        branch: parent.branch,
        worktreePath: parent.worktreePath,
      },
    },
    { label: "create sub-chat" },
  );
  if (created._tag === "Failure") {
    toastManager.add({ type: "error", title: m(msg("Could not create the sub-chat")) });
    return;
  }
  saveSubchatLinks([
    [scopedThreadKey(childRef), { parentKey: scopedThreadKey(parentRef), title: parent.title }],
  ]);
  if (!(await waitForThreadShell(childRef))) {
    toastManager.add({
      type: "warning",
      title: m(msg("The sub-chat was created, but it did not reach this window yet")),
    });
    return;
  }
  await router.navigate({
    to: "/$environmentId/$threadId",
    params: buildThreadRouteParams(childRef),
  });
}
