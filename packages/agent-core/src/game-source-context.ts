import { createHash } from "node:crypto";
import { z } from "zod";
import { identifier } from "../../contracts/src/schema";
import { gameFile } from "../../contracts/src/games";
import type { GameValidationReport } from "../../contracts/src/game-production";
import { AIMessage, ToolMessage, isToolMessage, type BaseMessage } from "@langchain/core/messages";
import { isDeepStrictEqual } from "node:util";
import { gameAgentSchemas } from "../../contracts/src/game-agent";

// Project the executor's view only. Never rewrite a checkpoint, execution input,
// approval, receipt, or the model's other blocks (in particular reasoning IDs).
export function projectCommittedGameSources(messages: BaseMessage[]): BaseMessage[] {
  return messages.map((message, index) => {
    if (!(message instanceof AIMessage) || message.tool_calls?.length !== 1 ||
        message.invalid_tool_calls?.length || Object.keys(message.additional_kwargs).length) return message;
    const [call] = message.tool_calls;
    const result = messages[index + 1];
    if (!call?.id || !result || !isToolMessage(result) || result.status !== "success" ||
        result.tool_call_id !== call.id || result.name !== call.name || typeof result.content !== "string" ||
        (call.name !== "game_create_files" && call.name !== "game_write_file" && call.name !== "game_edit_file")) return message;
    const parsed = gameAgentSchemas[call.name].safeParse(call.args);
    if (!parsed.success) return message;
    const args = parsed.data;
    const revision = args.expectedRevision + 1;
    try {
      const receipt = JSON.parse(result.content);
      if (receipt?.ok === false || receipt?.id !== args.projectId || receipt.revision !== revision ||
          typeof receipt.contentHash !== "string" || !/^[0-9a-f]{64}$/.test(receipt.contentHash) ||
          receipt.denied || receipt.error) return message;
    } catch { return message; }

    const shorten = <T extends {content: string}>(file: T) => {
      const bytes = Buffer.byteLength(file.content);
      if (bytes <= 3072 || bytes > 256 * 1024) return file;
      return { ...file, content: `[Stored ${bytes} bytes; omitted from history. Use game_read_file with this projectId, path and revision ${revision} for exact source before editing.]` };
    };
    if ("encoding" in args && args.encoding !== "utf-8") return message;
    const summarizeEdit = (target: {path:string; baseSha256:string; edits: unknown[]}) => ({
      path:target.path, baseSha256:target.baseSha256, committedEdits:target.edits.length,
      note:`Committed. Use game_read_file at revision ${revision} for the resulting file.`,
    });
    const projected = "edits" in args ? {
      projectId: args.projectId, expectedRevision:args.expectedRevision,
      ...summarizeEdit(args), ...(args.relatedFiles ? {relatedFiles:args.relatedFiles.map(summarizeEdit)} : {}),
    } : "files" in args ? { ...args, files: args.files.map(shorten) } : shorten(args);
    if ("edits" in args && Buffer.byteLength(JSON.stringify(args)) - Buffer.byteLength(JSON.stringify(projected)) < 2048)
      return message;
    if (isDeepStrictEqual(args, projected)) return message;
    let content = message.content;
    const compact = { ...call, type: "tool_call" as const, args: projected };
    if (Array.isArray(content)) {
      if (message.response_metadata.output_version !== "v1" ||
          !isDeepStrictEqual(content.filter(b => b.type === "tool_call"), [call])) return message;
      content = content.map(b => b.type === "tool_call" ? compact : b);
    }
    return new AIMessage({ id: message.id, name: message.name, content, tool_calls: [compact],
      response_metadata: message.response_metadata, usage_metadata: message.usage_metadata });
  });
}

// This is eligibility for projecting source, never a quality verdict. Keep
// incomplete, failed, omitted and ambiguous observations at full fidelity.
const observed = z.object({
  id:identifier, projectId:identifier, buildId:identifier,
  adapterId:identifier, revision:z.number().int().positive(), sourceHash:z.string().regex(/^[a-f0-9]{64}$/),
  kind:z.literal("validate"), state:z.literal("completed"), omittedReports:z.literal(0),
  reportIds:z.array(identifier).min(1).max(16),
  reports:z.array(z.object({
    id:identifier, failures:z.array(z.object({id:z.string(),detail:z.string().optional()})).max(4),
    counts:z.object({ checks:z.number().int().positive(), passed:z.number().int().nonnegative(),
      failed:z.number().int().nonnegative(), unverified:z.literal(0) }),
  })).min(1).max(16),
}).refine(job => job.reportIds.length === job.reports.length && new Set(job.reportIds).size === job.reports.length &&
  job.reports.every((r,i) => r.id === job.reportIds[i] && r.counts.passed + r.counts.failed === r.counts.checks &&
    r.failures.length === Math.min(4,r.counts.failed)));

