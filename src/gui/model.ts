export type Change = "added" | "changed" | "removed" | "none";

export interface Part {
  readonly id: string;
  readonly name: string;
  readonly doc: string;
  readonly file: string;
  readonly change: Change;
  readonly linesAdded: number;
  readonly linesRemoved: number;
}

export interface Group {
  readonly name: string;
  readonly doc: string;
  readonly outside: boolean;
  readonly parts: ReadonlyArray<Part>;
}

export interface Link {
  readonly from: string;
  readonly to: string;
  readonly names: ReadonlyArray<string>;
}

export interface Architecture {
  readonly title: string;
  readonly comparedWith: string | null;
  readonly groups: ReadonlyArray<Group>;
  readonly links: ReadonlyArray<Link>;
}
export interface ChangedPart {
  readonly part: Part;
  readonly groupName: string;
  /** Parts that use something this one provides, so a change here can break them. */
  readonly usedBy: ReadonlyArray<Part>;
}

export interface ReviewGroup {
  readonly name: string;
  /** What the group says it owns; empty when it says nothing. */
  readonly doc: string;
  /** Names of the project's other groups this one uses. */
  readonly uses: ReadonlyArray<string>;
  readonly parts: ReadonlyArray<Part>;
}

export interface ArchitectureReview {
  readonly title: string;
  readonly comparedWith: string | null;
  readonly changed: ReadonlyArray<ChangedPart>;
  readonly linesAdded: number;
  readonly linesRemoved: number;
  /** The project's own groups, ordered so that a group only uses groups listed before it. */
  readonly groups: ReadonlyArray<ReviewGroup>;
  readonly outsideNames: ReadonlyArray<string>;
  /** Every part, the project's own and the packages from outside it. */
  readonly partsById: ReadonlyMap<string, Part>;
  readonly links: ReadonlyArray<Link>;
}

function providersFirst<
  Group extends { readonly name: string; readonly uses: ReadonlyArray<string> },
>(groups: ReadonlyArray<Group>): ReadonlyArray<Group> {
  const ordered: Array<Group> = [];
  const remaining = new Set(groups);
  while (remaining.size > 0) {
    const waiting = new Set([...remaining].map((group) => group.name));
    const ready = [...remaining].filter((group) => group.uses.every((name) => !waiting.has(name)));
    // Groups that use each other cannot be ordered; keep what is left in the order neojac gave it.
    for (const group of ready.length > 0 ? ready : remaining) {
      ordered.push(group);
      remaining.delete(group);
    }
  }
  return ordered;
}

export function buildArchitectureReview(architecture: Architecture): ArchitectureReview {
  const partsById = new Map<string, Part>();
  const ownGroupByPartId = new Map<string, string>();
  for (const group of architecture.groups) {
    for (const part of group.parts) {
      partsById.set(part.id, part);
      if (!group.outside) ownGroupByPartId.set(part.id, group.name);
    }
  }

  const ownGroups = architecture.groups.filter((group) => !group.outside);
  const groups = ownGroups.map((group) => {
    const ids = new Set(group.parts.map((part) => part.id));
    const uses = new Set<string>();
    for (const link of architecture.links) {
      const provider = ownGroupByPartId.get(link.from);
      if (ids.has(link.to) && provider !== undefined && provider !== group.name) uses.add(provider);
    }
    return { name: group.name, doc: group.doc, uses: [...uses], parts: group.parts };
  });

  const changed = ownGroups.flatMap((group) =>
    group.parts
      .filter((part) => part.change !== "none")
      .map((part) => ({
        part,
        groupName: group.name,
        usedBy: architecture.links
          .filter((link) => link.from === part.id)
          .flatMap((link) => partsById.get(link.to) ?? []),
      })),
  );

  return {
    title: architecture.title,
    comparedWith: architecture.comparedWith,
    changed,
    linesAdded: changed.reduce((total, entry) => total + entry.part.linesAdded, 0),
    linesRemoved: changed.reduce((total, entry) => total + entry.part.linesRemoved, 0),
    partsById,
    links: architecture.links,
    groups: providersFirst(groups),
    outsideNames: architecture.groups
      .filter((group) => group.outside)
      .flatMap((group) => group.parts.map((part) => part.name)),
  };
}

