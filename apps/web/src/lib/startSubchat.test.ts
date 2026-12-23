import { EnvironmentId, ProjectId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { mSource } from "gt-react";
import * as runtime from "@t3tools/client-runtime/state/runtime";
import { AsyncResult } from "effect/reactivity";
import { describe, expect, it, vi } from "vite-plus/test";

import * as links from "../components/sidebar/subchatLinks";
import { toastManager } from "../components/ui/toast";
import * as entities from "../state/entities";
import { makeThreadFixture } from "../test-fixtures";
import { isSubchatShortcut, startSubchat } from "./startSubchat";

const press = (key: string, held: Partial<Parameters<typeof isSubchatShortcut>[0]> = {}) =>
  isSubchatShortcut({
    key,
    ctrlKey: true,
    metaKey: false,
    shiftKey: true,
    altKey: false,
    repeat: false,
    isComposing: false,
    ...held,
  });

describe("sub-chat shortcut", () => {
  it("is Ctrl+Shift+U, or Cmd+Shift+U on a Mac", () => {
    expect(press("U")).toBe(true);
    expect(press("u")).toBe(true);
    expect(press("U", { ctrlKey: false, metaKey: true })).toBe(true);
  });

  it("ignores AltGr, a held key and other keys", () => {
    expect(press("U", { altKey: true })).toBe(false);
    expect(press("U", { repeat: true })).toBe(false);
    expect(press("U", { shiftKey: false })).toBe(false);
    expect(press("I")).toBe(false);
  });
});

describe("startSubchat", () => {
  const parent = makeThreadFixture({
    environmentId: EnvironmentId.make("local"),
    id: ThreadId.make("parent"),
    projectId: ProjectId.make("project"),
    title: "Release",
    branch: "main",
    worktreePath: "/work/release",
    runtimeMode: "full-access",
    modelSelection: { instanceId: ProviderInstanceId.make("claude"), model: "opus" },
  });
  const parentRef = { environmentId: parent.environmentId, threadId: parent.id };

  async function start(from: typeof parentRef | null, created = true) {
    using _parent = vi.spyOn(entities, "readThreadShell").mockReturnValue(parent);
    using _arrived = vi.spyOn(entities, "waitForThreadShell").mockResolvedValue(true);
    using create = vi
      .spyOn(runtime, "runAtomCommand")
      .mockResolvedValue(
        created ? AsyncResult.success(undefined) : AsyncResult.fail(new Error("offline")),
      );
    using save = vi.spyOn(links, "saveSubchatLinks").mockReturnValue(undefined);
    using toast = vi.spyOn(toastManager, "add").mockReturnValue("toast");
    const navigate = vi.fn().mockResolvedValue(undefined);
    await startSubchat({ navigate }, from, mSource);
    return {
      request: create.mock.calls[0]?.[2] as { readonly input: { readonly threadId: string } },
      saved: save.mock.calls,
      toasts: toast.mock.calls.length,
      visited: navigate.mock.calls,
    };
  }

  it("creates a chat like its parent, links it and opens it", async () => {
    const { request, saved, visited } = await start(parentRef);
    const { input } = request;
    expect(input).toMatchObject({
      projectId: "project",
      title: "New thread",
      branch: "main",
      worktreePath: "/work/release",
      runtimeMode: "full-access",
      modelSelection: parent.modelSelection,
    });
    expect(saved).toEqual([
      [[[`local:${input.threadId}`, { parentKey: "local:parent", title: "Release" }]]],
    ]);
    expect(visited).toMatchObject([
      [{ params: { environmentId: "local", threadId: input.threadId } }],
    ]);
  });

  it("links nothing and says so when the chat cannot be created", async () => {
    expect(await start(parentRef, false)).toMatchObject({ saved: [], toasts: 1, visited: [] });
  });

  it("asks for a first message in a chat that does not exist yet", async () => {
    expect(await start(null)).toMatchObject({ request: undefined, toasts: 1, visited: [] });
  });
});
