import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  mediaRequest,
  type Acquisition,
  type AppMediaCode,
  type AppMediaRequest,
  type MediaAccess,
  type MediaCapabilities,
  type MediaMetadata,
  type MediaPage,
  type MediaSelection,
  type VideoRequest,
} from "../../contracts/src/application-media";

export class CompanionMediaError extends Error {
  constructor(readonly code: AppMediaCode) {
    super("Companion Media: " + code);
  }
}
type Transport = <T>(operation: AppMediaRequest, signal?: AbortSignal) => Promise<T>;
export class ApplicationMedia {
  constructor(private readonly send: Transport) {}
  capabilities() {
    return this.send<MediaCapabilities>({ op: "capabilities" });
  }
  authorize(permission: MediaAccess, itemId?: string) {
    return this.send<{ granted: true }>({ op: "authorize", permission, itemId });
  }
  media_search(input: MediaSelection, signal?: AbortSignal) {
    return this.send<MediaPage>({ ...input, op: "media_search" }, signal);
  }
  /** Persist a UUID before dispatch to recover from a lost acknowledgement. */
  media_acquire(input: Omit<VideoRequest, "requestId"> & { requestId?: string }) {
    return this.send<Acquisition>({ ...input, op: "media_acquire", requestId: input.requestId ?? randomUUID() });
  }
  status(requestId: string) {
    return this.send<Acquisition>({ op: "status", requestId });
  }
  cancel(requestId: string) {
    return this.send<Acquisition>({ op: "cancel", requestId });
  }
  /** Abort stops polling. Use cancel(requestId) to stop the transfer itself. */
  async wait(requestId: string, onProgress?: (receipt: Acquisition) => void, signal?: AbortSignal) {
    for (;;) {
      signal?.throwIfAborted();
      const job = await this.status(requestId);
      onProgress?.(job);
      if (job.status !== "pending" && job.status !== "transferring") return job;
      await delay(600, undefined, { signal });
    }
  }
  inspect(itemId: string) {
    return this.send<MediaMetadata>({ op: "inspect", itemId });
  }
  async read(metadata: MediaMetadata, offset: number, length: number, signal?: AbortSignal) {
    const { itemId, version } = metadata;
    const result = await this.send<{ offset: number; data: string; version: string }>(
      { op: "read", itemId, version, offset, length },
      signal,
    );
    const bytes = Buffer.from(result.data, "base64");
    if (
      result.offset !== offset ||
      result.version !== version ||
      !bytes.length ||
      bytes.length > length ||
      bytes.length !== Math.min(length, metadata.size - offset)
    )
      throw new CompanionMediaError("interrupted");
    return bytes;
  }
  async *stream(item: MediaMetadata, start = 0, end = item.size, signal?: AbortSignal) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start || end > item.size)
      throw new CompanionMediaError("invalid_request");
    while (start < end) {
      const bytes = await this.read(item, start, Math.min(end - start, 256 * 1024), signal);
      yield bytes;
      start += bytes.length;
    }
  }
}
export { mediaRequest };
export type {
  Acquisition,
  AppMediaCode,
  MediaAccess,
  MediaCapabilities,
  MediaMetadata,
  MediaPage,
  MediaSelection,
  VideoRequest,
  MediaCandidate,
  MediaRequirement,
} from "../../contracts/src/application-media";
