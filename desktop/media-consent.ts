import type { ApprovalRequest } from "./contracts";
import { requireAudioConsent } from "./audio-acquisition";

type Kind = "search" | "audio" | "video";
type Selection = { response: number; checkboxChecked: boolean };
export type MediaPermissions = Record<Kind, number | "all">;

export function mediaButtons(kind: Kind, batch: boolean) {
  const once = kind === "audio" ? "Baixar áudio" : kind === "video" ? "Baixar vídeo" : "Pesquisar uma vez";
  return batch ? [once, "Cancelar", "Até 5 nesta execução", "Todas nesta execução"] : [once, "Cancelar"];
}

// One instance per observed run. Never serialized, sent to the model or used by manual operations.
export class RunMediaConsent {
  private grants: MediaPermissions = { search: 0, audio: 0, video: 0 };
  private epoch = 0;
  private readonly lifetime = new AbortController();
  readonly signal = this.lifetime.signal;

  constructor(private readonly current: () => boolean, private readonly changed: () => void,
    readonly external?: { application:string; progress:(message:string)=>void }) {}

  get active() { return !this.signal.aborted && this.current(); }
  snapshot(): MediaPermissions { return { ...this.grants }; }

  // Signal only a known local, pre-commit item failure while an explicit batch remains.
  // Access restrictions, cancellation and ambiguous failures are never eligible.
  canSkipTarget(code: string, format: "audio" | "video" = "audio") {
    return this.active && this.grants[format] !== 0 &&
      (code === "unavailable" || code === "limit" || code === "conversion");
  }

  revoke() {
    this.epoch++;
    this.grants = { search: 0, audio: 0, video: 0 };
    this.changed();
  }

  close() {
    this.lifetime.abort();
    this.revoke();
  }

  // Review is an earlier, separate gate. The host consumes quota only when
  // it is about to transfer a new copy, never on replay or a cache hit.
  coversReview(request: ApprovalRequest) {
    const format = request.mediaFormat === undefined ? "audio" : request.mediaFormat;
    return this.active && (format === "audio" || format === "video") && this.grants[format] !== 0 &&
      request.scope === "media-library" &&
      request.kind === "file" && request.risk === "standard" && request.mediaOperation === "media_acquire";
  }

  async authorize(kind: Kind, ask: () => Promise<Selection>, permitted: () => boolean) {
    const epoch = this.epoch;
    const check = () => {
      if (!this.active || epoch !== this.epoch || !permitted()) throw Error("Permissão de mídia encerrada.");
    };
    check();
    const remaining = this.grants[kind];
    if (remaining !== 0) {
      if (remaining !== "all") {
        this.grants[kind] = remaining - 1;
        this.changed();
      }
      return;
    }
    const answer = await ask();
    check();
    const batch = answer.response === 2 || answer.response === 3;
    if (kind !== "search") requireAudioConsent({ ...answer, response: batch ? 0 : answer.response }, kind);
    else if (!batch && answer.response !== 0) throw Error("Pesquisa no YouTube cancelada.");
    if (batch) {
      this.grants[kind] = answer.response === 2 ? 4 : "all";
      this.changed();
    }
  }
}
