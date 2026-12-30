import { constants } from "node:fs";
import { randomUUID } from "node:crypto";
import { chmod, copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import * as path from "node:path";
import { desktopReport, desktopBrowserBlocker, desktopDecisionRequestSchema, type DesktopAgentRuntime, type DesktopMessage, type DesktopRunMode, type DesktopRunOutputs, type DesktopState, type DesktopThread } from "./contracts";
import { redactSensitiveText } from "../src/redaction";
import {
  OLLAMA_RECOMMENDATION_SCHEMA_VERSION,
  type OllamaRecommendationPlan,
  type OllamaRoleConfiguration
} from "../src/ollama-recommendation";
import { DEFAULT_WEB_RESEARCH_CONFIGURATION, humanInputRequest, humanInputResponse, webResearchConfiguration } from "@companion/client-sdk/contracts";

const DEFAULT_MODEL = "qwen3-coder:30b";
const MAX_EXECUTION_STEPS = 60;
const MAX_EXECUTION_STEP_CHARACTERS = 12_000;

export class DesktopStateStore {
  private state: DesktopState;
  private ambiguous = new Set<string>();
  private saving: Promise<void> = Promise.resolve();

  private constructor(private readonly filePath: string, initial: DesktopState) {
    this.state = initial;
  }

  public static async open(filePath: string): Promise<DesktopStateStore> {
    let stored: Partial<DesktopState> & { model?: unknown; ambiguousThreadIds?: unknown } = {};
    try {
      stored = JSON.parse(await readFile(filePath, "utf8")) as Partial<DesktopState>;
      try { await copyFile(filePath, `${filePath}.pre-engine-v1.bak`, constants.COPYFILE_EXCL); await chmod(`${filePath}.pre-engine-v1.bak`, 0o600); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const workspacePath = typeof stored.workspacePath === "string" && path.isAbsolute(stored.workspacePath)
      ? stored.workspacePath : "";
    const threads = normalizeThreads(stored.threads);
    const active = threads.find(thread => thread.id === stored.activeThreadId && !thread.archived && belongsToWorkspace(thread, workspacePath))
      ?? latestWorkspaceThread(threads, workspacePath) ?? createThread(workspacePath);
    if (!threads.includes(active)) threads.unshift(active);
    const migration=stored.homeMigration;
    const instance=new DesktopStateStore(filePath, {
      ...(migration?.version===1 && Array.isArray(migration.pending)?{homeMigration:migration}:{}),
      workspacePath,
      modelRoles: normalizeModelRoles(stored.modelRoles, stored.model),
      modelProvider: stored.modelProvider === "openai" ? "openai" : "ollama",
      modelSelectionMode: stored.modelSelectionMode === "optimized" ? "optimized" : "custom",
      modelOptimizationProfile: stored.modelOptimizationProfile === "quality" || stored.modelOptimizationProfile === "speed"
        ? stored.modelOptimizationProfile : "balanced",
      webResearch: webResearchConfiguration.catch(DEFAULT_WEB_RESEARCH_CONFIGURATION).parse(stored.webResearch),
      openAiKeyStored: stored.openAiKeyStored === true,
      ollamaPublicCatalogEnabled: stored.ollamaPublicCatalogEnabled === true,
      dockerSandboxEnabled: stored.dockerSandboxEnabled !== false,
      dockerAutoApprove: stored.dockerSandboxEnabled === true && stored.dockerAutoApprove === true,
      ...(isRecommendationPlan(stored.lastRecommendation) ? { lastRecommendation: stored.lastRecommendation } : {}),
      mode: parseMode(stored.mode),
      agentRuntime: parseAgentRuntime(stored.agentRuntime),
      activeThreadId: active.id,
      threads
    });
    if (Array.isArray(stored.ambiguousThreadIds)) {
      for (const id of stored.ambiguousThreadIds) if (typeof id === "string") instance.ambiguous.add(id);
    }
    const seen=new Set<string>();
    for(const t of Array.isArray(stored.threads)?stored.threads:[]){
      if(!t)continue;
      if(seen.has(t.id) || (t.workspacePath!==undefined && t.workspacePath!=="" &&
          (typeof t.workspacePath!=="string"||!path.isAbsolute(t.workspacePath))))instance.ambiguous.add(t.id);
      seen.add(t.id);
    }
    return instance;
  }

  // First persist a closed set, then commit the filtered projection atomically.
  // A restart must never collect conversations created after the cutover.
  public async initializeHome(root:string, busy:string[]) {
    if(!path.isAbsolute(root))throw Error("Home inválida.");
    if(!this.state.homeMigration){
      this.state.homeMigration={version:1,pending:this.state.threads.filter(t=>!t.workspacePath&&!this.ambiguous.has(t.id)).map(t=>t.id)};
      await this.save();
    }
    const pending=new Set(this.state.homeMigration.pending);
    const deferred:string[]=[];
    this.state.threads=this.state.threads.filter(t=>{
      if(!pending.has(t.id)||t.workspacePath||this.ambiguous.has(t.id))return true;
      if(busy.includes("*")||busy.includes(t.id)||t.messages.some(m=>m.status==="streaming"||m.humanInput&&!m.humanInput.response)){
        deferred.push(t.id);
        return true;
      }
      return false;
    });
    this.state.homeMigration.pending=deferred;
    if(!this.state.workspacePath) await this.selectWorkspace(root);
    else await this.save();
  }

  public snapshot(): DesktopState {
    return structuredClone(this.state);
  }

  public workspaceSnapshot(): DesktopState & { hasUnboundHistory: boolean } {
    const {homeMigration: _private,...visible}=this.state;
    return structuredClone({
      ...visible,
      threads: this.state.threads.filter(thread => belongsToWorkspace(thread, this.state.workspacePath)),
      hasUnboundHistory: this.state.threads.some(thread => !thread.workspacePath && thread.messages.length > 0)
    });
  }

  public mediaPolicy() {
    const { activeThreadId, workspacePath, webResearch } = this.state;
    return { activeThreadId, workspacePath, webResearch };
  }

  public activeThread(): DesktopThread {
    return this.thread(this.state.activeThreadId);
  }

  public workspaceThread(id: string): DesktopThread {
    const thread = this.thread(id);
    if (!belongsToWorkspace(thread, this.state.workspacePath))
      throw new Error("Troque de workspace para abrir esta conversa.");
    return thread;
  }

  public thread(id: string): DesktopThread {
    const thread = this.state.threads.find((candidate) => candidate.id === id);
    if (!thread) throw new Error("Conversation not found.");
    return thread;
  }

  public async update(values: Partial<Pick<DesktopState, "modelRoles" | "modelProvider" | "modelSelectionMode" | "modelOptimizationProfile" | "webResearch" | "openAiKeyStored" | "ollamaPublicCatalogEnabled" | "dockerSandboxEnabled" | "dockerAutoApprove" | "lastRecommendation" | "mode" | "agentRuntime" | "activeThreadId">>): Promise<void> {
    this.state = { ...this.state, ...values };
    await this.save();
  }

  public async createThread(): Promise<DesktopThread> {
    const thread = createThread(this.state.workspacePath);
    this.state.threads.unshift(thread);
    this.state.activeThreadId = thread.id;
    await this.save();
    return structuredClone(thread);
  }

  public async selectWorkspace(workspacePath: string): Promise<void> {
    if (this.state.workspacePath === workspacePath) return;
    const thread = latestWorkspaceThread(this.state.threads, workspacePath) ?? createThread(workspacePath);
    if (!this.state.threads.includes(thread)) this.state.threads.unshift(thread);
    this.state = { ...this.state, activeThreadId: thread.id, workspacePath, dockerAutoApprove: false };
    await this.save();
  }

  public async selectThread(id: string): Promise<void> {
    this.workspaceThread(id);
    await this.update({ activeThreadId: id });
  }

  public async setThreadArchived(id: string, archived: boolean): Promise<void> {
    const thread = this.workspaceThread(id);
    if (Boolean(thread.archived) === archived) return;
    if (archived) thread.archived = true;
    else delete thread.archived;
    if (archived) this.replaceActiveThread(id);
    await this.save();
  }

  public async deleteThread(id: string): Promise<void> {
    this.workspaceThread(id);
    this.state.threads = this.state.threads.filter(thread => thread.id !== id);
    this.replaceActiveThread(id);
    await this.save();
  }

  private replaceActiveThread(id: string): void {
    if (this.state.activeThreadId !== id) return;
    const active = latestWorkspaceThread(this.state.threads, this.state.workspacePath)
      ?? createThread(this.state.workspacePath);
    if (!this.state.threads.includes(active)) this.state.threads.unshift(active);
    this.state.activeThreadId = active.id;
  }

  public async bindThread(id: string, workspacePath: string): Promise<void> {
    const thread = this.thread(id);
    if (!workspacePath || (thread.workspacePath && thread.workspacePath !== workspacePath))
      throw new Error("A conversa já pertence a outro workspace.");
    thread.workspacePath = workspacePath;
    if (this.state.activeThreadId === id && this.state.workspacePath !== workspacePath)
      this.state = { ...this.state, workspacePath, dockerAutoApprove: false };
    await this.save();
  }

  public async setEnvironment(id: string, environment: import("./contracts").EnvironmentId) {
    const thread=this.workspaceThread(id);
    if(thread.archived || this.state.activeThreadId!==id) throw Error("A conversa ativa mudou.");
    thread.environment=environment;
    await this.save();
  }

  public async toggleThreadPinned(threadId: string): Promise<void> {
    const thread = this.workspaceThread(threadId);
    thread.pinned = !thread.pinned;
    await this.save();
  }

  public async appendMessage(threadId: string, message: DesktopThread["messages"][number]): Promise<void> {
    const thread = this.thread(threadId);
    const existing = thread.messages.findIndex((item) => item.id === message.id);
    if (existing >= 0) thread.messages[existing] = message;
    else thread.messages.push(message);
    thread.updatedAt = Date.now();
    if (message.role === "user" && thread.messages.filter((item) => item.role === "user").length === 1) {
      thread.title = titleFrom(message.text);
    }
    await this.save();
  }

  public async replaceMessage(threadId: string, message: DesktopThread["messages"][number]): Promise<void> {
    const thread = this.thread(threadId);
    const index = thread.messages.findIndex((candidate) => candidate.id === message.id);
    if (index >= 0) thread.messages[index] = message;
    else thread.messages.push(message);
    thread.updatedAt = Date.now();
    await this.save();
  }

  private save(): Promise<void> {
    // Normalization can erase a malformed project path before the engine is available.
    const persisted = this.ambiguous.size ? { ...this.state, ambiguousThreadIds: [...this.ambiguous] } : this.state;
    const data = `${JSON.stringify(persisted, null, 2)}\n`;
    const write = this.saving.catch(() => {}).then(async () => {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      const temporary = `${this.filePath}.tmp`;
      await writeFile(temporary, data, { encoding: "utf8", mode: 0o600 });
      await rename(temporary, this.filePath);
    });
    this.saving = write;
    return write;
  }
}

function normalizeModelRoles(value: unknown, legacyModel: unknown): OllamaRoleConfiguration {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const executor = typeof record.executor === "string" && record.executor.trim()
    ? record.executor.trim()
    : typeof legacyModel === "string" && legacyModel.trim()
      ? legacyModel.trim()
      : DEFAULT_MODEL;
  const optional = (name: string): string | undefined => typeof record[name] === "string" && record[name].trim() ? record[name].trim() : undefined;
  return {
    executor,
    ...(optional("planner") ? { planner: optional("planner") } : {}),
    ...(optional("evaluator") ? { evaluator: optional("evaluator") } : {}),
    ...(optional("vision") ? { vision: optional("vision") } : {}),
    ...(optional("embedding") ? { embedding: optional("embedding") } : {})
  };
}

function isRecommendationPlan(value: unknown): value is OllamaRecommendationPlan {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<OllamaRecommendationPlan>;
  return record.schemaVersion === OLLAMA_RECOMMENDATION_SCHEMA_VERSION
    && (record.source === "baseline" || record.source === "advisor")
    && Boolean(record.roles && typeof record.roles.executor === "string")
    && Array.isArray(record.requiredPulls)
    && Array.isArray(record.warnings);
}

function belongsToWorkspace(thread: DesktopThread, workspacePath: string): boolean {
  return (thread.workspacePath ?? "") === workspacePath;
}

function latestWorkspaceThread(threads: DesktopThread[], workspacePath: string): DesktopThread | undefined {
  return threads.filter(thread => !thread.archived && belongsToWorkspace(thread, workspacePath))
    .sort((a, b) => b.updatedAt - a.updatedAt)[0];
}

function createThread(workspacePath?: string): DesktopThread {
  const now = Date.now();
  return { id: randomUUID(), title: "Nova conversa", ...(workspacePath ? { workspacePath } : {}), messages: [], createdAt: now, updatedAt: now };
}

function titleFrom(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > 48 ? `${compact.slice(0, 47)}…` : compact || "Nova conversa";
}

function parseMode(value: unknown): DesktopRunMode {
  return value === "execute" || value === "plan" ? value : "review";
}

function parseAgentRuntime(value: unknown): DesktopAgentRuntime {
  return value === "deep" ? "deep" : "standard";
}

function normalizeThreads(value: unknown): DesktopThread[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== "object") return [];
    const record = candidate as Partial<DesktopThread>;
    if (typeof record.id !== "string" || !Array.isArray(record.messages)) return [];
    return [{
      id: record.id,
      ...(["assistant","game-design","media","creation"].includes(record.environment??"") ? { environment: record.environment } : {}),
      title: typeof record.title === "string" ? record.title : "Conversa",
      messages: record.messages.flatMap(normalizeMessage),
      createdAt: typeof record.createdAt === "number" ? record.createdAt : Date.now(),
      updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
      ...(typeof record.workspacePath === "string" && path.isAbsolute(record.workspacePath) ? { workspacePath: record.workspacePath } : {}),
      ...(record.pinned === true ? { pinned: true } : {}),
      ...(record.archived === true ? { archived: true } : {})
    }];
  });
}

