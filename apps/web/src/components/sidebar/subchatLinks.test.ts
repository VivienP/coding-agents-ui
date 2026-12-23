import { EnvironmentId, ThreadId, type OrchestrationV2TurnItem } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { createSubchatLinkResolver, launchedThreadIds, type LinkableThread } from "./subchatLinks";

const environmentId = EnvironmentId.make("env");
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
const thread = (
  id: string,
  created: number,
  updated: number,
  over: Partial<LinkableThread> = {},
): LinkableThread => ({
  environmentId,
  id: ThreadId.make(id),
  projectId: "project",
  title: `Title ${id}`,
  createdAt: at(created),
  updatedAt: at(updated),
  launchedByAgent: false,
  ...over,
});
const child = (id: string, created: number) =>
  thread(id, created, created, { launchedByAgent: true });

function setup(histories: Record<string, readonly string[] | null>, minute = 120) {
  let time = Date.parse(at(minute));
  let pending: (() => void) | null = null;
  const saved: Record<string, string | null> = {};
  const read = vi.fn(async ({ id }: Pick<LinkableThread, "id">) => histories[id] ?? []);
  const resolver = createSubchatLinkResolver({
    read: async (item) => (histories[item.id] === null ? null : read(item)),
    save: (entries) => {
      for (const [key, { parentKey }] of entries) saved[key] = parentKey;
    },
    now: () => time,
    schedule: (run) => {
      pending = run;
      return () => {
        pending = null;
      };
    },
  });
  return {
    resolver,
    saved,
    read,
    histories,
    settle: async () => {
      for (let turn = 0; turn < 40; turn += 1) await Promise.resolve();
    },
    tick: (ms: number) => {
      time += ms;
      const run = pending;
      pending = null;
      run?.();
    },
    waiting: () => pending !== null,
  };
}

describe("launchedThreadIds", () => {
  const item = (over: object) =>
    ({
      type: "dynamic_tool",
      status: "completed",
      toolName: "mcp__t3-code__t3_thread_launch",
      ...over,
    }) as unknown as OrchestrationV2TurnItem;

  it("reads launches and batches, and nothing else", () => {
    expect(
      launchedThreadIds([
        item({ output: { threadId: "a" } }),
        item({ toolName: "t3-code.create_threads", output: { threads: [{ threadId: "b" }, {}] } }),
        item({ toolName: "mcp__t3-code__t3_thread_read", output: { threadId: "c" } }),
        item({ status: "failed", output: { threadId: "d" } }),
        item({}),
        { type: "command_execution" } as unknown as OrchestrationV2TurnItem,
      ]),
    ).toEqual(["a", "b"]);
  });
});

describe("createSubchatLinkResolver", () => {
  it("finds several children in one read of their parent", async () => {
    const run = setup({ parent: ["c1", "c2"] });
    run.resolver.update({
      threads: [child("c1", 10), child("c2", 11), thread("parent", 0, 60)],
      settled: new Set(),
    });
    await run.settle();
    expect(run.saved).toEqual({ "env:c1": "env:parent", "env:c2": "env:parent" });
    expect(run.read).toHaveBeenCalledTimes(1);
  });

  it("skips chats that cannot have launched the child", async () => {
    const run = setup({ parent: ["c1"] });
    run.resolver.update({
      threads: [
        child("c1", 10),
        thread("newer", 20, 60),
        thread("idle", 0, 5),
        thread("elsewhere", 0, 60, { environmentId: EnvironmentId.make("other") }),
        thread("parent", 0, 60),
      ],
      settled: new Set(),
    });
    await run.settle();
    expect(run.read.mock.calls.map(([item]) => item.id)).toEqual(["parent"]);
  });

  it("records that no parent exists once every candidate was read", async () => {
    const run = setup({});
    run.resolver.update({
      threads: [child("c1", 10), thread("parent", 0, 60)],
      settled: new Set(),
    });
    await run.settle();
    expect(run.saved).toEqual({ "env:c1": null });
  });

  it("does not conclude anything from a chat it could not read", async () => {
    const run = setup({ parent: null });
    run.resolver.update({
      threads: [child("c1", 10), thread("parent", 0, 60)],
      settled: new Set(),
    });
    await run.settle();
    expect(run.saved).toEqual({});
  });

  it("reads the parent again when the launch call lands after the child", async () => {
    const run = setup({}, 10);
    run.resolver.update({
      threads: [child("c1", 10), thread("parent", 0, 10)],
      settled: new Set(),
    });
    await run.settle();
    expect(run.saved).toEqual({});
    expect(run.waiting()).toBe(true);
    run.histories.parent = ["c1"];
    run.tick(5_000);
    await run.settle();
    expect(run.saved).toEqual({ "env:c1": "env:parent" });
  });

  it("asks nothing when every chat is settled", async () => {
    const run = setup({ parent: ["c1"] });
    run.resolver.update({
      threads: [child("c1", 10), thread("parent", 0, 60)],
      settled: new Set(["env:c1"]),
    });
    await run.settle();
    expect(run.read).not.toHaveBeenCalled();
  });
});
