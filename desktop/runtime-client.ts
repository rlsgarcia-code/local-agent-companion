import {modelContextWindows,modelContextWindow,type ModelContextWindows} from "@companion/client-sdk/contracts";
import {modelConfiguration} from "@companion/client-sdk/contracts";
import * as path from "node:path";
import type { AgentClient, HostResponses, HumanInputResponses } from "@companion/client-sdk";
import { COMPANION_RELEASE_PUBLIC_KEY, ensureEngine } from "@companion/client-sdk/bootstrap";
import {
  AgentError,
  DEFAULT_WEB_RESEARCH_CONFIGURATION,
  audioCapability, videoCapability, homeCapability, type HomeQuery, type HomeEdit, type MediaReply,
  engineCapabilities,
  errors,
  terminalStates,
  type EngineInfo,
  type EngineUpdateStatus,
  type ModelCatalog,
  type ModelJob,
  type ModelOptimizationProfile,
  type ModelSelectionMode,
  type OllamaRecommendationPlan,
  type OllamaRoleConfiguration,
  type Run,
  type RunState,
  type Session,
  type WebResearchConfiguration,
} from "@companion/client-sdk/contracts";
import type {
  DesktopActivity,
  DesktopState,
  DesktopMessage,
  DesktopChange,
  DesktopDockerStatus,
  DesktopExecutionStep,
  DesktopOllamaStatus,
  DesktopRuntimeRunOptions,
  DesktopRuntimeRunResult,
  PullProgress,
  WorkMemoryCorrect, WorkMemoryQuery, WorkMemoryRemove,
} from "./contracts";

import type { RunMediaConsent } from "./media-consent";

type RuntimeOptions = DesktopRuntimeRunOptions;

export class DesktopRunPaused extends Error {
  constructor(readonly state: RunState) {
    super(state === "awaiting_reconciliation"
      ? "A execução foi preservada para verificar uma operação."
      : "O pedido foi preservado. Use Retomar para continuar do ponto salvo.");
  }
}

export type RecoverableDesktopRun = {
  run: Run;
  profile: "desktop";
  threadId: string;
  assistantMessageId: string;
  request: string;
};
export type DesktopWorkspaceRunStatus = {
  busy: boolean;
  runId?: string;
  state?: RunState;
  owned?: boolean;
  threadId?: string;
};
export type DesktopRecoveryHandler = {
  callbacks: RuntimeOptions["callbacks"];
  openPreview: RuntimeOptions["openPreview"];
  browserAction?: RuntimeOptions["browserAction"];
  complete: (result: { message: DesktopMessage; changes: DesktopChange[] }) => Promise<void>;
};
export type DesktopModelConfiguration = {
  revision: number;
  provider: "ollama" | "openai";
  endpoint: string;
  credentialRef?: string;
  selectionMode: ModelSelectionMode;
  optimizationProfile: ModelOptimizationProfile;
  webResearch: WebResearchConfiguration;
  roles: OllamaRoleConfiguration;
};

export const OPENAI_CREDENTIAL_REFERENCE = "openai-platform";
type ModelSettings = Pick<DesktopState, "modelProvider" | "modelRoles" | "modelSelectionMode" | "modelOptimizationProfile" | "webResearch">;

export function desktopModelSettings(state: ModelSettings): Omit<DesktopModelConfiguration, "revision"> {
  return {
    provider: state.modelProvider,
    endpoint: state.modelProvider === "openai" ? "https://api.openai.com/v1" : "http://127.0.0.1:11434/v1",
    ...(state.modelProvider === "openai" ? { credentialRef: OPENAI_CREDENTIAL_REFERENCE } : {}),
    selectionMode: state.modelSelectionMode,
    optimizationProfile: state.modelOptimizationProfile,
    roles: state.modelRoles,
    webResearch: state.webResearch,
  };
}

