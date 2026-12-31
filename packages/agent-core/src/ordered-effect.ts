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

// Bind a prerequisite read to a single inactive revision. This cannot
// advance the sequence or turn availability into a completion receipt.
export async function inspectStoppedOrder(
  current: OrderedSnapshot, initial: OrderedSnapshot,
  read: (ids?: string[]) => Promise<unknown>, valid: (id: string) => boolean, signal: AbortSignal,
) {
  const progress = orderedProgress(current, initial);
  if (!progress?.sameSequence || progress.active || initial.completedCount !== 0 ||
      !initial.playing || initial.index !== 0 || !progress.total || progress.completed === progress.total) return;
  const ids = [...new Set(current.ids.slice(current.index))].slice(0,100);
  signal.throwIfAborted();
  const rows = await read(ids);
  signal.throwIfAborted();
  const prerequisites = orderedPrerequisites(current,ids,rows);
  if (!prerequisites) return;
  const after = orderedSnapshot(await read(),valid);
  signal.throwIfAborted();
  if (!after || after.revision !== current.revision || after.playing || after.index !== current.index ||
      after.completedCount !== current.completedCount || after.ids.length !== current.ids.length ||
      !after.ids.every((id,i)=>id === current.ids[i])) return;
  return prerequisites;
}

export type OrderedTransition =
  | { kind: "append"; additions: readonly string[] }
  | { kind: "replace"; targets: readonly string[]; active: boolean }
  | { kind: "continue" | "advance"; active: boolean };

function sameOrder(previous: OrderedSnapshot, after: OrderedSnapshot, transition: OrderedTransition) {
  let targets: readonly string[] = previous.ids;
  if (transition.kind === "replace") {
    if (!transition.targets.length) return false;
    targets = transition.targets;
  } else if (transition.kind === "append") {
    if (!transition.additions.length) return false;
    targets = previous.ids.concat(transition.additions);
  }
  return targets.length === after.ids.length && targets.every((id,i) => after.ids[i] === id);
}

export function confirmsOrderedTransition(
  previous: OrderedSnapshot | undefined, expected: number | undefined,
  after: OrderedSnapshot | undefined, transition: OrderedTransition,
): boolean {
  if (!previous || previous.revision !== expected || !after) return false;
  const index = transition.kind === "replace" ? 0 : previous.index + Number(transition.kind === "advance");
  const playing = transition.kind === "append" ? previous.playing : transition.active;
  return after.playing === playing && after.index === index &&
    confirmsOrderedChange(expected, undefined, after.revision, after.ids) &&
    sameOrder(previous, after, transition);
}

// A failed acknowledgement can follow an externally visible effect. A fresh
// read describes the destination, but can never be credited as our write.
// The observer receives no effect function and cannot redispatch a change.
export async function inspectUnconfirmedChange(
  before: OrderedSnapshot | undefined,
  read: () => Promise<unknown>,
  valid: (id: string) => boolean,
  signal: AbortSignal,
  intended?: OrderedTransition,
) {
  signal.throwIfAborted();
  if (!before) return;
  const snapshot = orderedSnapshot(await read(), valid);
  signal.throwIfAborted();
  if (!snapshot || snapshot.revision < before.revision) return;
  const progress = orderedProgress(snapshot, before)!;
  return {
    // Compare the complete intended order, including repeated occurrences.
    // A read can match the order even after a subsequent command. It never
    // establishes who initiated the change, nor that the work completed.
    ...(intended && { sameOrder: sameOrder(before, snapshot, intended) }),
    sameVersion: progress.revision === before.revision,
    active: progress.active,
    total: progress.total,
    position: progress.position,
  };
}

// Invocation-local optimistic concurrency. A revision alone cannot distinguish
// two independent reads of the same state, especially before a write settles.
// Consume the observation before dispatch and never restore it on failure.
export class EffectObservation<T extends { revision: number }> {
  private generation = 0;
  private writing = false;
  private committedRevision = -1;
  private observed?: T;

  current() { return this.observed; }

  startRead() {
    if (this.writing) return;
    const ticket = ++this.generation;
    return (state: T | undefined) => {
      if (ticket !== this.generation || this.writing) return false;
      this.generation++;
      this.observed = state && state.revision >= this.committedRevision ? state : undefined;
      return this.observed !== undefined;
    };
  }

  dispatch(prior: T | undefined, expected: number | undefined) {
    if (!prior || this.writing || this.observed !== prior || prior.revision !== expected) return;
    this.observed = undefined;
    this.writing = true;
    this.generation++;
    let pending = true;
    return (confirmed?: T) => {
      if (!pending) return;
      pending = false;
      if (confirmed) this.committedRevision = Math.max(this.committedRevision, confirmed.revision);
      this.writing = false;
    };
  }
}
