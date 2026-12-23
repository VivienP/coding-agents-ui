import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { ProjectId, type ProjectIconColor } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { assignProjectColors, AUTOMATIC_PROJECT_COLOR_TIERS } from "./projectIdentity";

type TestProject = Pick<EnvironmentProject, "id" | "createdAt" | "projectIcon">;

const DISTINCT_COLORS = AUTOMATIC_PROJECT_COLOR_TIERS[0]!;

function project(id: string, day: number, color?: ProjectIconColor): TestProject {
  return {
    id: ProjectId.make(id),
    createdAt: new Date(Date.UTC(2026, 0, day)).toISOString(),
    projectIcon: color ? { kind: "lucide", name: "server", color } : null,
  };
}

function colorsById(projects: ReadonlyArray<TestProject>) {
  const colors = assignProjectColors(projects.map((entry) => [entry]));
  return Object.fromEntries(projects.map((entry, index) => [entry.id, colors[index]!]));
}

const PROJECTS = ["atlas", "comet", "harbor", "comet-website"].map((id, index) =>
  project(id, index + 1),
);

describe("assignProjectColors", () => {
  it("gives projects different, easily told apart colors", () => {
    const colors = Object.values(colorsById(PROJECTS));
    expect(new Set(colors).size).toBe(PROJECTS.length);
    expect(DISTINCT_COLORS).toEqual(expect.arrayContaining(colors));
  });

  it("separates any small set of projects, whatever their ids", () => {
    for (let run = 0; run < 200; run += 1) {
      const projects = DISTINCT_COLORS.map((_, index) => project(`${run}-${index * 7}`, index + 1));
      expect(new Set(Object.values(colorsById(projects))).size).toBe(DISTINCT_COLORS.length);
    }
  });

  it("does not depend on the order projects are listed in", () => {
    expect(colorsById(PROJECTS.toReversed())).toEqual(colorsById(PROJECTS));
  });

  it("keeps every existing color as projects are added", () => {
    const projects = [...PROJECTS];
    for (let index = 0; index < 30; index += 1) {
      const before = colorsById(projects);
      projects.unshift(project(`added-${index}`, 10 + index));
      expect(colorsById(projects)).toMatchObject(before);
    }
  });

  it("uses every automatic color once before repeating one", () => {
    const all = AUTOMATIC_PROJECT_COLOR_TIERS.flat();
    const colors = Object.values(
      colorsById(all.map((_, index) => project(`p${index}`, index + 1))),
    );
    expect(new Set(colors)).toEqual(new Set(all));
  });

  it("gives a group one color, which a newer checkout does not change", () => {
    const [first, ...others] = PROJECTS;
    const alone = assignProjectColors(PROJECTS.map((entry) => [entry]));
    const withSecondCheckout = assignProjectColors([
      [project("a-second-checkout", 20), first!],
      ...others.map((entry) => [entry]),
    ]);
    expect(withSecondCheckout).toEqual(alone);
  });

  it("keeps a chosen color and gives nobody else that color or a look-alike", () => {
    const colors = colorsById([...PROJECTS, project("chosen", 20, "pink")]);
    expect(colors.chosen).toBe("pink");
    const { chosen: _, ...automatic } = colors;
    expect(new Set(Object.values(automatic)).size).toBe(PROJECTS.length);
    for (const color of ["fuchsia", "pink", "rose"]) {
      expect(Object.values(automatic)).not.toContain(color);
    }
  });

  it("does not let a chosen gray icon take an automatic color", () => {
    expect(colorsById([project("no-project", 0, "gray"), ...PROJECTS])).toMatchObject(
      colorsById(PROJECTS),
    );
  });
});
