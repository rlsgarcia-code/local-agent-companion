import { z } from "zod";
import { identifier } from "./schema";

export const applicationMediaCapability = "app-media-v1";
export const mediaTicket = z.string().regex(/^[a-f0-9]{64}$/);
export const mediaBinding = z.object({ ticket: mediaTicket, audience: mediaTicket }).strict();
export const mediaPrincipal = z
  .object({ id: identifier, profile: identifier, project: z.string().max(128) })
  .strict();
export type ApplicationMediaPrincipal = z.infer<typeof mediaPrincipal>;

const itemId = z.string().regex(/^[0-9a-f]{64}$/);
const sourceId = z.string().regex(/^yt-[a-zA-Z0-9_-]{11}$/);
const key = z.string().uuid();
export const mediaAccess = z.enum(["library", "youtube", "acquire", "read"]);
export type MediaAccess = z.infer<typeof mediaAccess>;
export const mediaSelection = z
  .object({
    source: z.enum(["library", "youtube"]),
    query: z.string().trim().max(240),
    cursor: z.string().min(1).max(256).optional(),
  })
  .strict();
export type MediaSelection = z.infer<typeof mediaSelection>;
export const videoRequest = z.object({ sourceId, format: z.literal("video"), requestId: key }).strict();
export type VideoRequest = z.infer<typeof videoRequest>;
export const mediaRequest = z.discriminatedUnion("op", [
  z.object({ op: z.literal("capabilities") }).strict(),
  z.object({ op: z.literal("authorize"), permission: mediaAccess, itemId: itemId.optional() }).strict(),
  mediaSelection.extend({ op: z.literal("media_search") }),
  videoRequest.extend({ op: z.literal("media_acquire") }),
  z.object({ op: z.literal("status"), requestId: key }).strict(),
  z.object({ op: z.literal("cancel"), requestId: key }).strict(),
  z.object({ op: z.literal("inspect"), itemId }).strict(),
  z
    .object({
      op: z.literal("read"),
      itemId,
      version: itemId,
      offset: z.number().int().min(0).safe(),
      length: z
        .number()
        .int()
        .min(1)
        .max(256 * 1024),
    })
    .strict(),
]);
export type AppMediaRequest = z.infer<typeof mediaRequest>;
export const mediaEnvelope = z.object({ ticket: mediaTicket, request: mediaRequest }).strict();

// Only public metadata crosses the installation boundary. itemId is not a grant.
export type MediaCandidate = {
  id: string;
  title: string;
  artist?: string;
  url?: string;
  advertisedDuration?: string;
  measuredDurationMs?: number;
  local: boolean;
  itemId?: string;
};
export type MediaPage = { items: MediaCandidate[]; next?: string };
export type MediaRequirement =
  | "ready"
  | "permission_required"
  | "domain_blocked"
  | "web_disabled"
  | "missing_dependency"
  | "unavailable";
export type MediaCapabilities = {
  capability: typeof applicationMediaCapability;
  library: MediaRequirement;
  youtube: MediaRequirement;
  acquire: MediaRequirement;
  read: "per_item";
  acquisitionConfirmation: "per_video";
  allowed: boolean;
};
export type Acquisition = {
  requestId: string;
  sourceId: string;
  format: "video";
  status: "pending" | "transferring" | "completed" | "declined" | "cancelled" | "interrupted" | "failed";
  progress?: string;
  itemId?: string;
  duplicate?: boolean;
  code?: string;
};
export type MediaMetadata = {
  itemId: string;
  version: string;
  size: number;
  mime: string;
  measuredDurationMs?: number;
};
export type AppMediaCode =
  | "desktop_unavailable"
  | "incompatible"
  | "unauthorized"
  | "permission_required"
  | "declined"
  | "revoked"
  | "domain_blocked"
  | "web_disabled"
  | "missing_dependency"
  | "not_found"
  | "busy"
  | "cancelled"
  | "invalid_request"
  | "unavailable"
  | "interrupted"
  | "restricted";