function normalizeMessage(value: unknown): DesktopMessage[] {
  if (!value || typeof value !== "object") return [];
  const message = value as Partial<DesktopMessage>;
  if ((message.role !== "user" && message.role !== "assistant") || typeof message.text !== "string") return [];
  const executionSteps = message.role === "assistant" && Array.isArray(message.executionSteps)
    ? message.executionSteps.flatMap((candidate) => {
        if (!candidate || typeof candidate !== "object") return [];
        const step = candidate as Record<string, unknown>;
        if (typeof step.id !== "string" || typeof step.text !== "string" || !step.text.trim()) return [];
        return [{
          id: step.id.slice(0, 200),
          text: step.text.slice(0, MAX_EXECUTION_STEP_CHARACTERS),
          createdAt: typeof step.createdAt === "number" ? step.createdAt : Date.now()
        }];
      }).slice(-MAX_EXECUTION_STEPS)
    : undefined;
  const outputs = normalizeRunOutputs(message.outputs);
  const decision = desktopDecisionRequestSchema.safeParse(message.decisionRequest);
  const blocker = desktopBrowserBlocker.safeParse(message.browserBlocker);
  const outcome = message.outcome;
  const input = message.humanInput && typeof message.humanInput === "object"
    ? humanInputRequest.safeParse(message.humanInput.request)
    : undefined;
  const inputResponse = input?.success && message.humanInput?.response
    ? humanInputResponse.safeParse(message.humanInput.response)
    : undefined;
  return [{
    id: typeof message.id === "string" ? message.id : randomUUID(),
    role: message.role,
      ...(["assistant","game-design","media","creation"].includes(message.environment??"") ? { environment: message.environment } : {}),
    text: message.text,
    createdAt: typeof message.createdAt === "number" ? message.createdAt : Date.now(),
    ...(message.status === "complete" || message.status === "streaming" || message.status === "failed" ? { status: message.status } : {}),
    ...(executionSteps?.length ? { executionSteps } : {}),
    ...(outputs ? { outputs } : {}),
    ...(decision.success ? { decisionRequest: decision.data } : {}),
    ...(blocker.success ? { browserBlocker: blocker.data } : {}),
    ...(outcome === "verified" || outcome === "failed" || outcome === "blocked" ? { outcome } : {}),
    ...(input?.success && typeof message.humanInput?.interruptId === "string" ? { humanInput: {
      interruptId: message.humanInput.interruptId.slice(0, 256),
      request: input.data,
      ...(inputResponse?.success ? { response: inputResponse.data } : {}),
    } } : {}),
  }];
}

