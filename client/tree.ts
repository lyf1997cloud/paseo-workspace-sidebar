import type { AgentRef, PluginHostSummary, ProjectRef, WorkspaceRef } from "@getpaseo/plugin/client";

export type RowRef = ProjectRef | WorkspaceRef | AgentRef;
type Groups<Ref> = ReadonlyMap<string, readonly Ref[]>;

export interface TreeRow {
  ref: RowRef;
  expandable: boolean;
  expanded: boolean;
}

export interface HostHeader {
  key: string;
  hostId: string;
  label: string;
  online: boolean;
  expanded: boolean;
}

export interface TreeData {
  projects: readonly ProjectRef[];
  workspaces: Groups<WorkspaceRef>;
  agents: Groups<AgentRef>;
}

// Never hide an unrelated chat, an empty workspace, or a project that merely
// has the same display name. A shortcut is only present while its tile is mounted.
export function withoutShortcutProjects(tree: TreeData, shortcuts: ReadonlySet<string>): TreeData {
  if (!shortcuts.size) return tree;
  const projects = tree.projects.filter(project => {
    const children = tree.workspaces.get(project.key);
    return !children?.length || children.some(workspace => {
      const sessions = tree.agents.get(workspace.key);
      return !sessions?.length || sessions.some(session => !shortcuts.has(session.key));
    });
  });
  return projects.length === tree.projects.length ? tree : { ...tree, projects };
}

// Standalone workspaces have no project. Scope their order and status to the
// host without creating a fake ProjectRef that could open a project menu.
export function workspaceGroupKey({ hostId, project }: { hostId: string; project: { key: string } | null }) {
  return project?.key ?? "standalone:" + hostId;
}

export function* standaloneGroups(workspaces: Groups<WorkspaceRef>) {
  for (const [key, items] of workspaces) {
    const first = items[0];
    if (first && key === workspaceGroupKey({ hostId: first.hostId, project: null })) {
      yield { key, hostId: first.hostId, items };
    }
  }
}

// Paseo Bots owns this background project. Its assistants have their own sidebar entry.
export function isSidebarProject({ rootPath }: { rootPath: string }) {
  const path = rootPath.replaceAll("\\", "/").replace(/\/+$/, "");
  return !path.endsWith("/plugin-data/personal-assistants/bots");
}

export function groupRefs<Ref>(
  groups: readonly { key: string; items: readonly Ref[] }[],
): Groups<Ref> {
  return new Map(groups.map(({ key, items }) => [key, items]));
}

export function sortProjects(
  projects: readonly ProjectRef[],
  order: "dictionary" | "recent",
  recent: ReadonlyMap<string, string>,
) {
  if (order === "dictionary") return projects;
  const original = new Map(projects.map((project, index) => [project.key, index]));
  return [...projects].sort((left, right) =>
    (recent.get(right.key) ?? "").localeCompare(recent.get(left.key) ?? "")
    || (original.get(left.key)! - original.get(right.key)!));
}

export function visibleRows(
  projects: readonly ProjectRef[],
  workspaces: Groups<WorkspaceRef>,
  agents: Groups<AgentRef>,
  closedProjects: ReadonlySet<string>,
  openWorkspaces: ReadonlySet<string>,
  collapsedResults?: ReadonlySet<string>,
): TreeRow[] {
  const rows: TreeRow[] = [];
  function addWorkspaces(children: readonly WorkspaceRef[]) {
    for (const workspace of children) {
      const sessions = agents.get(workspace.key) ?? [];
      const workspaceExpanded = sessions.length > 0 && (collapsedResults
        ? !collapsedResults.has(workspace.key)
        : openWorkspaces.has(workspace.key));
      rows.push({ ref: workspace, expandable: sessions.length > 0, expanded: workspaceExpanded });
      if (!workspaceExpanded) continue;

      for (const session of sessions) {
        rows.push({ ref: session, expandable: false, expanded: false });
      }
    }
  }
  for (const group of standaloneGroups(workspaces)) addWorkspaces(group.items);
  for (const project of projects) {
    const children = workspaces.get(project.key) ?? [];
    const expanded = children.length > 0 && !(collapsedResults ?? closedProjects).has(project.key);
    rows.push({ ref: project, expandable: children.length > 0, expanded });
    if (expanded) addWorkspaces(children);
  }
  return rows;
}

export function hostKey(hostId: string) {
  return "host:" + hostId;
}

export function withHostHeaders(
  rows: readonly TreeRow[],
  hosts: readonly PluginHostSummary[],
  collapsed: ReadonlySet<string>,
): readonly (TreeRow | HostHeader)[] {
  const byHost = new Map<string, TreeRow[]>();
  for (const row of rows) {
    const hostRows = byHost.get(row.ref.hostId);
    if (hostRows) hostRows.push(row);
    else byHost.set(row.ref.hostId, [row]);
  }
  if (hosts.length < 2 && byHost.size < 2) return rows;

  const known = new Map(hosts.map((host) => [host.serverId, host]));
  const order = new Set([...known.keys(), ...byHost.keys()]);
  const sections: (TreeRow | HostHeader)[] = [];
  for (const hostId of order) {
    const children = byHost.get(hostId);
    if (!children) continue;
    const host = known.get(hostId);
    const key = hostKey(hostId);
    const expanded = !collapsed.has(key);
    sections.push({
      key,
      hostId,
      label: host?.label.trim() || hostId,
      online: host?.status === "online",
      expanded,
    });
    if (!expanded) continue;
    for (const row of children) sections.push(row);
  }
  return sections;
}

export function workspaceLabel(workspace: {
  branch: string | null;
  title: string | null;
  directory: string;
  name: string;
}) {
  const directoryName = workspace.directory.split(/[\\/]/).filter(Boolean).at(-1);
  const base = workspace.branch?.trim() || directoryName || workspace.name;
  const title = workspace.title?.trim();
  return { base, label: title || base };
}
