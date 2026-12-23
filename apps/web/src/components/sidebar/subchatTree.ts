/**
 * The sidebar's sub-chat tree: chats an agent launched list under the chat that launched them.
 * Everything here works on scoped thread keys, so the ordering is testable without a sidebar.
 */

/** The chat that launched a chat. `title` names it once it is archived or deleted. */
export interface SubchatLink {
  readonly parentKey: string;
  readonly title: string;
}

export type SubchatLinks = ReadonlyMap<string, SubchatLink>;

export const NO_SUBCHAT_LINKS: SubchatLinks = new Map();

/** Rows stop indenting after this level; deeper rows name their parent on hover instead. */
export const MAX_SUBCHAT_INDENT = 4;

export interface SubchatThread {
  readonly key: string;
  readonly title: string;
  readonly createdAt: string;
  /** Threads in a native group keep that group's outline and take no part in the tree. */
  readonly grouped: boolean;
}

export interface SubchatRow {
  /** The family's top chat in this section. A top chat names itself. */
  readonly rootKey: string;
  /** The row this one lists under, or null for a top chat. */
  readonly parentKey: string | null;
  readonly depth: number;
  /**
   * One character for each indented level: `|` when that level's line goes on below this row,
   * a space when it does not. The last character is the row's own elbow. A string, so that
   * memoized rows compare it by value.
   */
  readonly rails: string;
  readonly childCount: number;
  readonly collapsed: boolean;
  /** Every chat below this one, top to bottom, when the branch is folded. */
  readonly folded: readonly string[];
  /** The launching chat's name, when it is not listed above this row. */
  readonly detachedFrom: string | null;
  /** The parent's name on rows past the last indent. */
  readonly deepParentTitle: string | null;
}

export interface SubchatArrangement {
  /** Every key of the section, families together, folded rows included. */
  readonly order: readonly string[];
  /** Rows of families and detached chats. A plain chat has none. */
  readonly rows: ReadonlyMap<string, SubchatRow>;
  /** Keys a folded branch hides. */
  readonly hidden: ReadonlySet<string>;
  /** The top chat above each nested key, folded or not. Top chats have no entry. */
  readonly roots: ReadonlyMap<string, string>;
}

/** The nearest listed parent of each key, without cycles, grouped threads or unlisted parents. */
function listedParents(
  threads: ReadonlyMap<string, SubchatThread>,
  links: SubchatLinks,
): Map<string, string> {
  const parents = new Map<string, string>();
  for (const [key, thread] of threads) {
    const parentKey = links.get(key)?.parentKey;
    const parent = parentKey === undefined ? undefined : threads.get(parentKey);
    if (thread.grouped || parent === undefined || parent.grouped) continue;
    let ancestor: string | undefined = parent.key;
    while (ancestor !== undefined && ancestor !== key) ancestor = parents.get(ancestor);
    if (ancestor === undefined) parents.set(key, parent.key);
  }
  return parents;
}

/** Chats with a parent or a child among `threads`. They stay out of the Working shelf. */
export function subchatFamilyKeys(
  threads: readonly SubchatThread[],
  links: SubchatLinks,
): ReadonlySet<string> {
  const family = new Set<string>();
  if (links.size === 0) return family;
  const byKey = new Map(threads.map((thread) => [thread.key, thread]));
  for (const [child, parent] of listedParents(byKey, links)) family.add(child).add(parent);
  return family;
}

/** Splits Active so that chats launched from a pinned chat list with it. */
export function followPinnedParents<T>(input: {
  readonly pinned: readonly T[];
  readonly active: readonly T[];
  readonly links: SubchatLinks;
  readonly describe: (thread: T) => SubchatThread;
}): { readonly pinned: readonly T[]; readonly active: readonly T[] } {
  const { pinned, active, links, describe } = input;
  if (links.size === 0 || pinned.length === 0) return { pinned, active };
  const pinnedKeys = new Set(pinned.map((thread) => describe(thread).key));
  const parents = listedParents(
    new Map([...pinned, ...active].map(describe).map((thread) => [thread.key, thread])),
    links,
  );
  const follows = (thread: T) => {
    let key: string | undefined = parents.get(describe(thread).key);
    while (key !== undefined && !pinnedKeys.has(key)) key = parents.get(key);
    return key !== undefined;
  };
  const following = active.filter(follows);
  return following.length === 0
    ? { pinned, active }
    : {
        pinned: [...pinned, ...following],
        active: active.filter((thread) => !following.includes(thread)),
      };
}

