import { describe, expect, it } from "vite-plus/test";

import {
  arrangeSubchats,
  followPinnedParents,
  subchatFamilyKeys,
  type SubchatLink,
  type SubchatThread,
} from "./subchatTree";

const thread = (key: string, minute = 0, grouped = false): SubchatThread => ({
  key,
  title: key.toUpperCase(),
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
  grouped,
});
const links = (edges: Record<string, string>) =>
  new Map<string, SubchatLink>(
    Object.entries(edges).map(([child, parentKey]) => [
      child,
      { parentKey, title: `stored ${parentKey}` },
    ]),
  );
const arrange = (
  threads: readonly SubchatThread[],
  edges: Record<string, string>,
  options: {
    collapsed?: readonly string[];
    openKey?: string;
    placeByRoot?: boolean;
    titles?: Record<string, string>;
  } = {},
) =>
  arrangeSubchats({
    threads,
    links: links(edges),
    collapsed: new Set(options.collapsed),
    openKey: options.openKey ?? null,
    placeByRoot: options.placeByRoot ?? false,
    titleOf: (key) => options.titles?.[key],
  });

// Travail en parallèle > (Chat 1 > (Sous-chat 1, Sous-chat 2), Chat 2, Chat 3)
const family = [
  thread("other", 9),
  thread("root", 0),
  thread("c3", 3),
  thread("s2", 5),
  thread("c1", 1),
  thread("c2", 2),
  thread("s1", 4),
];
const familyLinks = { c1: "root", c2: "root", c3: "root", s1: "c1", s2: "c1" };

describe("arrangeSubchats", () => {
  it("leaves a list without links alone", () => {
    const result = arrange([thread("b"), thread("a")], {});
    expect(result.order).toEqual(["b", "a"]);
    expect(result.rows.size).toBe(0);
  });

  it("nests every level under its parent, oldest first", () => {
    const result = arrange(family, familyLinks);
    expect(result.order).toEqual(["other", "root", "c1", "s1", "s2", "c2", "c3"]);
    expect([...result.rows].map(([key, row]) => [key, row.depth, row.rails])).toEqual([
      ["root", 0, ""],
      ["c1", 1, "|"],
      ["s1", 2, "||"],
      ["s2", 2, "| "],
      ["c2", 1, "|"],
      ["c3", 1, " "],
    ]);
    expect(result.rows.get("root")).toMatchObject({ childCount: 3, collapsed: false, folded: [] });
    expect(result.rows.get("s1")).toMatchObject({ rootKey: "root", parentKey: "c1" });
    expect(result.rows.has("other")).toBe(false);
  });

  it("moves a family to the place of its most recent member", () => {
    const threads = [thread("child", 1), thread("other", 2), thread("root", 0)];
    expect(arrange(threads, { child: "root" }).order).toEqual(["root", "child", "other"]);
    expect(arrange(threads, { child: "root" }, { placeByRoot: true }).order).toEqual([
      "other",
      "root",
      "child",
    ]);
  });

  it("folds a branch and lists what it hides", () => {
    const result = arrange(family, familyLinks, { collapsed: ["c1"] });
    expect(result.order).toEqual(["other", "root", "c1", "s1", "s2", "c2", "c3"]);
    expect([...result.hidden]).toEqual(["s1", "s2"]);
    expect(result.rows.get("c1")).toMatchObject({ collapsed: true, folded: ["s1", "s2"] });
    expect(result.rows.get("c1")?.rails).toBe("|");
  });

  it("keeps the open chat visible under a folded branch", () => {
    const result = arrange(family, familyLinks, { collapsed: ["root"], openKey: "s2" });
    expect([...result.hidden]).toEqual(["c1", "s1", "c2", "c3"]);
    expect(result.rows.get("root")?.folded).toEqual(["c1", "s1", "c2", "c3"]);
    expect(result.rows.get("s2")).toMatchObject({ depth: 1, rails: " ", rootKey: "root" });
  });

  it("offers no branch on an open parent shown under a folded one", () => {
    const result = arrange(family, familyLinks, { collapsed: ["root"], openKey: "c1" });
    expect(result.rows.get("c1")).toMatchObject({ childCount: 0, collapsed: false, depth: 1 });
  });

  it("ignores a fold on a chat with no children", () => {
    expect(arrange(family, familyLinks, { collapsed: ["s1"] }).rows.get("s1")).toMatchObject({
      collapsed: false,
      folded: [],
    });
  });

  it("names the parent of a chat whose parent is not listed", () => {
    const result = arrange(
      [thread("a"), thread("b")],
      { a: "gone", b: "settled" },
      {
        titles: { settled: "Live name" },
      },
    );
    expect(result.rows.get("a")).toMatchObject({ depth: 0, detachedFrom: "stored gone" });
    expect(result.rows.get("b")).toMatchObject({ depth: 0, detachedFrom: "Live name" });
  });

  it("stops indenting after four levels and names the parent instead", () => {
    const threads = ["l0", "l1", "l2", "l3", "l4", "l5", "l6"].map((key, at) => thread(key, at));
    const edges = { l1: "l0", l2: "l1", l3: "l2", l4: "l3", l5: "l4", l6: "l5" };
    const { rows } = arrange(threads, edges);
    expect(rows.get("l4")).toMatchObject({ depth: 4, rails: "   |", deepParentTitle: null });
    expect(rows.get("l5")).toMatchObject({ depth: 5, rails: "   |", deepParentTitle: "L4" });
    expect(rows.get("l6")).toMatchObject({ depth: 6, rails: "    ", deepParentTitle: "L5" });
  });

  it("survives links that form a cycle", () => {
    const result = arrange([thread("a"), thread("b"), thread("c")], { a: "b", b: "a", c: "c" });
    expect([...result.order].sort()).toEqual(["a", "b", "c"]);
  });

  it("leaves native groups to their own outline", () => {
    const result = arrange([thread("root", 0, true), thread("a", 1), thread("b", 2, true)], {
      a: "root",
      b: "a",
    });
    expect(result.order).toEqual(["root", "a", "b"]);
    expect(result.rows.has("b")).toBe(false);
    expect(result.rows.get("a")).toMatchObject({ depth: 0, detachedFrom: "stored root" });
  });
});

describe("followPinnedParents", () => {
  it("moves every descendant of a pinned chat, and nothing else", () => {
    const result = followPinnedParents({
      pinned: [thread("root")],
      active: [thread("grandchild"), thread("other"), thread("child")],
      links: links({ child: "root", grandchild: "child", other: "gone" }),
      describe: (item) => item,
    });
    expect(result.pinned.map((item) => item.key)).toEqual(["root", "grandchild", "child"]);
    expect(result.active.map((item) => item.key)).toEqual(["other"]);
  });
});

describe("subchatFamilyKeys", () => {
  it("lists parents and children that are both present", () => {
    const keys = subchatFamilyKeys(
      [thread("root"), thread("child"), thread("orphan"), thread("alone")],
      links({ child: "root", orphan: "gone" }),
    );
    expect([...keys].sort()).toEqual(["child", "root"]);
  });
});