export class OllamaDesktopRuntime {
  constructor(
    private readonly installation: {
      bundleDirectory: string;
      development: boolean;
      stateDirectory?: string;
      onRunState?: (state: RunState | undefined) => void;
      ensureClient?: typeof ensureEngine;
    },
  ) {}
  private homeSecret?:string;
  private environmentClients = new WeakSet<AgentClient>();
  private videoClients = new WeakSet<AgentClient>();
  private audioClients = new WeakSet<AgentClient>();
  mediaHost?: (payload:unknown, id:string, consent?:RunMediaConsent)=>Promise<MediaReply>;
  createMediaConsent?: (threadId: string) => RunMediaConsent | undefined;
  async identifyMediaApp(ticket:string, audience:string) {
    const client = await this.connect();
    return client.call<import("@companion/client-sdk/contracts").ApplicationMediaPrincipal>(
      "desktop.media.identify", {ticket, audience});
  }
  async initializeHome(secret:string) {
    const client=await this.connect();
    if(!(await client.call<{capabilities:string[]}>("engine.info")).capabilities.includes(homeCapability))return;
    return client.bindDesktopHome(secret);
  }
  activateHome(secret:string, host:NonNullable<OllamaDesktopRuntime["mediaHost"]>) {
    this.mediaHost=host;
    this.homeSecret=secret;
  }
  async personalMemory(query:HomeQuery){return (await this.connect()).personalMemory(query)}
  async editPersonalMemory(input:HomeEdit){return (await this.connect()).editPersonalMemory(input)}
  private client?: AgentClient;
  private readonly clients = new Map<string, Promise<AgentClient>>();
  private active?: { id: string; client: AgentClient };
  private detached = false;
  private preparing = false;
  private cancelRequested = false;
  private currentState?: RunState;
  private downloadJob?: string;
  private recommendationJob?: string;
  private updateDeferred = false;
  get state(): RunState | undefined { return this.currentState; }
  private setState(state: RunState | undefined): void {
    if (this.currentState === state) return;
    this.currentState = state;
    this.installation.onRunState?.(state);
  }
  get running(): boolean {
    return this.preparing || Boolean(this.active);
  }
  async gameStudioConnection(thread:{id:string;title:string;messages:unknown[]},workspace:string){
    const client=await this.connect(workspace),key=`desktop:${thread.id}`;
    const session=(await client.call<Session[]>("sessions.list")).find((session)=>session.importedFrom===key)??await client.importSession(key,{thread});
    return {client,session,reconnect:()=>this.connect(workspace)};
  }
  private async connect(workspace = "", activation: "idle" | "stop-managed" | "defer" = "idle"): Promise<AgentClient> {
    const requestedActivation = activation === "idle" && this.updateDeferred ? "defer" : activation;
    if (activation !== "idle") this.clients.delete(workspace);
    let pending = this.clients.get(workspace);
    if (pending) {
      const existing = await pending;
      if (!existing.connected && this.clients.get(workspace) === pending) this.clients.delete(workspace);
      pending = this.clients.get(workspace);
    }
    if (!pending) {
      pending = this.connectRegisteredClient(workspace, requestedActivation);
      this.clients.set(workspace, pending);
      const opened = pending;
      void opened.catch(() => {
        if (this.clients.get(workspace) === opened) this.clients.delete(workspace);
      });
    }
    const client = await pending;
    if (!client.connected) {
      if (this.clients.get(workspace) === pending) this.clients.delete(workspace);
      throw new AgentError(errors.unavailable, "A conexão com o motor local foi interrompida.");
    }
    this.client = client;
    return client;
  }
  private async connectRegisteredClient(workspace: string, activation: "idle" | "stop-managed" | "defer"): Promise<AgentClient> {
    try {
      const client = await this.provision(workspace, activation, ["ollama", "openai"]);
      await this.assertSdkCompatibility(client);
      return client;
    } catch (error) {
      if (!(error instanceof AgentError) || error.code !== errors.forbidden) throw error;
      // Engines predating hosted-provider support cannot authenticate the new
      // Mac registration, so they cannot report or activate their prepared
      // update. A previously enrolled Ollama-only Mac identity may perform
      // that lifecycle transition, but it never gains OpenAI authority.
      const compatibilityClient = await this.provision(workspace, activation, ["ollama"]);
      compatibilityClient.close();
      const client = await this.provision(workspace, activation, ["ollama", "openai"]);
      await this.assertSdkCompatibility(client);
      return client;
    }
  }
  private async assertSdkCompatibility(client: AgentClient): Promise<EngineInfo> {
    const info = await client.engineInfo();
    if (new Set<string>(info.capabilities).has("environments-v1")) this.environmentClients.add(client);
    if (new Set<string>(info.capabilities).has(videoCapability)) this.videoClients.add(client);
    if (new Set<string>(info.capabilities).has(audioCapability)) this.audioClients.add(client);
    if (this.homeSecret && new Set<string>(info.capabilities).has(homeCapability)) await client.bindDesktopHome(this.homeSecret);
    const missing = engineCapabilities.filter((capability) => !info.capabilities.includes(capability));
    if (missing.length) {
      client.close();
      throw new Error(`O aplicativo Mac requer uma atualização do Companion (${missing.join(", ")}).`);
    }
    return info;
  }
  private provision(
    workspace: string,
    activation: "idle" | "stop-managed" | "defer",
    providers: Array<"ollama" | "openai">,
  ): Promise<AgentClient> {
    const { ensureClient, ...installation } = this.installation;
    return (ensureClient ?? ensureEngine)({
      ...installation,
      product: "companion-mac",
      profile: "default",
      workspace,
      providers,
      hostTools: [],
      activation,
      publicKey: installation.development ? undefined : COMPANION_RELEASE_PUBLIC_KEY,
    });
  }
  async activatePreparedUpdate(workspace = ""): Promise<void> {
    this.updateDeferred = false;
    const client = await this.connect(workspace, "stop-managed");
    if (!client.connected) throw new Error("The updated Companion engine did not reconnect.");
  }
  async deferPreparedUpdate(workspace = ""): Promise<void> {
    this.updateDeferred = true;
    try {
      const client = await this.connect(workspace, "defer");
      if (!client.connected) throw new Error("The active Companion engine did not reconnect.");
    } catch (error) {
      this.updateDeferred = false;
      throw error;
    }
  }
  async engineStatus(): Promise<EngineUpdateStatus & { version: string; environmentsEnabled:boolean }> {
    const client = await this.connect();
    const [info, status] = await Promise.all([
      client.engineInfo(),
      client.call<EngineUpdateStatus>("engine.updateStatus"),
    ]);
    return { ...status, version: info.version, environmentsEnabled:new Set<string>(info.capabilities).has("environments-v1") };
  }
  async creation(workspace:string,input:import("@companion/client-sdk/desktop").CreationCommand,bytes?:Uint8Array) {
    const client=await this.connect(workspace);
    if((input.action==="import" || input.action==="finish-send") && bytes){
      const transfer=await client.upload("creation:"+crypto.randomUUID(),bytes,"application/octet-stream");
      input={...input,transferId:transfer.id};
    }
    return client.creation(input);
  }
  async workspaceMemory(workspace: string, method: "list" | "get" | "delete" | "clear", input: unknown) {
    return (await this.connect(workspace)).call(`workspace.memory.${method}`, input);
  }
  async workMemory(workspace: string) {
    const client = await this.connect(workspace);
    const requireProcedures = async () => {
      if (!(await client.call<{ capabilities: string[] }>("engine.info")).capabilities.includes("workspace-validation-procedures-v1"))
        throw Error("Atualize o motor para gerenciar procedimentos de validação.");
    };
    return {
      overview: (query: WorkMemoryQuery) => client.workMemoryOverview(query),
      list: async (query: WorkMemoryQuery) => {
        if (query.procedures) await requireProcedures();
        return client.workMemoryList(query);
      },
      get: (id: string) => client.workMemoryGet(id),
      correct: async (input: WorkMemoryCorrect) => {
        if (input.disabled !== undefined) await requireProcedures();
        return client.workMemoryCorrect(input);
      },
      remove: (input: WorkMemoryRemove) => client.workMemoryRemove(input),
    };
  }
  async workspaceStatus(workspace = ""): Promise<DesktopWorkspaceRunStatus> {
    const client = await this.connect(workspace);
    const status = await client.call<DesktopWorkspaceRunStatus>("workspace.status");
    if (!status.busy || !status.runId) return status;
    try {
      const description = await client.call<RecoverableDesktopRun | { profile: "generic" }>("runs.describe", { id: status.runId });
      return description.profile === "desktop"
        ? { ...status, owned: true, threadId: description.threadId }
        : { ...status, owned: false };
    } catch (error) {
      if (error instanceof AgentError && error.code === errors.missing)
        return { ...status, owned: false };
      throw error;
    }
  }
  async cancelWorkspaceRun(workspace = "", expectedRunId?: string): Promise<Run | undefined> {
    const status = await this.workspaceStatus(workspace);
    if (!status.busy || (expectedRunId && status.runId !== expectedRunId)) return undefined;
    if (!status.owned || !status.runId)
      throw new Error("A execução pertence a outro cliente. Finalize-a no aplicativo que a iniciou.");
    const client = await this.connect(workspace);
    if (status.state === "awaiting_reconciliation")
      return client.call("runs.cancelUnknown", { id: status.runId });
    await client.call("runs.cancel", { id: status.runId });
    let current = await client.call<Run>("runs.get", { id: status.runId });
    for (let attempt = 0; attempt < 100 && !terminalStates.has(current.state); attempt++) {
      if (current.state === "awaiting_reconciliation")
        return client.call("runs.cancelUnknown", { id: status.runId });
      await new Promise((resolve) => setTimeout(resolve, 25));
      current = await client.call("runs.get", { id: status.runId });
    }
    return current;
  }
  async restartEngine(workspace = ""): Promise<void> {
    const client = await this.connect(workspace);
    const status = await client.call<EngineUpdateStatus>("engine.updateStatus");
    if (status.blockers.activeRuns || status.blockers.modelOperations || status.blockers.desktopResources || status.blockers.gameOperations || status.blockers.toolInspections)
      throw new Error("Finalize execuções, operações de modelo e trabalhos do aplicativo antes de reiniciar o motor.");
    const result = await client.call<{ accepted: boolean; reason?: string }>("engine.stopManagedResourcesForUpdate");
    if (!result.accepted) throw new Error(result.reason ?? "O motor ainda possui trabalho protegido.");
    for (let wait = 0; wait < 100 && client.connected; wait++) await new Promise((resolve) => setTimeout(resolve, 50));
    if (client.connected) throw new Error("O motor não encerrou no tempo esperado.");
    for (const pending of this.clients.values()) void pending.then((value) => value.close(), () => undefined);
    this.clients.clear();
    await this.connect(workspace);
  }
  cancel(): void {
    if (this.running) this.cancelRequested = true;
    void this.active?.client.call("runs.cancel", { id: this.active.id });
  }
  cancelDownload(): void {
    void this.connect().then(async (client) => {
      const id = this.downloadJob ?? (await client.call<ModelJob[]>("models.jobs")).find((job) => job.kind === "download" && ["running", "cancelling"].includes(job.state))?.id;
      if (id) await client.call("models.cancel", { id });
    });
  }
  dispose(): void {
    this.detached = true;
    for (const client of this.clients.values())
      void client.then((c) => c.close(), () => {});
    this.clients.clear();
  }
  async ollamaStatus(): Promise<DesktopOllamaStatus> {
    return (await this.connect()).call("models.list");
  }
  async modelContextWindows():Promise<ModelContextWindows|undefined>{
    const client=await this.connect();const info=await client.call<{capabilities:string[]}>("engine.info");if(!info.capabilities.includes("model-context-window-v1"))return undefined;
    const saved=await client.call("models.configuration");return modelContextWindows.parse(saved?modelConfiguration.parse(saved).contextWindows??{}:{});
  }
  async configureModelContextWindow(alias:string,tokens:number|null):Promise<void>{
    const client=await this.connect();const info=await client.call<{capabilities:string[]}>("engine.info");if(!info.capabilities.includes("model-context-window-v1"))throw Error("Atualize o motor para configurar a janela de contexto.");
    const saved=modelConfiguration.parse(await client.call("models.configuration"));const windows={...(saved.contextWindows??{})};if(tokens===null)delete windows[alias];else windows[alias]=modelContextWindow.parse(tokens);
    await client.call("models.configure",{...saved,contextWindows:modelContextWindows.parse(windows)});
  }
  async configureModelRoles(roles: OllamaRoleConfiguration): Promise<void> {
    const client = await this.connect();
    const previous = await client.call<DesktopModelConfiguration | null>("models.configuration");
    await client.call("models.configure", previous
      ? { ...previous, roles }
      : { revision: 0, provider: "ollama", endpoint: "http://127.0.0.1:11434/v1", selectionMode: "custom", optimizationProfile: "balanced", webResearch: DEFAULT_WEB_RESEARCH_CONFIGURATION, roles });
  }
  async modelConfiguration(initial: ModelSettings): Promise<DesktopModelConfiguration | undefined> {
    const client = await this.connect();
    const saved = await client.call<DesktopModelConfiguration | null>("models.configuration");
    if (saved) return saved;
    if (!initial.modelRoles.executor) return undefined;
    return client.call<DesktopModelConfiguration>("models.configure", {
      revision: 0, ...desktopModelSettings(initial),
    });
  }
  async configureModels(input: Omit<DesktopModelConfiguration, "revision">): Promise<DesktopModelConfiguration> {
    const client = await this.connect();
    const previous = await client.call<DesktopModelConfiguration | null>("models.configuration");
    return client.call("models.configure", { ...input, revision: previous?.revision ?? 0 });
  }
  async leaseCredential(reference: string, value: string, workspace = ""): Promise<void> {
    await (await this.connect(workspace)).call("credentials.lease", { reference, value });
  }
  async delegateCredential(targetClientId: string, reference: string, value: string, workspace = ""): Promise<void> {
    await (await this.connect(workspace)).call("credentials.delegate", { targetClientId, reference, value });
  }
  async modelCatalog(provider: { kind: "ollama" | "openai"; endpoint: string; roles: OllamaRoleConfiguration; credentialRef?: string; authHeader: "authorization" }): Promise<ModelCatalog> {
    return (await this.connect()).modelCatalog(provider);
  }
  async recommendModels(input: { advisorModel?: string; publicCatalog?: unknown; installedDockerImages: string[]; optimizationProfile?: ModelOptimizationProfile }, signal: AbortSignal): Promise<OllamaRecommendationPlan> {
    signal.throwIfAborted(); const client = await this.connect();
    const job = await client.call<ModelJob>("models.recommend", { ...input, key: crypto.randomUUID() });
    this.recommendationJob = job.id;
    const abort = () => { void this.connect().then((c) => c.call("models.cancel", { id: job.id })); };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    try { return (await this.observeModelJob(job.id)).result as OllamaRecommendationPlan; }
    finally { signal.removeEventListener("abort", abort); this.recommendationJob = undefined; }
  }
  async cancelRecommendation(): Promise<void> {
    const client = await this.connect();
    const id = this.recommendationJob ?? (await client.call<ModelJob[]>("models.jobs")).find((job) => job.kind === "recommendation" && ["running", "cancelling"].includes(job.state))?.id;
    if (id) await client.call("models.cancel", { id });
  }
  async recoverModelJobs(progress: (value: PullProgress) => void, recommendation: (value: OllamaRecommendationPlan) => Promise<void>): Promise<void> {
    const jobs = await (await this.connect()).call<ModelJob[]>("models.jobs");
    const latest = jobs.find((job) => job.kind === "recommendation");
    await Promise.all(jobs.filter((job) => ["running", "cancelling"].includes(job.state) || job.id === latest?.id && job.state === "completed").map(async (job) => {
      if (job.kind === "download") this.downloadJob = job.id;
      else this.recommendationJob = job.id;
      try {
        const result = await this.observeModelJob(job.id, job.kind === "download" ? progress : undefined);
        if (job.kind === "recommendation") await recommendation(result.result as OllamaRecommendationPlan);
      } finally {
        if (job.kind === "download") this.downloadJob = undefined; else this.recommendationJob = undefined;
      }
    }));
  }
  private async observeModelJob(id: string, progress?: (value: PullProgress) => void): Promise<ModelJob> {
    let previous = "";
    while (!this.detached) {
      const client = await this.connect();
      const job = await client.call<ModelJob>("models.job", { id });
      const serialized = JSON.stringify(job.progress);
      if (job.progress && serialized !== previous) { progress?.(job.progress); previous = serialized; }
      if (job.state === "completed") return job;
      if (["failed", "cancelled", "interrupted"].includes(job.state)) throw new Error(job.error || `Model job ${job.state}.`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error("Interface closed; the model job remains with the engine.");
  }
  async dockerStatus(): Promise<DesktopDockerStatus> {
    return (await this.connect()).call("desktop.dockerStatus");
  }
  async prepareDockerImage(image: string): Promise<void> {
    await (await this.connect()).call("desktop.prepareDockerImage", { image }, 910_000);
  }
  async configureDockerSandbox(enabled: boolean): Promise<void> {
    await (await this.connect()).call("desktop.configureDocker", { enabled });
  }
  async invokeAdvisor(
    model: string,
    prompt: string,
    signal: AbortSignal,
  ): Promise<string> {
    signal.throwIfAborted();
    const client = await this.connect();
    const abort = () => {
      void client.call("desktop.cancelAdvisor");
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      signal.throwIfAborted();
      return await client.call("desktop.advisor", { model, prompt }, 610_000);
    } finally {
      signal.removeEventListener("abort", abort);
    }
  }
  async pullModel(
    model: string,
    onProgress: (progress: PullProgress) => void,
  ): Promise<void> {
    const client = await this.connect();
    const job = await client.call<ModelJob>("models.download", { model, key: crypto.randomUUID() });
    this.downloadJob = job.id;
    try { await this.observeModelJob(job.id, onProgress); }
    finally { this.downloadJob = undefined; }
  }
  async run(options: DesktopRuntimeRunOptions): Promise<DesktopRuntimeRunResult> {
    if (this.running) throw new Error("A run is already active.");
    this.preparing = true;
    this.cancelRequested = false;
    try {
      let client = await this.connect(options.workspacePath);
      const key = `desktop:${options.thread.id}`;
      const existing = (await client.call<Session[]>("sessions.list")).find(
        (session) => session.importedFrom === key,
      );
      const session =
        existing ??
        (await client.importSession(key, { thread: options.thread }));
      const { callbacks, openPreview, browserAction, browserHost: _browserHost, execution: _execution, ...provided } = options;
      if(!this.environmentClients.has(client)){
        if(provided.environment && provided.environment!=="assistant")
          throw Error("Atualize o motor para continuar neste ambiente.");
        delete provided.environment;
      }
      const spec = { ...provided,
        ...(this.mediaHost && this.audioClients.has(client) ? { authorizedAudio: true as const } : {}),
        ...(this.mediaHost && this.videoClients.has(client) ? { authorizedVideo: true as const } : {}),
        workspacePath: client.options.credential.registration.workspace };
      if (this.cancelRequested) throw new Error("Run cancelled before admission.");
      let run: Run | undefined;
      for (let attempt = 0; !run; attempt++) {
        try { run = await client.startRun(session.id, options.assistantMessageId, spec, "desktop"); }
        catch (error) {
          if (error instanceof AgentError && error.code !== errors.unavailable || attempt >= 2 || this.detached) throw error;
          // Lost acknowledgements retry the exact admission key, never a new run.
          client = await this.connect(options.workspacePath);
        }
      }
      this.active = { id: run.id, client };
      if (this.cancelRequested) await client.call("runs.cancel", { id: run.id });
      const result = await this.observe(client, run, session.id, options.thread.id, callbacks, openPreview, browserAction);
      if (["awaiting_host", "awaiting_credentials", "awaiting_reconciliation"].includes(result.state))
        throw new DesktopRunPaused(result.state);
      if (result.state !== "completed" && !(result.state === "failed" && (result.result as { message?: unknown } | undefined)?.message))
        throw new Error(result.error || "Execution did not complete.");
      return result.result as {
        message: DesktopMessage;
        changes: DesktopChange[];
      };
    } finally {
      this.preparing = false;
      this.active = undefined;
      this.setState(undefined);
    }
  }
  private observe(
    client: AgentClient, run: Run, sessionId: string, threadId: string,
    callbacks: RuntimeOptions["callbacks"], openPreview: RuntimeOptions["openPreview"], browserAction?: RuntimeOptions["browserAction"],
  ): Promise<Run> {
    this.setState(run.state);
    const consent = this.createMediaConsent?.(threadId);
    return this.observeWithReconnect(client, run, sessionId, callbacks, openPreview, browserAction, consent)
      .finally(() => consent?.close());
  }
  private async observeWithReconnect(
    client: AgentClient, run: Run, sessionId: string,
    callbacks: RuntimeOptions["callbacks"], openPreview: RuntimeOptions["openPreview"], browserAction?: RuntimeOptions["browserAction"],
    consent?: RunMediaConsent,
  ): Promise<Run> {
    let cursor = 0;
    const hostResponses: HostResponses = new Map();
    const humanInputResponses: HumanInputResponses = new Map();
    let reconnect = false;
    for (let attempt = 0; ; attempt++) {
      try {
        if (reconnect) {
          client = await this.connect(client.options.credential.registration.workspace);
          this.active = { id: run.id, client };
          const current = await client.call<Run>("runs.get", { id: run.id });
          if (current.waitingFor === "desktop-reconnect") return current;
          if (current.state === "awaiting_host" || current.state === "awaiting_approval")
            await client.call("runs.resume", { id: run.id });
        }
        return await client.waitForRun(
      run.id,
      sessionId,
        (event) => {
          const data = event.data as {
            messageId: string;
            delta: string;
            step: DesktopExecutionStep;
          };
          if (event.type === "run.state") this.setState((event.data as { state: RunState }).state);
          if (event.type === "desktop.delta")
            callbacks.delta(data.messageId, data.delta);
          else if (event.type === "desktop.reset")
            callbacks.reset(data.messageId);
          else if (event.type === "desktop.step")
            callbacks.step(data.messageId, data.step);
          else if (event.type === "desktop.activity")
            callbacks.activity(event.data as DesktopActivity);
        },
        async (request) => {
          if (request.kind === "approval") {
            const approval = { ...(request.payload as Parameters<typeof callbacks.approval>[0]), id: request.id };
            if (consent?.coversReview(approval)) return true;
            return callbacks.approval(approval);
          }
          const preview = request.payload as { operation: string; url: string };
          if(preview.operation==="media" && this.mediaHost)
            return this.mediaHost(request.payload,request.id,consent);
          if (preview.operation === "preview") {
            try {
              await openPreview(preview.url);
              return { opened: true };
            } catch (error) {
              return { opened: false, message: error instanceof Error ? error.message.slice(0, 500) : "Não foi possível abrir o preview." };
            }
          }
          if (preview.operation === "browser") {
            const { action } = request.payload as { action: Parameters<NonNullable<RuntimeOptions["browserAction"]>>[0] };
            if (!browserAction)
              return { kind: "browser-host-error", message: "O controle do navegador não está disponível nesta execução." };
            try { return await browserAction(action); }
            catch (error) {
              if (["fill", "select", "click"].includes(action.action)) throw error;
              return { kind: "browser-host-error", message: error instanceof Error ? error.message.slice(0, 500) : "A ação do navegador falhou." };
            }
          }
          throw new Error("Unknown desktop host request.");
        },
        undefined,
        { cursor, onCursor: (value) => { cursor = value; }, hostResponses, humanInputResponses,
          ...(callbacks.humanInput ? { humanInput: callbacks.humanInput } : {}), onState: (state) => this.setState(state),
          returnOnReconciliation: true, returnOnCredentials: true },
      );
      } catch (error) {
        const disconnected = !client.connected || error instanceof AgentError && error.code === errors.unavailable;
        if (this.detached || !disconnected) throw error;
        if (attempt >= 2) throw new DesktopRunPaused("awaiting_host");
        this.setState("awaiting_host");
        reconnect = true;
      }
    }
  }

  async recover(
    workspace: string,
    handler: (run: RecoverableDesktopRun) => DesktopRecoveryHandler | undefined,
    resumeRunId?: string,
  ): Promise<void> {
    if (this.running) return;
    this.preparing = true;
    try {
      const client = await this.connect(workspace);
      const sessions = await client.call<Session[]>("sessions.list");
      for (const session of sessions) {
        const runs = await client.call<Run[]>("runs.list", { sessionId: session.id });
        for (const run of [...runs].reverse()) {
          if (this.detached) return;
          // An unknown effect requires an explicit user decision. Merely
          // reopening the app must not invent a result or overwrite the local
          // projection with another generic failure.
          if (run.state === "awaiting_reconciliation" ||
            (run.waitingFor === "desktop-reconnect" || run.state === "awaiting_credentials") && run.id !== resumeRunId) continue;
          const description = await client.call<RecoverableDesktopRun | { profile: "generic" }>("runs.describe", { id: run.id });
          if (description.profile !== "desktop") continue;
          const projection = handler(description);
          if (!projection) continue;
          this.active = { id: run.id, client };
          if (run.state === "awaiting_host" || run.state === "awaiting_approval" || run.state === "awaiting_credentials")
            await client.call("runs.resume", { id: run.id });
          const result = await this.observe(client, run, session.id, description.threadId, projection.callbacks, projection.openPreview, projection.browserAction);
          if (result.state === "completed" || result.state === "failed" && (result.result as { message?: unknown } | undefined)?.message)
            await projection.complete(result.result as { message: DesktopMessage; changes: DesktopChange[] });
          else if (terminalStates.has(result.state)) await projection.complete({ message: {
            id: description.assistantMessageId, role: "assistant", text: result.error || "A execução foi interrompida.",
            createdAt: result.updatedAt, status: "failed",
          }, changes: [] });
          this.active = undefined;
        }
      }
    } finally {
      this.preparing = false;
      this.active = undefined;
      this.setState(undefined);
    }
  }
}