/**
 * Lists each family as one block. The block sits where its first listed member would, so the
 * latest activity in a family carries all of it; with `placeByRoot`, it sits at its top chat.
 */
export function arrangeSubchats(input: {
  readonly threads: readonly SubchatThread[];
  readonly links: SubchatLinks;
  readonly collapsed: ReadonlySet<string>;
  /** A folded branch still shows the open chat. */
  readonly openKey: string | null;
  readonly placeByRoot: boolean;
  /** Names a parent that this section does not list. */
  readonly titleOf: (key: string) => string | undefined;
}): SubchatArrangement {
  const { threads, links, collapsed, openKey, placeByRoot, titleOf } = input;
  const byKey = new Map(threads.map((thread) => [thread.key, thread]));
  const rows = new Map<string, SubchatRow>();
  const hidden = new Set<string>();
  const roots = new Map<string, string>();
  if (links.size === 0) return { order: [...byKey.keys()], rows, hidden, roots };

  const parents = listedParents(byKey, links);
  const childrenOf = new Map<string, string[]>();
  for (const [child, parent] of parents) {
    const siblings = childrenOf.get(parent);
    if (siblings) siblings.push(child);
    else childrenOf.set(parent, [child]);
  }
  const createdAt = (key: string) => Date.parse(byKey.get(key)!.createdAt) || 0;
  for (const siblings of childrenOf.values()) {
    siblings.sort((left, right) => createdAt(left) - createdAt(right) || (left < right ? -1 : 1));
  }
  const rootOf = (key: string) => {
    let root = key;
    for (let parent = parents.get(root); parent !== undefined; parent = parents.get(root)) {
      root = parent;
    }
    return root;
  };
  for (const key of parents.keys()) roots.set(key, rootOf(key));
  const below = (key: string): string[] =>
    (childrenOf.get(key) ?? []).flatMap((child) => [child, ...below(child)]);

  const order: string[] = [];
  const shown: Array<{ readonly key: string; readonly depth: number; readonly level: number }> = [];
  const visit = (key: string, depth: number) => {
    order.push(key);
    shown.push({ key, depth, level: Math.min(depth, MAX_SUBCHAT_INDENT) });
    if (!collapsed.has(key)) {
      for (const child of childrenOf.get(key) ?? []) visit(child, depth + 1);
      return;
    }
    for (const descendant of below(key)) {
      order.push(descendant);
      if (descendant === openKey) {
        shown.push({
          key: descendant,
          depth: depth + 1,
          level: Math.min(depth + 1, MAX_SUBCHAT_INDENT),
        });
      } else hidden.add(descendant);
    }
  };
  const placed = new Set<string>();
  for (const { key } of threads) {
    const root = rootOf(key);
    if (placed.has(root) || (placeByRoot && root !== key)) continue;
    placed.add(root);
    visit(root, 0);
  }

  for (const [index, { key, depth, level }] of shown.entries()) {
    const childCount = childrenOf.get(key)?.length ?? 0;
    const link = links.get(key);
    const detachedFrom =
      depth === 0 && link !== undefined && !byKey.get(key)!.grouped
        ? (titleOf(link.parentKey) ?? link.title)
        : null;
    if (depth === 0 && childCount === 0 && detachedFrom === null) continue;
    let rails = "";
    for (let line = 1; line <= level; line += 1) {
      let goesOn = false;
      for (let next = index + 1; next < shown.length && shown[next]!.level >= line; next += 1) {
        if (shown[next]!.level === line) {
          goesOn = true;
          break;
        }
      }
      rails += goesOn ? "|" : " ";
    }
    // The open chat under a folded branch lists alone, so it offers no branch of its own.
    const parentKey = parents.get(key) ?? null;
    const isFolded = collapsed.has(key) && childCount > 0;
    const ownBranch = parentKey === null || !isFoldedAbove(parentKey);
    rows.set(key, {
      rootKey: roots.get(key) ?? key,
      parentKey,
      depth,
      rails,
      childCount: ownBranch ? childCount : 0,
      collapsed: ownBranch && isFolded,
      folded: ownBranch && isFolded ? below(key).filter((item) => hidden.has(item)) : [],
      detachedFrom,
      deepParentTitle:
        depth > MAX_SUBCHAT_INDENT && parentKey !== null ? byKey.get(parentKey)!.title : null,
    });
  }
  return { order, rows, hidden, roots };

  function isFoldedAbove(key: string): boolean {
    let ancestor: string | undefined = key;
    while (ancestor !== undefined) {
      if (collapsed.has(ancestor)) return true;
      ancestor = parents.get(ancestor);
    }
    return false;
  }
}