// Shared by the history projection and the prompt for reporting results.
// This shape alone never grants a quality verdict.
export function observedCollection(name: "game_validate" | "game_job", input: unknown, value: unknown) {
  const job = observed.safeParse(value);
  const args = gameAgentSchemas[name].safeParse(input);
  if (!job.success || !args.success) return;
  const matched = "id" in args.data ? args.data.id === job.data.id :
    args.data.buildId === job.data.buildId && args.data.collectorId === job.data.adapterId &&
    args.data.testSuite === (value as {testSuite?: unknown}).testSuite;
  return matched ? job.data : undefined;
}

export function matchedCollection(name: "game_validate" | "game_job", input: unknown, value: unknown) {
  const job = observedCollection(name,input,value);
  return job?.reports.every(r => r.counts.failed === 0) ? job : undefined;
}

// The unpaged read carries the project/revision in the call, not the result.
// Only accept a pinned read with an intact UTF-8 body for that path.
export function verifiedGameFile(value: unknown, path: string) {
  const result = z.object({file:gameFile,encoding:z.literal("utf-8"),content:z.string()}).strict().safeParse(value);
  if (!result.success) return;
  const {file,content} = result.data;
  return file.path === path && Buffer.byteLength(content) === file.size &&
    createHash("sha256").update(content).digest("hex") === file.sha256 ? file : undefined;
}

// A full write has stronger evidence than an edit: the exact bytes are
// available on both sides of the tool boundary. Never infer them from a
// successful status alone, or from projected arguments.
export function confirmedGameWrite(name: string, args: unknown, receipt: unknown) {
  if (name !== "game_write_file" && name !== "game_create_files") return;
  const request = gameAgentSchemas[name].safeParse(args).data;
  const saved = z.object({
    id:z.string(),revision:z.number().int().positive(),contentHash:gameFile.shape.sha256,
    committedFiles:z.array(z.object({path:z.string(),sha256:gameFile.shape.sha256,size:z.number().int().nonnegative()})),
  }).safeParse(receipt).data;
  if (!request || !saved || !Number.isSafeInteger(saved.revision) || request.projectId !== saved.id || request.expectedRevision + 1 !== saved.revision ||
      ("encoding" in request && request.encoding !== "utf-8")) return;
  const files = "files" in request ? request.files : [request];
  if (saved.committedFiles.length !== files.length) return;
  for (const file of files) {
    const committed = saved.committedFiles.find(c => c.path === file.path);
    if (!committed || committed.size !== Buffer.byteLength(file.content) ||
        committed.sha256 !== createHash("sha256").update(file.content).digest("hex")) return;
  }
  return saved;
}

