// Progress can be repeated, reordered, or lost. It buys a bounded wait for
// the final receipt, never permission to commit or to send the effect again.
export class AcknowledgementWindow {
  private readonly deadline = performance.now() + 36_000;
  private stage = 0;
  private expires = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly active: boolean, private readonly resolve: (ok: boolean) => void) {
    this.arm(12_000);
  }

  private arm(ms: number) {
    clearTimeout(this.timer);
    const now = performance.now();
    this.expires = Math.min(now + ms, this.deadline);
    this.timer = setTimeout(() => this.finish(false), this.expires - now);
  }

  progress(phase: unknown) {
    const stage = phase === undefined ? 1 : phase === "started" ? 2 : 0;
    if (!this.active || !this.timer || stage <= this.stage) return;
    if (performance.now() >= this.expires) {
      this.finish(false);
      return;
    }
    this.stage = stage;
    this.arm(stage === 2 ? 30_000 : 24_000);
  }

  finish(ok: boolean) {
    if (!this.timer) return false;
    clearTimeout(this.timer);
    this.timer = undefined;
    // An IPC callback may run before a timer that is already due.
    const accepted = ok && performance.now() < this.expires;
    this.resolve(accepted);
    return accepted;
  }
}
