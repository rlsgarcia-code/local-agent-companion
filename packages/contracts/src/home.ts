import { z } from "zod";

export const videoCapability = "desktop-authorized-video-v1";
export const audioCapability = "desktop-authorized-audio-v1";
export const homeCapability = "desktop-home-v1";
export const homeKinds = {
  preference: "Preferências",
  interest: "Interesses",
  knowledge: "Conhecimentos adquiridos",
};
const label = z.string().trim().min(1).max(120);
const id = z.string().min(1).max(128);
export const personalFact = z
  .object({
    kind: z.enum(["preference", "interest", "knowledge"]),
    topic: label,
    title: label,
    summary: z.string().trim().min(1).max(480),
  })
  .strict();
export type PersonalFact = z.infer<typeof personalFact>;
export const homeQuery = z
  .object({
    mode: z.enum(["overview", "children", "search", "get"]),
    nodeId: id.optional(),
    query: z.string().trim().max(500).optional(),
    cursor: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(30).optional(),
  })
  .strict();
export const homeEdit = z
  .object({
    id,
    revision: z.number().int().positive(),
    action: z.enum(["edit", "pin", "unpin", "delete"]),
    summary: personalFact.shape.summary.optional(),
  })
  .strict();
export type HomeQuery = z.infer<typeof homeQuery>;
export type HomeEdit = z.infer<typeof homeEdit>;
export type HomeNode = {
  id: string;
  parentId: string | null;
  title: string;
  summary: string;
  path: string[];
  revision: number;
  childCount: number;
  updated: number;
  pinned: boolean;
  manual: boolean;
  leaf: boolean;
};
export type HomePage = { items: HomeNode[]; next: number | null };
const filters = z
  .object({
    text: label.optional(),
    tag: label.optional(),
    type: z.enum(["audio", "video", "link"]).optional(),
    artist: label.optional(),
    year: z.number().int().min(1).max(9999).optional(),
  })
  .strict();
const ids = z.array(id).max(100);
export const mediaTools = {
  media_search: z
    .object({
      source: z.enum(["library", "youtube"]),
      query: z.string().trim().max(240),
      filters: filters.optional(),
      cursor: z.string().max(256).optional(),
    })
    .strict(),
  media_get: z.object({ ids: ids.min(1) }).strict(),
  media_acquire: z.object({
    format: z.enum(["audio","video"]).optional().describe("Choose video to keep the picture and sound, audio for an audio-only copy. Omitted means audio."),
    sourceId: z.string().regex(/^yt-[A-Za-z0-9_-]{11}$/).describe("One opaque ID from media_search or a saved reference. Never a URL."),
  }).strict().describe("Acquire one authorized local copy directly from a public search result. This alone saves the requested media in the library and returns its playable itemId. No bookmark or separate import is needed. For several independently requested copies, first resolve all exact IDs. Propose one call per distinct ID together in one tool turn. They run serially and each needs permission. Never substitute or retry a failed target."),
  media_import: z.object({ sourceIds: ids.min(1), mode: z.literal("reference") }).strict().describe("Create a separate link-only bookmark when explicitly requested. Never required for acquisition, library storage of a local copy or playback. Produces no local file."),
  media_update: z
    .object({
      itemId: id,
      revision: z.number().int().positive(),
      patch: z
        .object({
          title: label.optional(),
          artist: label.optional(),
          tags: z.array(label).max(15).optional(),
          year: z.number().int().min(1).max(9999).optional(),
          related: ids.optional(),
        })
        .strict(),
    })
    .strict(),
  media_collection: z
    .object({
      action: z.enum(["list", "get", "create", "add", "replace"]),
      kind: z.enum(["fixed", "smart", "playlist"]).optional(),
      id: id.optional(),
      cursor: z.number().int().nonnegative().optional(),
      title: label.optional(),
      members: ids.optional().describe("Required on create, add and replace for playlists and fixed collections. Use catalog IDs. A new playlist can also include exact IDs from recent search results as references. No URL or invented ID."),
      filters: filters.optional(),
      revision: z.number().int().positive().optional(),
    })
    .strict().describe("Create a playlist with title, kind=playlist and ordered members in one call. Accepts library IDs and recent public search IDs, saved together as bookmarks after confirmation. No separate import or download. For an existing collection use add with id and revision."),
  media_player: z
    .object({
      action: z.enum(["state", "play", "pause", "next", "enqueue"]),
      itemIds: z.array(z.string().regex(/^[a-f0-9]{64}$/, "Look up local item IDs before playback.")).max(100).optional()
        .describe("Copy the exact 64-character local item IDs from the library or collection members, never an external or collection ID. Omit for state and to resume the existing queue."),
      expectedRevision: z.number().int().nonnegative().optional().describe("Required for every action except state. Read revision from state immediately before the action."),
    })
    .strict().describe("For a collection use media_collection list and get to look up its members before playback. Call state and wait for data.revision. Use it as expectedRevision and copy the member IDs into itemIds to play."),
};
export type MediaTool = keyof typeof mediaTools;
export type MediaInput<K extends MediaTool> = z.infer<(typeof mediaTools)[K]>;
export function mediaRead(name: MediaTool, input: unknown) {
  const action = (input as { action?: string })?.action;
  return (
    name === "media_search" ||
    name === "media_get" ||
    (name === "media_collection" && (action === "list" || action === "get")) ||
    (name === "media_player" && action === "state")
  );
}
export type MediaReply = {
  ok: boolean;
  code?: "busy_before_dispatch" | "transient_read" | "invalid_input" | "unavailable" | "restricted" |
    "transport" | "dependency" | "limit" | "conversion" | "cancelled" | "unknown";
  /** Only for a confirmed precommit failure. Never implies permission to retry a change. */
  recovery?: "refresh_inputs" | "inspect_only" | "skip_target";
  error?: string;
  data?: unknown;
  detail?: string;
};
export type HomePort = {
  authorizedAudio?: boolean;
  authorizedVideo?: boolean;
  context: (query: string) => string;
  recall: (input: HomeQuery) => HomePage;
  invoke: (tool: MediaTool, input: unknown) => Promise<MediaReply>;
};