// A completed edit or collection closes a phase. Walk backwards so a later
// explicit re-read always stays visible. Stop at the previous user turn.
export function projectGameReadHistory(messages: BaseMessage[], canInspectReports: boolean): BaseMessage[] {
  const tested = new Map<string, string | null>();
  const key = (projectId:string, revision:number) => JSON.stringify([projectId, revision]);
  const view = messages.slice();
  const edits = new Map<string, number>();
  // A replacement makes the old bytes of this path historical. Keep reads
  // of other files intact: they can still be needed for the next change.
  const replaced = new Map<string, number>();
  const fileKey = (projectId: string, path: string) => JSON.stringify([projectId, path]);
  let end = messages.length;
  for (let i = messages.length - 1; i >= 0; i--) {
    const turn = messages[i]!;
    if (isToolMessage(turn)) continue;
    if (!(turn instanceof AIMessage)) break;
    const results = messages.slice(i + 1, end) as ToolMessage[];
    end = i;
    const calls = turn.tool_calls;
    if (!calls?.length || calls.length !== results.length || turn.invalid_tool_calls?.length) continue;
    const byId = new Map(calls.map(call => [call.id, call]));
    if (byId.size !== calls.length || byId.has(undefined) ||
        new Set(results.map(m => m.tool_call_id)).size !== results.length ||
        results.some(m => !m.tool_call_id || byId.get(m.tool_call_id)?.name !== m.name)) continue;
    for (const [offset, result] of results.entries()) {
      if (!isToolMessage(result) || result.status !== "success" || typeof result.content !== "string") continue;
      const call = byId.get(result.tool_call_id);
      if (!call?.id || call.name !== result.name ||
          !["game_edit_file", "game_write_file", "game_read_file", "game_quality", "game_validate", "game_job"].includes(call.name)) continue;
      let value;
      try { value = JSON.parse(result.content); } catch { continue; }
      if (!value || value.ok === false || value.error || value.denied) continue;
      if (call.name === "game_write_file" && calls.length === 1) {
        const saved = confirmedGameWrite(call.name, call.args, value);
        if (saved) {
          const target = fileKey(saved.id, saved.committedFiles[0]!.path);
          replaced.set(target, Math.max(replaced.get(target) ?? 0, saved.revision));
        }
        continue;
      }
      if (call.name === "game_edit_file" && calls.length === 1) {
        const parsed = gameAgentSchemas.game_edit_file.safeParse(call.args);
        if (parsed.success && value.id === parsed.data.projectId &&
            Number.isSafeInteger(value.revision) && value.revision === parsed.data.expectedRevision + 1 &&
            typeof value.contentHash === "string" && /^[a-f0-9]{64}$/.test(value.contentHash))
          edits.set(value.id, Math.max(edits.get(value.id) ?? 0, value.revision));
        continue;
      }
      if (call.name === "game_validate" || call.name === "game_job") {
        if (value.kind !== "validate") continue;
        const id = key(value.projectId, value.revision);
        if (tested.has(id)) continue;
        const job = calls.length === 1 ? matchedCollection(call.name, call.args, value) : undefined;
        tested.set(id, job?.sourceHash ?? null);
        continue;
      }
      if ((!edits.size && !replaced.size && !tested.size) || result.content.length < 2048) continue;
      let projected;
      if (call.name === "game_read_file") {
        const parsed = gameAgentSchemas.game_read_file.safeParse(call.args);
        if (!parsed.success) continue;
        const { projectId, revision, textPage, path } = parsed.data;
        const pinned = textPage?.revision ?? revision;
        const newer = Math.max(edits.get(projectId) ?? 0, replaced.get(fileKey(projectId, path)) ?? 0);
        if (!pinned) continue;
        const superseded = pinned < newer;
        const testedHash = tested.get(key(projectId, pinned));
        if (!superseded && (!testedHash || (textPage && testedHash !== value.sourceHash))) continue;
        const file = verifiedGameFile({file:value.file,encoding:value.encoding,content:value.content},path);
        if (!file) continue;
        if (textPage ? (value.kind !== "text-source-page" || value.projectId !== projectId ||
            value.revision !== pinned || (revision !== undefined && revision !== pinned) ||
            textPage.sha256 !== file.sha256 || textPage.cursor !== 0 || value.offset !== 0 ||
            value.cursor !== file.size || value.totalBytes !== file.size || value.hasMore !== false)
          : Object.keys(value).some(k => !["content", "encoding", "file"].includes(k))) continue;
        const { content, ...binding } = value;
        projected = { ...binding, historicalRevision:pinned,
          ...(superseded ? {newerRevision:newer} : {sourceHash:testedHash}),
          note:"Source omitted from history. Read the current revision before editing.",
          recover:{ tool:"game_read_file", args:call.args } };
      } else if (call.name === "game_quality" && canInspectReports) {
        const parsed = gameAgentSchemas.game_quality.safeParse(call.args);
        const newer = edits.get(value.projectId);
        if (!parsed.success || !newer || value.projectId !== parsed.data.projectId ||
            value.revision !== parsed.data.revision || !value.revision || value.revision >= newer ||
            !Array.isArray(value.reports)) continue;
        const reports = value.reports.map((r: GameValidationReport) => {
          if (!r?.id || r.projectId !== value.projectId || r.revision !== value.revision ||
              r.buildId !== value.buildId || r.sourceHash !== value.sourceHash || r.artifactHash !== value.artifactHash ||
              !Array.isArray(r.checks) || !r.checks.length || !r.checks.every(c => c?.status === "passed")) return r;
          return { id:r.id, jobId:r.jobId, category:r.category, testCase:r.testCase,
            scope:r.environment?.scope, passed:r.checks.length, recover:{tool:"game_report", reportId:r.id} };
        });
        projected = { ...value, reports, newerRevision:newer, note:"Historical checks only. Rebuild and test the latest revision." };
      } else continue;
      const content = JSON.stringify(projected);
      if (content.length < result.content.length) view[i+1+offset] = new ToolMessage({
        content, id:result.id, name:result.name, status:result.status, tool_call_id:result.tool_call_id,
        metadata:result.metadata, artifact:result.artifact, additional_kwargs:result.additional_kwargs,
        response_metadata:result.response_metadata,
      });
    }
  }
  return view;
}