function normalizeRunOutputs(value: unknown): DesktopRunOutputs | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Partial<DesktopRunOutputs>;
  const boundedCount = (candidate: unknown): number => typeof candidate === "number" && Number.isFinite(candidate)
    ? Math.max(0, Math.min(10_000, Math.round(candidate)))
    : 0;
  const previewUrls = Array.isArray(record.previewUrls)
    ? record.previewUrls.filter((url): url is string => typeof url === "string" && /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(url)).slice(0, 8)
    : [];
  const changes = Array.isArray(record.changes)
    ? record.changes.flatMap((change) => {
        if (!change || typeof change !== "object") return [];
        const item = change as { path?: unknown; kind?: unknown };
        if (typeof item.path !== "string" || !["created", "modified", "deleted"].includes(String(item.kind))) return [];
        return [{ path: item.path.slice(0, 1_000), kind: item.kind as "created" | "modified" | "deleted" }];
      }).slice(0, 500)
    : [];
  const commands = Array.isArray(record.commands)
    ? record.commands.flatMap((command) => {
        if (!command || typeof command !== "object") return [];
        const item = command as { title?: unknown; detail?: unknown; status?: unknown };
        if (typeof item.title !== "string" || !["complete", "failed"].includes(String(item.status))) return [];
        return [{
          title: redactSensitiveText(item.title).slice(0, 300),
          ...(typeof item.detail === "string" ? { detail: redactSensitiveText(item.detail).slice(0, 2_000) } : {}),
          status: item.status as "complete" | "failed"
        }];
      }).slice(0, 100)
    : [];
  const activities = Array.isArray(record.activities)
    ? record.activities.flatMap((activity) => {
        if (!activity || typeof activity !== "object") return [];
        const item = activity as { kind?: unknown; title?: unknown; detail?: unknown; status?: unknown; memoryId?: unknown; collectionId?: unknown };
        const kinds = ["context", "read", "search", "edit", "command", "thinking", "verification"];
        if (!kinds.includes(String(item.kind)) || typeof item.title !== "string" || !["complete", "failed"].includes(String(item.status))) return [];
        return [{
          kind: item.kind as "context" | "read" | "search" | "edit" | "command" | "thinking" | "verification",
          title: redactSensitiveText(item.title).slice(0, 300),
          ...(typeof item.detail === "string" ? { detail: redactSensitiveText(item.detail).slice(0, 2_000) } : {}),
          ...(typeof item.collectionId === "string" && /^[a-f0-9-]{36}$/.test(item.collectionId) ? { collectionId: item.collectionId } : {}),
          ...(typeof item.memoryId === "string" && /^[a-f0-9]{64}$/.test(item.memoryId) ? { memoryId: item.memoryId } : {}),
          status: item.status as "complete" | "failed"
        }];
      }).slice(0, 200)
    : [];
  const report = desktopReport.safeParse(record.report);
  return {
    ...(report.success ? { report: report.data } : {}),
    activityCount: boundedCount(record.activityCount),
    commandCount: boundedCount(record.commandCount),
    changeCount: boundedCount(record.changeCount),
    contextCount: boundedCount(record.contextCount),
    previewUrls,
    changes,
    commands,
    activities
  };
}
