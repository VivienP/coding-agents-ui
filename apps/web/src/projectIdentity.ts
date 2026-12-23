import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { ProjectIconColor } from "@t3tools/contracts";
import { groupIconColor, PROJECT_ICON_COLORS } from "./projectIconColors";
import { projectMonogram } from "@t3tools/shared/projectMonogram";

export interface ProjectIdentity {
  readonly monogram: string;
  readonly color: ProjectIconColor;
}

function normalizeProjectName(projectName: string): string {
  return projectName.normalize("NFKC").trim();
}

/**
 * The colors a project gets without choosing one. The first tier's colors are easy to tell apart
 * in both themes; the second fills the gaps between them once those run out. Gray reads as
 * inactive, and sky and blue as the interface accent, so neither is given automatically.
 */
export const AUTOMATIC_PROJECT_COLOR_TIERS: ReadonlyArray<ReadonlyArray<ProjectIconColor>> = [
  ["red", "yellow", "green", "cyan", "indigo", "fuchsia"],
  ["orange", "lime", "teal", "violet", "pink"],
];

function hashIndex(seed: string, length: number): number {
  let hash = 0;
  for (const glyph of seed) {
    hash = (Math.imul(hash, 31) + (glyph.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % length;
}

function seededOrder<T>(items: ReadonlyArray<T>, seed: string): ReadonlyArray<T> {
  const start = hashIndex(seed, items.length);
  return [...items.slice(start), ...items.slice(0, start)];
}

function automaticColorOrder(seed: string): ReadonlyArray<ProjectIconColor> {
  return AUTOMATIC_PROJECT_COLOR_TIERS.flatMap((tier) => seededOrder(tier, seed));
}

const HUES: ReadonlyArray<ProjectIconColor> = PROJECT_ICON_COLORS.flatMap(({ value }) =>
  value === "gray" ? [] : [value],
);

/** The palette lists hues in wheel order, so a color's neighbours are the ones it resembles. */
function lookAlikes(color: ProjectIconColor): ReadonlyArray<ProjectIconColor> {
  const index = HUES.indexOf(color);
  if (index === -1) return [color];
  return [-1, 0, 1].map((step) => HUES[(index + step + HUES.length) % HUES.length]!);
}

type ColoredProject = Pick<EnvironmentProject, "id" | "createdAt" | "projectIcon">;

/**
 * One color per project group, in the order given. A chosen color is the group's color. The other
 * groups pick from oldest to newest, each starting at its own place in the palette and skipping
 * colors already given and look-alikes of chosen ones. So a new project never recolors an older
 * one, and names and list order play no part.
 */
export function assignProjectColors(
  groups: ReadonlyArray<ReadonlyArray<ColoredProject>>,
): ReadonlyArray<ProjectIconColor> {
  const chosen = groups.map((members) =>
    members.map((member) => groupIconColor(member.projectIcon ?? undefined)).find(Boolean),
  );
  const avoided = new Set(chosen.flatMap((color) => (color ? lookAlikes(color) : [])));
  const uses = new Map<ProjectIconColor, number>();
  const assigned = [...chosen];
  const automatic = groups
    .flatMap((members, index) => {
      const [oldest] = members.toSorted(compareAge);
      return chosen[index] || !oldest ? [] : [{ index, oldest }];
    })
    .toSorted((left, right) => compareAge(left.oldest, right.oldest));
  for (const { index, oldest } of automatic) {
    const order = automaticColorOrder(oldest.id);
    const allowed = order.filter((color) => !avoided.has(color));
    const candidates = allowed.length > 0 ? allowed : order;
    const fewestUses = Math.min(...candidates.map((color) => uses.get(color) ?? 0));
    const color = candidates.find((candidate) => (uses.get(candidate) ?? 0) === fewestUses)!;
    uses.set(color, fewestUses + 1);
    assigned[index] = color;
  }
  return assigned.map((color) => color ?? "red");
}

function compareAge(left: ColoredProject, right: ColoredProject): number {
  return Date.parse(left.createdAt) - Date.parse(right.createdAt) || (left.id < right.id ? -1 : 1);
}

/** For a name with no project behind it. A project's own color is `useAutomaticProjectColor`. */
export function deriveProjectIdentity(projectName: string): ProjectIdentity {
  return {
    monogram: projectMonogram(projectName),
    color: automaticColorOrder(
      normalizeProjectName(projectName).toLocaleLowerCase("en-US") || "project",
    )[0]!,
  };
}
