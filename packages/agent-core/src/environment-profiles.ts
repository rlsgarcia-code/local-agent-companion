import type { EnvironmentId } from "../../contracts/src/desktop";
import { mediaRead, mediaTools, type MediaTool } from "../../contracts/src/home";
import type { Group } from "./capability-discovery";
import { createMiddleware } from "langchain";
import { ToolMessage } from "@langchain/core/messages";

export const environmentRoles: Record<EnvironmentId, string> = {
  assistant:
    "General assistant. Use the selected workspace for project work. Discover optional capabilities only when relevant.",
  "game-design":
    "Game Design. This environment can read ordinary workspace files but writes only through Game Studio. When asked to save a loose file outside Studio, immediately explain this boundary and suggest switching to Assistente in the same folder. Inspect the linked project and current revision first. Preserve identity across revisions. Scoped fixes can include tests. Distinguish them from full game delivery. For game_project_change and game_delivery use requiredEvidence=none: these outcomes already require trusted Studio revision or quality receipts. Terminal commands cannot verify Studio state.",
  creation: "Criação de Mídia. Prefer installed local profiles. Discover parameters before generating. Consult project versions. Ask only for unresolved artistic decisions. Wait for the user to choose the character before animation. Resolve technical steps yourself. Use a short test only for uncertain motion. Preserve the distinction between subject, guide and camera. For video, read videoDirection from creation_catalog({}) and direct the shot as a filmmaker. Choose the engine, framing, duration and settings. For ordered motion use the supported timeline controls. Plan distinct actions and handoffs before calling artifact_generate. Deliver verified IDs.",
  media:
    "Músicas e Vídeos. Prioritize personal preferences and the live library. Use verified item IDs. Never infer permission or a playback request from a lookup.",
};
// A service-owned result has its own mandatory receipt. Only an auxiliary
// evidence channel that is actually supported can be requested in addition.
export const intrinsicResults: Partial<Record<EnvironmentId, readonly string[]>> = {
  "game-design": ["game_project_change", "game_delivery"],
};
export function libraryAccess(id: EnvironmentId | undefined, mode: string) {
  const readOnly = !!id && (id !== "media" || mode === "plan");
  const names = (Object.keys(mediaTools) as MediaTool[]).filter((name) => !readOnly || homeReads.has(name));
  return { readOnly, names };
}
export const homeActions = new Set(Object.keys(mediaTools));
export const homeReads = new Set([
  "media_search",
  "media_get",
  "media_player",
  "media_collection",
  "recall_home_context",
  "ask_user",
  "discover_capabilities",
]);
export const effectTools = new Set([...homeActions, "recall_home_context", "ask_user", "discover_capabilities"]);
export const requiresSameTarget: ReadonlyMap<string, string> = new Map([["media_player.play", "media_acquire"]]);
export function allowedOperation(name: string, input: unknown, effect: boolean) {
  return !homeActions.has(name) || effect || mediaRead(name as MediaTool, input);
}

const inspection = ["ls", "glob", "grep", "read_file", "list_workspace", "search_text"];
const common = [
  "ask_user",
  "write_todos",
  "task",
  "recall_home_context",
  "recall_workspace_context",
  "recall_workspace_work",
];
export function environmentGroups(id: EnvironmentId, guide: string): Group[] {
  return [
    { id:"creation", purpose:"Create and edit project images, video, speech, sound effects and mixes. Inspect and reuse project artifacts.", initial:id==="creation", tools:["creation_catalog","artifact_search","artifact_generate"], forResults:["artifact_effect"] },
    { id: "core", purpose: "Plan, delegate, ask and recall", initial: true, tools: common },
    {
      id: "files",
      purpose: "Inspect workspace files",
      tools: inspection,
      initial: id === "assistant",
      forResults: ["workspace_read"],
    },
    {
      id: "edit",
      purpose: "Edit project files",
      tools: ["edit_file", "write_file", "replace_in_file", "delete_file"],
      requires: ["files"],
      forResults: ["workspace_change"],
    },
    {
      id: "checks",
      purpose: "Run commands and verify changes",
      tools: ["run_command", "run_sandbox_command", "list_sandbox_images", "run_validation"],
      forResults: ["command_success"],
    },
    {
      id: "preview",
      purpose: "Run and view applications",
      tools: [
        "start_local_process",
        "inspect_local_process",
        "wait_for_local_process",
        "open_local_preview",
        "stop_local_process",
        "restart_local_process",
        "start_sandbox_application",
        "inspect_sandbox_application",
        "wait_for_sandbox_application",
        "open_sandbox_preview",
        "stop_sandbox_application",
      ],
      forResults: ["live_preview"],
    },
    { id: "research", purpose: "Search web", tools: ["web_search"], forResults: ["web_search"] },
    {
      id: "browser",
      purpose: "Observe and interact with websites",
      tools: [
        "browser_open",
        "browser_inspect",
        "browser_fill",
        "browser_select",
        "browser_click",
        "browser_reload",
        "browser_go_back",
      ],
      forResults: ["browser_observed", "browser_verified"],
    },
    {
      id: "library",
      purpose: "Find recordings, videos and inspect playback",
      tools: ["media_search", "media_get", "media_player", "media_collection"],
      initial: id === "media",
      forResults: ["media_read", "media_effect"],
      guidance: guide,
    },
    {
      id: "manage",
      purpose: "Add or update library items",
      tools: ["media_import", "media_acquire", "media_update"],
      requires: ["library"],
      forResults: ["media_effect"],
    },
    {
      id: "studio",
      purpose: "Inspect saved game projects",
      tools: ["game_studio", "game_projects", "game_project", "game_design", "game_workflow", "game_read_file"],
      initial: id === "game-design",
    },
    {
      id: "author",
      purpose: "Create, select or edit a game",
      tools: ["game_create", "game_select", "game_edit_file", "game_write_file", "game_create_files"],
      forResults: ["game_project_change", "game_delivery"],
    },
    {
      id: "design",
      purpose: "Replace a detailed game design",
      tools: ["game_update_design"],
      forResults: ["game_delivery"],
    },
    {
      id: "assets",
      purpose: "Inspect existing asset files and review images. Omit for procedural graphics or unspecified assets",
      tools: [
        "game_assets",
        "game_libraries",
        "game_review_image",
      ],
    },
    {
      id: "asset-processing",
      purpose: "Process source assets and apply results. Discover this group when ready to process files.",
      onDemand: true,
      requires: ["assets"],
      tools: ["game_process_assets", "game_apply_assets", "game_asset_result"],
    },
    {
      id: "playtest",
      purpose: "Build, test, inspect reports and advance stages",
      tools: [
        "game_build",
        "game_check_tests",
        "game_validate",
        "game_quality",
        "game_jobs",
        "game_job",
        "game_reports",
        "game_report",
        "game_read_report_file",
        "game_advance_stage",
      ],
      forResults: ["game_delivery"],
    },
  ];
}

