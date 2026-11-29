import type { ProjectTab } from "./components/project-workspace";

/** A link to one tab of a project; Overview has no `tab` parameter. */
export function projectHref(projectId: string, tab: ProjectTab = "overview") {
  return tab === "overview"
    ? `/projects/${projectId}`
    : `/projects/${projectId}?tab=${tab}`;
}
