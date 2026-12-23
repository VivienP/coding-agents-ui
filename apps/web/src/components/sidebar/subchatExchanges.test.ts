import { describe, expect, it, vi } from "vite-plus/test";

import {
  createSubchatExchangeWatcher,
  routeSubchatExchange,
  type ExchangeThread,
} from "./subchatExchanges";

const links = new Map(
  Object.entries({ c1: "root", c2: "root", s1: "c1" }).map(([key, parentKey]) => [
    key,
    { parentKey, title: "" },
  ]),
);
const rows = (from: string, to: string) =>
  routeSubchatExchange(from, to, links).map(({ key, direction }) => `${key} ${direction}`);

describe("routeSubchatExchange", () => {
  it("goes up to a parent and down to a sub-chat, at any distance", () => {
    expect(rows("c1", "root")).toEqual(["c1 up"]);
    expect(rows("root", "c1")).toEqual(["c1 down"]);
    expect(rows("s1", "root")).toEqual(["s1 up"]);
    expect(rows("root", "s1")).toEqual(["s1 down"]);
  });

  it("goes up then down between siblings", () => {
    expect(rows("c1", "c2")).toEqual(["c1 up", "c2 down"]);
  });

  it("shows nothing between unrelated chats", () => {
    expect(rows("c1", "stranger")).toEqual([]);
    expect(rows("c1", "c1")).toEqual([]);
  });
});

describe("createSubchatExchangeWatcher", () => {
  const start = Date.UTC(2026, 0, 1);
  const iso = (seconds: number) => new Date(start + seconds * 1_000).toISOString();
  const chat = (key: string, latest: number | null, authored = latest): ExchangeThread => ({
    key,
    createdAt: iso(0),
    latestUserMessageAt: latest === null ? null : iso(latest),
    latestUserAuthoredMessageAt: authored === null ? null : iso(authored),
  });
  const setup = (senders: Record<string, readonly [string, number][]>, seconds: number) => {
    const read = vi.fn(async (key: string) =>
      (senders[key] ?? []).map(([senderKey, at]) => ({ senderKey, createdAt: start + at * 1_000 })),
    );
    const show = vi.fn();
    return {
      read,
      show,
      watcher: createSubchatExchangeWatcher({ read, show, now: () => start + seconds * 1_000 }),
    };
  };
  const flush = async () => {
    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
  };

  it("shows only the messages that arrive while it watches", async () => {
    const run = setup(
      {
        root: [
          ["c1", 5],
          ["c1", 20],
        ],
      },
      21,
    );
    run.watcher.update([chat("root", 5, 1)], links);
    run.watcher.update([chat("root", 20, 1)], links);
    await flush();
    expect(run.show.mock.calls).toEqual([["c1", "root"]]);
  });

  it("reads nothing when the user wrote the message", async () => {
    const run = setup({}, 21);
    run.watcher.update([chat("root", 5)], links);
    run.watcher.update([chat("root", 20)], links);
    await flush();
    expect(run.read).not.toHaveBeenCalled();
  });

  it("shows the first message of a new sub-chat once its parent is known", async () => {
    const run = setup({ new: [["root", 10]] }, 12);
    run.watcher.update([chat("root", 5)], links);
    run.watcher.update([chat("root", 5), chat("new", 10, null)], links);
    await flush();
    expect(run.show).not.toHaveBeenCalled();
    const linked = new Map([...links, ["new", { parentKey: "root", title: "" }]]);
    run.watcher.update([chat("root", 5), chat("new", 10, null)], linked);
    await flush();
    expect(run.show.mock.calls).toEqual([["root", "new"]]);
  });

  it("ignores messages that a reconnect brings in late", async () => {
    const run = setup({ root: [["c1", 20]] }, 300);
    run.watcher.update([chat("root", 5, 1)], links);
    run.watcher.update([chat("root", 20, 1)], links);
    await flush();
    expect(run.read).not.toHaveBeenCalled();
  });
});
