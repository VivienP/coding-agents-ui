import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { ProjectIconColor } from "@t3tools/contracts";

import { deriveProjectIdentity } from "../projectIdentity";
import { useProjectColor } from "../state/projects";
import { useClientSettings } from "./useSettings";

/** The color of a project's automatic tile, the same for all of its conversations and checkouts. */
export function useAutomaticProjectColor(
  project: Pick<EnvironmentProject, "environmentId" | "workspaceRoot" | "title">,
): ProjectIconColor {
  const settings = useClientSettings(selectProjectGroupingSettings);
  const color = useProjectColor(project, settings);
  return color ?? deriveProjectIdentity(project.title).color;
}
