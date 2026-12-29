// Bind a change to the version authorized for the operation. A resumed
// operation can omit targets, while a replacement must preserve every occurrence.
export function confirmsOrderedChange(
  expectedVersion: number | undefined,
  targets: readonly string[] | undefined,
  actualVersion: unknown,
  actual: unknown,
): boolean {
  if (expectedVersion === undefined || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
      !Number.isSafeInteger(actualVersion) || actualVersion !== expectedVersion + 1 ||
      !Array.isArray(actual) || !actual.length) return false;
  if (!targets?.length) return true;
  return actual.length === targets.length && targets.every((id, index) => actual[index] === id);
}

// A relative change must be tied to an observed position, including duplicate
// IDs. A version by itself cannot establish which occurrence was affected.
export type OrderedSnapshot = {
  revision: number;
  ids: string[];
  index: number;
  playing: boolean;
  completedCount?: number;
};

export function orderedSnapshot(value: unknown, valid: (id: string) => boolean): OrderedSnapshot | undefined {
  if (!value || typeof value !== "object") return;
  const { revision, ids, index, playing, completedCount } = value as Partial<OrderedSnapshot>;
  if (revision === undefined || !Number.isSafeInteger(revision) || revision < 0 ||
      !Array.isArray(ids) || typeof playing !== "boolean" ||
      index === undefined || !Number.isSafeInteger(index) || index < 0 ||
      (ids.length ? index >= ids.length : playing || index !== 0)) return;
  for (const id of ids) if (typeof id !== "string" || !valid(id)) return;
  if (completedCount !== undefined && (!Number.isSafeInteger(completedCount) || completedCount < 0 ||
      !ids.length || completedCount > index + 1 || (completedCount > index && (playing || index !== ids.length - 1)))) return;
  return { revision, ids: ids.slice(), index, playing, ...(completedCount !== undefined && {completedCount}) };
}

// The adapter observes a cursor, not a completion counter. In particular,
// equal IDs can occupy several positions. Never infer a cause from inactivity.
export function orderedProgress(snapshot: OrderedSnapshot | undefined, changed?: OrderedSnapshot) {
  if (!snapshot) return;
  const position = snapshot.ids.length ? snapshot.index + 1 : 0;
  const total = snapshot.ids.length;
  return {
    revision:snapshot.revision, position, total, active:snapshot.playing, remaining:total - position,
    ...(changed?.completedCount === 0 && changed.playing && changed.index === 0 &&
      snapshot.completedCount !== undefined && snapshot.revision >= changed.revision &&
      snapshot.revision - changed.revision === snapshot.completedCount &&
      snapshot.ids.length === changed.ids.length && snapshot.ids.every((id,i)=>id===changed.ids[i]) &&
      {completed:snapshot.completedCount}),
    ...(changed && {sameSequence: total === changed.ids.length &&
      snapshot.ids.every((id,i) => changed.ids[i] === id)}),
  };
}

// Join a single targeted inspection to the observed order, not to the
// returned row order. Never carry over a previous page or fill gaps by guess.
export function orderedPrerequisites(snapshot: OrderedSnapshot, requested: readonly string[], rows: unknown) {
  if (!Array.isArray(rows) || !requested.length || rows.length > requested.length) return;
  const wanted = new Set(requested);
  const statuses = new Map<string, boolean | undefined>();
  for (const row of rows) {
    const value = row as {id?:unknown;available?:unknown} | null;
    if (!value || typeof value.id !== "string" || !wanted.has(value.id)) return;
    const flag = typeof value.available === "boolean" ? value.available : undefined;
    // A disagreement within a response cannot support either conclusion.
    if (statuses.has(value.id) && statuses.get(value.id) !== flag) return;
    statuses.set(value.id,flag);
  }
  const unavailable: number[] = [];
  let available = 0;
  for (let i = snapshot.index; i < snapshot.ids.length; i++) {
    const flag = statuses.get(snapshot.ids[i]!);
    if (flag === false) unavailable.push(i + 1);
    else if (flag === true) available++;
  }
  if (!available && !unavailable.length) return;
  return {available, unavailable:unavailable.slice(0,20), unavailableCount:unavailable.length,
    unknown:snapshot.ids.length - snapshot.index - available - unavailable.length};
}

type OrderedTransition =
  | { kind: "append"; additions: readonly string[] }
  | { kind: "replace"; targets: readonly string[]; active: boolean }
  | { kind: "continue" | "advance"; active: boolean };

export function confirmsOrderedTransition(
  previous: OrderedSnapshot | undefined, expected: number | undefined,
  after: OrderedSnapshot | undefined, transition: OrderedTransition,
): boolean {
  if (!previous || previous.revision !== expected || !after) return false;
  let targets: readonly string[] = previous.ids;
  let index = previous.index;
  if (transition.kind === "replace") {
    if (!transition.targets.length) return false;
    targets = transition.targets;
    index = 0;
  } else if (transition.kind === "append") {
    if (!transition.additions.length) return false;
    targets = previous.ids.concat(transition.additions);
  } else if (transition.kind === "advance") index++;
  const playing = transition.kind === "append" ? previous.playing : transition.active;
  return after.playing === playing && after.index === index &&
    confirmsOrderedChange(expected, targets, after.revision, after.ids);
}
