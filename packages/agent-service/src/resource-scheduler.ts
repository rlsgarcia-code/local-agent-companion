import { setTimeout as delay } from "node:timers/promises";

export interface ResourcePolicy {
  readonly resource: string;
  readonly capacity: number;
}
type Waiter = { start(): void };
type Lane = { capacity: number; active: number; waiting: Set<Waiter> };

// Admit before creating an operation receipt. A queued operation has not run,
// so a disconnect/restart must never turn it into an uncertain effect.
export class ResourceScheduler {
  private readonly lanes = new Map<string, Lane>();

  async run<T>(scope: string, policy: ResourcePolicy | undefined, signal: AbortSignal,
    work: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (!policy) return work();
    const {resource, capacity} = policy;
    if (!Number.isSafeInteger(capacity) || capacity <= 0 || !resource) throw Error("Invalid resource policy");
    const key = JSON.stringify([scope, resource]);
    const lane: Lane = this.lanes.get(key) ?? {capacity, active: 0, waiting: new Set()};
    if (lane.capacity !== capacity) throw Error("Conflicting resource capacities");
    this.lanes.set(key, lane);
    if (lane.active < capacity) lane.active++;
    else await new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        start() {
          signal.removeEventListener("abort", cancel);
          resolve(); // Direct handoff. No other caller can take this slot.
        }
      };
      function cancel() {
        if (lane.waiting.delete(waiter)) reject(signal.reason);
      }
      lane.waiting.add(waiter);
      signal.addEventListener("abort", cancel, {once:true});
    });
    try {
      signal.throwIfAborted();
      return await work();
    } finally {
      const next = lane.waiting.values().next().value;
      if (next) {
        lane.waiting.delete(next);
        next.start();
      } else if (--lane.active === 0) this.lanes.delete(key);
    }
  }
}

// Only typed, retryable read failures. A fresh dispatch repeats host permission checks. Never retry exceptions,
// ambiguous receipts, user refusals or mutations.
export async function dispatchHost<T extends {ok:boolean; code?:string}>(
  readOnly: boolean, signal: AbortSignal, send: () => Promise<T>,
): Promise<T> {
  let retriedTransport = false;
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const result = await send();
    if (!readOnly || result.ok !== false || attempt >= 3) return result;
    // A transient read may have reached the provider. Permit only one fresh
    // attempt, with its own consent. Busy replies have not dispatched anything.
    if (result.code === "transient_read") {
      if (retriedTransport) return result;
      retriedTransport = true;
    } else if (result.code !== "busy_before_dispatch") return result;
    await delay(250 * 2 ** attempt, undefined, {signal});
  }
}