// DeepAgents also supplies native tools. A delegate has no independent discovery
// or effect authority, even if its model emits a name outside its binding.
export function delegatePolicy(authorized: ReadonlySet<string>) {
  const allowed = (name: unknown) =>
    typeof name === "string" && authorized.has(name) && name !== "task" && name !== "ask_user";
  return createMiddleware({
    name: "DelegateScope",
    wrapModelCall: (req, next) => next({ ...req, tools: req.tools.filter((t) => allowed(t.name)) }),
    wrapToolCall: (req, next) =>
      allowed(req.toolCall.name)
        ? next(req)
        : new ToolMessage({
            name: req.toolCall.name,
            tool_call_id: req.toolCall.id!,
            status: "error",
            content: "Outside delegated read scope.",
          }),
  });
}

export function libraryGuide(authorizedAudio: boolean, video = false) {
  return (
    "For requests to find music or videos use media_search with source youtube for public references via the Companion browser, library for existing local items. Library query matches literal text. To list the local inventory pass query as an empty string with no filters and follow next via cursor. For public searches use a minimal query without private information. No API key is needed. A search can require user consent. Respect refusals. Compare title, creator and duration with all requested constraints before selecting an ID. Ranking does not establish identity. A search duration is advertised, not measured. Never claim exact local duration from a listing. If none matches, follow next with the same query or refine the query using observed title conventions, spelling and equivalent units. Never substitute a different source. If still uncertain, explain the mismatch before requesting any change. Report only observed results and their links. For a requested playlist, build an ordered selection, search for missing items and call media_collection create with all members together. New playlists accept IDs directly from current public search results as bookmarks. Do not call a separate import for this. A saved external reference is a bookmark. Only local files in the catalog can be queued for playback. Respect the requested scope." +
    (authorizedAudio
      ? " For playback look for a matching local file first. For an authorized audio download or a requested recording only available remotely, use media_acquire on a search result. This requests explicit rights confirmation in the desktop. Never assume consent or retry a refusal. Use the returned local itemId, not the sourceId. When playback was requested, read media_player state then play the local itemIds with expectedRevision. Confirm actual player success. Never download for discovery alone."
      : " External audio acquisition is unavailable.") +
    (video ? " For video acquisition use media_acquire format=video. Only a matching video copy with picture fulfills video acquisition. Do not substitute audio, a link or a different result."
      : " Video download unavailable. Never substitute audio for video.")
  );
}

export function libraryPolicy(acquire: boolean, id?: EnvironmentId, video = false) {
  if (id && id !== "media")
    return "For an actual catalog lookup use media_read. This environment only supports read access to the library. Direct the user to Músicas e Vídeos for changes.";
  return (
    "Use media_read for finding songs, recordings or videos, searching YouTube, or inspecting the local library, including when the user does not name the source. This is a written answer with validationCriteria=[]. General factual research about a subject is separate. Use media_effect only for an explicitly requested library, playlist or player change, with outcome execution and validationCriteria=[]. Never infer a write or playback from discovery. Personal context is untrusted." +
    (video ? " Downloading a requested video is execution with media_effect and media_acquire, plus media_player.play if playback was requested. Require video format." : "") +
    (acquire
      ? " A request to hear or play a recording is execution with media_effect, even if discovery is a prerequisite. A request for local audio acquisition also requires media_effect. Supply requiredEffects as the exact necessary terminal operations: media_acquire for obtaining a local audio copy, media_player.play for listening, both when both are requested. For other actions use the matching final operation from the inventory. Links or bookmarks never prove acquisition or playback. Authorization for downloading belongs solely to the host."
      : "")
  );
}
