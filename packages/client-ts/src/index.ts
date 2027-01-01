import { X509Certificate } from "node:crypto";
import { connect, type TLSSocket } from "node:tls";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  AgentError,
  errors,
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  terminalStates,
  installedToolInspection,
  type ClientCredential,
  type ModelAssistance,
  type ModelAssistanceResult,
  type ModelCatalog,
  type ModelConfiguration,
  type ProviderSpec,
  type EngineEvent,
  type EngineInfo,
  type RpcResponse,
  type Run,
  type Session,
  type SessionSnapshot,
  type RunState,
  type HumanInputResponse,
  type PendingHumanInput,
} from "../../contracts/src/index";
import { MAX_TRANSFER_BYTES, TRANSFER_CHUNK_BYTES, type Transfer } from "../../contracts/src/transfers";
import { contentHash } from "../../contracts/src/identity";
import type { ApplicationDecision, DecisionWrite, Handoff, HandoffOffer, HandoffResult } from "../../contracts/src/application";
import type { WorkMemoryCorrect, WorkMemoryNode, WorkMemoryOverview, WorkMemoryPage, WorkMemoryQuery, WorkMemoryRemove } from "../../contracts/src/work-memory";
import { gameProjectArchive, gameMutationInspection, type GameMutationInspection, type GameDocument, type GameFile, type GameProject,
  type GameRevision, type GameProjectArchive, type GameProjectSnapshot, type GameProjectEvent, type LegacyGameDesignConversion } from "../../contracts/src/games";
import type { GameArtifact, GameProductionJob, GameProductionCapabilities, GameQualityAssessment, GameValidationReport } from "../../contracts/src/game-production";
import { gamePlaytestStudy, gamePlaytestResponse, gamePlaytestSnapshot, gamePlaytestPage, gamePlaytestInspection, gamePlaytestExport,gamePlaytestCorrections,
  type GamePlaytestCorrect,type GamePlaytestCorrections,
  type GamePlaytestInspection, type GamePlaytestExport, type GamePlaytestCreate, type GamePlaytestRecord, type GamePlaytestWithdraw,
  type GamePlaytestStudy, type GamePlaytestResponse, type GamePlaytestSnapshot, type GamePlaytestSummary } from "../../contracts/src/game-playtests";
import {gameAssetProcessRequest,gameAssetRequestInspection,type GameAssetSpec,type GameAssetResult} from "../../contracts/src/game-assets";
import {gameLibraryPage,type GameLibraryQuery} from "../../contracts/src/game-library";
import type { GameWorkflow, GameWorkflowSnapshot, GameWorkflowEvent } from "../../contracts/src/game-workflow";
import {gameRevisionCompare,gameRevisionComparison,type GameRevisionComparison} from "../../contracts/src/game-comparison";
import {gameFileCompare,gameFileComparison,type GameFileComparison} from "../../contracts/src/game-file-comparison";
import type { InferenceBudgetSnapshot } from "../../contracts/src/inference-budget";
export * from "./application-media";
export { CompanionInterfaceBroker, interfaceBrokerDescriptorPath, type InterfaceModelConfiguration } from "./interface-broker";

export type HostResponses = Map<string, { signature: string; response: Promise<unknown> }>;
export type HumanInputResponses = Map<string, { signature: string; response: Promise<HumanInputResponse> }>;

export type ConnectionOptions = {
  address: string;
  certificate: string;
  credential: ClientCredential;
  timeout?: number;
};
export class AgentClient {
  private socket?: TLSSocket;
  private readonly pending = new Map<
    string,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();
  private buffer = Buffer.alloc(0);
  constructor(readonly options: ConnectionOptions) {}
  get connected(): boolean {
    return Boolean(this.socket && !this.socket.destroyed);
  }
  /** The service derives the product and profile from this authenticated connection. */
  applicationMediaTicket(audience: string): Promise<{ticket: string}> {
    return this.call("app.media.ticket", {audience});
  }

  async connect(): Promise<void> {
    if (this.socket && !this.socket.destroyed) return;
    const expected = new X509Certificate(this.options.certificate)
      .fingerprint256;
    const socket = connect({
      path: this.options.address,
      minVersion: "TLSv1.3",
      rejectUnauthorized: false,
    });
    this.socket = socket;
    socket.on("error", (error) => this.rejectAll(error));
    socket.on("close", () =>
      this.rejectAll(
        new AgentError(
          -32011,
          "Local engine connection closed. Reconnect to resume.",
        ),
      ),
    );
    socket.on("data", (chunk) => this.receive(chunk));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error("Local engine TLS handshake timed out."));
      }, this.options.timeout ?? 10000);
      socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      socket.once("secureConnect", () => {
        clearTimeout(timer);
        if (socket.getPeerCertificate().fingerprint256 !== expected) {
          socket.destroy();
          reject(
            new Error(
              "Local engine certificate changed. Repair the trusted bootstrap before reconnecting.",
            ),
          );
          return;
        }
        resolve();
      });
    });
    // No credential is sent until the exact bootstrap certificate is verified.
    await this.call("authenticate", {
      id: this.options.credential.registration.id,
      token: this.options.credential.token,
      protocol: PROTOCOL_VERSION,
    });
  }
  call<T = unknown>(
    method: string,
    params: unknown = {},
    timeout?: number,
  ): Promise<T> {
    if (!this.socket || this.socket.destroyed)
      return Promise.reject(
        new AgentError(-32011, "Local engine is unavailable."),
      );
    const id = randomUUID(),
      frame = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
    if (Buffer.byteLength(frame) > MAX_FRAME_BYTES)
      return Promise.reject(
        new Error("Agent API request exceeds the frame limit."),
      );
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pending.delete(id);
          reject(new Error(`Agent API timeout: ${method}`));
        },
        timeout ?? this.options.timeout ?? 30000,
      );
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer,
      });
      this.socket!.write(frame);
    });
  }
  async assistModel(request: ModelAssistance): Promise<ModelAssistanceResult> {
    const bytes = Buffer.from(JSON.stringify(request));
    const params = bytes.length > MAX_FRAME_BYTES - 2048
      ? {transferId:(await this.upload(`model-assistance:${randomUUID()}`,bytes,"application/json")).id}
      : request;
    return this.call<ModelAssistanceResult>("models.assist",params,100_000);
  }
  bindDesktopHome(secret:string):Promise<{pending:string[]}> {
    return this.call("desktop.home.bind",{secret});
  }
  personalMemory(query:import("../../contracts/src/home").HomeQuery):Promise<import("../../contracts/src/home").HomePage>{
    return this.call("desktop.home.query",query);
  }
  editPersonalMemory(input:import("../../contracts/src/home").HomeEdit):Promise<{ok:boolean}>{
    return this.call("desktop.home.edit",input);
  }
  recordDecision(input: DecisionWrite): Promise<ApplicationDecision> {
    return this.call("app.decisions.put", input);
  }
  decisionContext(path: string[]): Promise<ApplicationDecision[]> {
    return this.call("app.decisions.context", { path });
  }
  decisionHistory(path: string[], topic: string): Promise<ApplicationDecision[]> {
    return this.call("app.decisions.history", { path, topic });
  }
  offerHandoff(input: HandoffOffer): Promise<Handoff> {
    return this.call("app.handoff.offer", input);
  }
  readHandoff(id: string): Promise<Handoff> {
    return this.call("app.handoff.read", { id });
  }
  finishHandoff(id: string, result: HandoffResult): Promise<Handoff> {
    return this.call("app.handoff.finish", { id, result });
  }
  revokeHandoff(id: string): Promise<{ revoked: true }> {
    return this.call("app.handoff.revoke", { id });
  }
  workMemoryOverview(query: WorkMemoryQuery = {}): Promise<WorkMemoryOverview> {
    return this.call("workspace.workMemory.overview", query);
  }
  workMemoryList(query: WorkMemoryQuery): Promise<WorkMemoryPage> {
    return this.call("workspace.workMemory.list", query);
  }
  workMemoryGet(id: string): Promise<WorkMemoryNode | null> {
    return this.call("workspace.workMemory.get", { id });
  }
  workMemoryCorrect(input: WorkMemoryCorrect): Promise<WorkMemoryNode> {
    return this.call("workspace.workMemory.correct", input);
  }
  workMemoryRemove(input: WorkMemoryRemove): Promise<{ deleted: number }> {
    return this.call("workspace.workMemory.remove", input);
  }
  async desktopEnvironments(): Promise<readonly string[]> {
    const info = await this.engineInfo();
    return new Set<string>(info.capabilities).has("environments-v1")
      ? info.environments?.filter(entry=>entry.available).map(entry=>entry.id) ?? [] : [];
  }
  engineInfo(): Promise<EngineInfo> {
    return this.call("engine.info");
  }
  modelConfiguration(): Promise<ModelConfiguration | null> {
    return this.call("models.configuration");
  }
  configureModels(configuration: ModelConfiguration): Promise<ModelConfiguration> {
    return this.call("models.configure", configuration);
  }
  modelCatalog(provider: ProviderSpec): Promise<ModelCatalog> {
    return this.call("models.catalog", { provider });
  }
  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    let index: number;
    while ((index = this.buffer.indexOf(10)) !== -1) {
      if (index + 1 > MAX_FRAME_BYTES) { this.socket?.destroy(); return; }
      const frame = this.buffer.subarray(0, index);
      this.buffer = this.buffer.subarray(index + 1);
      try {
        const response = JSON.parse(frame.toString("utf8")) as RpcResponse;
        const wait = this.pending.get(String(response.id));
        if (!wait) continue;
        clearTimeout(wait.timer);
        this.pending.delete(String(response.id));
        if (response.error)
          wait.reject(
            new AgentError(
              response.error.code,
              response.error.message,
              response.error.data,
            ),
          );
        else wait.resolve(response.result);
      } catch {
        this.socket?.destroy();
      }
    }
    if (this.buffer.length > MAX_FRAME_BYTES) this.socket?.destroy();
  }
  private rejectAll(error: Error): void {
    for (const wait of this.pending.values()) {
      clearTimeout(wait.timer);
      wait.reject(error);
    }
    this.pending.clear();
  }
  async creation(command:import("../../contracts/src/creation").CreationCommand) {
    return this.call("workspace.creation",command);
  }

  async upload(key: string, content: Uint8Array, mime: Transfer["mime"]): Promise<Transfer> {
    const data = Buffer.from(content);
    if (data.length > MAX_TRANSFER_BYTES) throw new Error("Attachment exceeds the negotiated transfer limit. The source was preserved.");
    const transfer = await this.call<Transfer>("transfers.begin", {
      key, size: data.length, sha256: createHash("sha256").update(data).digest("hex"), mime,
    });
    let cursor = transfer.received;
    while (cursor < data.length) {
      const end = Math.min(cursor + TRANSFER_CHUNK_BYTES, data.length);
      const next = await this.call<Transfer>("transfers.append", {
        id: transfer.id, offset: cursor, data: data.subarray(cursor, end).toString("base64"),
      });
      if (next.received < end || next.received > data.length) throw new Error("Invalid upload acknowledgement.");
      cursor = next.received;
    }
    return this.call("transfers.commit", { id: transfer.id });
  }
  async download(id: string): Promise<Buffer> {
    const transfer = await this.call<Transfer>("transfers.get", { id });
    if (!transfer.committed || transfer.size > MAX_TRANSFER_BYTES || transfer.size < 0)
      throw new Error("Invalid attachment metadata.");
    const parts: Buffer[] = [];
    let cursor = 0;
    while (cursor < transfer.size) {
      const part = await this.call<{ data: string; nextOffset: number }>("transfers.read", { id, offset: cursor });
      const data = Buffer.from(part.data, "base64");
      if (!data.length || data.length > TRANSFER_CHUNK_BYTES || part.nextOffset !== cursor + data.length || part.nextOffset > transfer.size)
        throw new Error("Invalid attachment chunk.");
      parts.push(data);
      cursor = part.nextOffset;
    }
    const data = Buffer.concat(parts);
    if (createHash("sha256").update(data).digest("hex") !== transfer.sha256)
      throw new Error("Downloaded attachment SHA-256 mismatch.");
    return data;
  }
  async importSession(key: string, domain: unknown): Promise<Session> {
    const data = Buffer.from(JSON.stringify(domain));
    const digest = createHash("sha256").update(data).digest("hex");
    const transfer = await this.upload(`import:${digest}`, data, "application/json");
    return this.call("sessions.import", { key, transferId: transfer.id });
  }
  private async gameRequest<T>(method: string, request: unknown): Promise<T> {
    const data = Buffer.from(JSON.stringify(request));
    if (data.length < 512 * 1024) return this.call<T>(method, request);
    const transfer = await this.upload(`game-request:${createHash("sha256").update(data).digest("hex")}`, data, "application/json");
    return this.call<T>(method, { requestTransferId: transfer.id });
  }
  async createGameProject(requestId: string, document: GameDocument): Promise<GameProject> {
    return this.gameRequest("games.projects.create", { requestId, document });
  }
  async gameProductionCapabilities(): Promise<GameProductionCapabilities> { return this.call("games.production.capabilities", {}); }
  getInferenceBudgets(sessionId: string): Promise<InferenceBudgetSnapshot> {
    return this.call("inference.budgets.get", { sessionId });
  }
  async getGameWorkflow(projectId: string): Promise<GameWorkflowSnapshot> {
    const transfer = await this.call<Transfer>("games.workflows.get", { projectId }); return JSON.parse((await this.download(transfer.id)).toString("utf8"));
  }
  async advanceGameStage(requestId: string, projectId: string, expectedVersion: number, expectedRevision: number): Promise<GameWorkflow> {
    return this.call("games.workflows.advance", { requestId, projectId, expectedVersion, expectedRevision });
  }
  async continueGameProduction(requestId: string, projectId: string, expectedVersion: number, expectedRevision: number): Promise<GameWorkflow> {
    return this.call("games.workflows.continue", { requestId, projectId, expectedVersion, expectedRevision });
  }
  async reopenGameProduction(requestId: string, projectId: string, expectedVersion: number, expectedRevision: number): Promise<GameWorkflow> {
    return this.call("games.workflows.reopen", { requestId, projectId, expectedVersion, expectedRevision });
  }
  async readGameWorkflowEvents(projectId: string, cursor = 0, limit = 30, until?: number): Promise<{ events: GameWorkflowEvent[]; cursor: number; hasMore: boolean }> {
    const transfer = await this.call<Transfer>("games.workflows.events", { projectId, cursor, limit, ...(until === undefined ? {} : { until }) }); return JSON.parse((await this.download(transfer.id)).toString("utf8"));
  }
  async processGameAsset(requestId:string,projectId:string,revision:number,spec:GameAssetSpec):Promise<GameProductionJob> {
    return this.gameRequest("games.assets.process",{requestId,projectId,revision,spec});
  }
  async inspectGameAssetRequest(requestId:string,projectId:string,revision:number,spec:GameAssetSpec){
    const request=gameAssetProcessRequest.parse({requestId,projectId,revision,spec});
    const result=gameAssetRequestInspection.parse(await this.gameRequest('games.assets.inspect',request));
    if(result.requestId!==requestId||result.projectId!==projectId||result.revision!==revision||result.requestHash!==contentHash({kind:'assets',request}))
      throw new AgentError(errors.invalid,'Asset request receipt differs from its exact request.');
    return result;
  }
  async listGameLibraries(query:GameLibraryQuery={}) {
    return gameLibraryPage.parse(await this.call("games.assets.libraries",query));
  }
  async getGameAssetResult(id:string):Promise<GameAssetResult> {
    const transfer=await this.call<Transfer>("games.assets.result",{id});return JSON.parse((await this.download(transfer.id)).toString("utf8")) as GameAssetResult;
  }
  async applyGameAsset(requestId:string,jobId:string,expectedRevision:number):Promise<GameProject> {
    return this.gameRequest("games.assets.apply",{requestId,jobId,expectedRevision});
  }
  async downloadGameAssetFile(jobId:string,filePath:string):Promise<Buffer> {
    const transfer=await this.call<Transfer>("games.assets.file",{jobId,path:filePath});return this.download(transfer.id);
  }
  async startGameBuild(requestId: string, projectId: string, revision: number): Promise<GameProductionJob> {
    return this.call("games.builds.start", { requestId, projectId, revision });
  }
  async startGameValidation(requestId: string, buildId: string, collectorId: string, testSuite?: string): Promise<GameProductionJob> {
    return this.call("games.validation.start", { requestId, buildId, collectorId, ...(testSuite ? { testSuite } : {}) });
  }
  async getGameProduction(id: string): Promise<GameProductionJob> { return this.call("games.production.get", { id }); }
  async createGamePlaytest(input: GamePlaytestCreate): Promise<GamePlaytestStudy> {
    return gamePlaytestStudy.parse(await this.call("games.playtests.create", input));
  }
  async recordGamePlaytest(input: GamePlaytestRecord): Promise<GamePlaytestResponse> {
    return gamePlaytestResponse.parse(await this.call("games.playtests.record", input));
  }
  async withdrawGamePlaytest(input: GamePlaytestWithdraw): Promise<GamePlaytestResponse> {
    return gamePlaytestResponse.parse(await this.call("games.playtests.withdraw", input));
  }
  async correctGamePlaytest(input:GamePlaytestCorrect):Promise<GamePlaytestResponse>{
    return gamePlaytestResponse.parse(await this.call("games.playtests.correct",input));
  }
  async getGamePlaytestCorrections(studyId:string,participantId:string,cursor=0,limit=30):Promise<GamePlaytestCorrections>{
    return gamePlaytestCorrections.parse(await this.call("games.playtests.corrections",{studyId,participantId,cursor,limit}));
  }
  async getGamePlaytest(studyId: string, cursor = 0, limit = 30): Promise<GamePlaytestSnapshot> {
    return gamePlaytestSnapshot.parse(await this.call("games.playtests.read", { studyId, cursor, limit }));
  }
  async inspectGamePlaytest(requestId: string): Promise<GamePlaytestInspection> {
    return gamePlaytestInspection.parse(await this.call("games.playtests.inspect", { requestId }));
  }
  async exportGamePlaytest(studyId: string, includeResponses = false): Promise<GamePlaytestExport> {
    const transfer = await this.call<Transfer>("games.playtests.export", { studyId, includeResponses });
    return gamePlaytestExport.parse(JSON.parse((await this.download(transfer.id)).toString("utf8")));
  }
  async listGamePlaytests(projectId: string, cursor = 0, limit = 30): Promise<{
    studies: { study: GamePlaytestStudy; stale: boolean; summary: GamePlaytestSummary }[]; cursor: number; hasMore: boolean;
  }> { return gamePlaytestPage.parse(await this.call("games.playtests.list", { projectId, cursor, limit })); }
  async cancelGameProduction(id: string): Promise<GameProductionJob> { return this.call("games.production.cancel", { id }); }
  async reconcileGameProduction(id: string): Promise<GameProductionJob> { return this.call("games.production.reconcile", { id }); }
  async listGameProduction(projectId: string, cursor = 0, limit = 30,order:"asc"|"desc"="asc"): Promise<{ jobs: GameProductionJob[]; cursor: number; hasMore: boolean }> {
    return this.call("games.production.list", { projectId, cursor, limit,order });
  }
  async readGameProductionEvents(projectId: string, cursor = 0, limit = 100): Promise<{ events: { sequence: number; job: GameProductionJob }[]; cursor: number; hasMore: boolean }> {
    return this.call("games.production.events", { projectId, cursor, limit });
  }
  async getGameArtifact(id: string): Promise<GameArtifact> {
    const transfer = await this.call<Transfer>("games.builds.artifact", { id });
    return JSON.parse((await this.download(transfer.id)).toString("utf8")) as GameArtifact;
  }
  async downloadGameArtifactFile(buildId: string, filePath: string): Promise<Buffer> {
    const transfer = await this.call<Transfer>("games.builds.file", { buildId, path: filePath });
    return this.download(transfer.id);
  }
  async getGameReports(id: string): Promise<GameValidationReport[]> {
    const transfer = await this.call<Transfer>("games.validation.reports", { id });
    return JSON.parse((await this.download(transfer.id)).toString("utf8")) as GameValidationReport[];
  }
  async downloadGameReportFile(reportId: string, filePath: string): Promise<Buffer> {
    const transfer = await this.call<Transfer>("games.validation.file", { reportId, path: filePath });
    return this.download(transfer.id);
  }
  async getGameQuality(projectId: string, revision?: number): Promise<GameQualityAssessment> {
    const transfer = await this.call<Transfer>("games.quality.get", { projectId, ...(revision === undefined ? {} : { revision }) });
    return JSON.parse((await this.download(transfer.id)).toString("utf8")) as GameQualityAssessment;
  }
  async listGameProjects(cursor = 0, limit = 30): Promise<{ projects: GameProject[]; cursor: number; hasMore: boolean }> {
    return this.call("games.projects.list", { cursor, limit });
  }
  async getGameProject(id: string): Promise<GameProject> { return this.call("games.projects.get", { id }); }
  async linkedGameProject(sessionId: string): Promise<GameProject | null> { return this.call("games.projects.linked", { sessionId }); }
  async selectGameProject(sessionId: string, projectId: string): Promise<GameProject> { return this.call("games.projects.select", { sessionId, projectId }); }
  async snapshotGameProject(id: string): Promise<GameProjectSnapshot> {
    const transfer = await this.call<Transfer>("games.projects.snapshot", { id });
    return JSON.parse((await this.download(transfer.id)).toString("utf8")) as GameProjectSnapshot;
  }
  async getGameRevision(projectId: string, revision?: number): Promise<GameRevision> {
    const transfer = await this.call<Transfer>("games.revisions.get", { projectId, ...(revision === undefined ? {} : { revision }) });
    return JSON.parse((await this.download(transfer.id)).toString("utf8")) as GameRevision;
  }
  async listGameRevisions(projectId: string, cursor = 0, limit = 30,order:"asc"|"desc"="asc"): Promise<{ revisions: Omit<GameRevision, "document">[]; cursor: number; hasMore: boolean }> {
    return this.call("games.revisions.list", { projectId, cursor, limit,order });
  }
  async compareGameRevisions(projectId:string,baseRevision:number,targetRevision:number,section:"all"|"overview"|"design"|"files"|"assets"|"legacy"="all",cursor=0,limit=30):Promise<GameRevisionComparison>{
    const request=gameRevisionCompare.parse({projectId,baseRevision,targetRevision,section,cursor,limit});
    const result=gameRevisionComparison.parse(await this.call("games.revisions.compare",request));
    if(result.projectId!==projectId||result.base.revision!==baseRevision||result.target.revision!==targetRevision||result.section!==section)throw new AgentError(errors.invalid,"Comparison identity differs from the selected immutable revisions.");
    return result;
  }
  async compareGameFile(projectId:string,baseRevision:number,targetRevision:number,path:string,context=3,cursor=0,limit=50,bindingHash?:string):Promise<GameFileComparison>{
    const request=gameFileCompare.parse({projectId,baseRevision,targetRevision,path,context,cursor,limit,bindingHash});
    const result=gameFileComparison.parse(await this.call("games.revisions.compareFile",request));
    if(result.projectId!==projectId||result.base.revision!==baseRevision||result.target.revision!==targetRevision||result.path!==path||result.context!==context||
       bindingHash!==undefined&&bindingHash!==result.bindingHash||result.cursor!==cursor+result.rows.length)
      throw new AgentError(errors.invalid,"File comparison identity differs from the selected immutable revisions.");
    return result;
  }
  async convertLegacyGameDesign(design: unknown): Promise<LegacyGameDesignConversion> {
    const transfer = await this.gameRequest<Transfer>("games.design.convertLegacy", { design });
    return JSON.parse((await this.download(transfer.id)).toString("utf8")) as LegacyGameDesignConversion;
  }
  async commitGameRevision(projectId: string, requestId: string, expectedRevision: number, document: GameDocument, message: string): Promise<GameProject> {
    return this.gameRequest("games.revisions.commit", { projectId, requestId, expectedRevision, document, message });
  }
  /** Domain acknowledgment only: compare the original binding before recovery.
   * Missing is not proof of absent effects and never reconciles a graph/tool receipt. */
  async inspectGameMutation(projectId: string, requestId: string): Promise<GameMutationInspection> {
    const result = gameMutationInspection.parse(await this.call("games.mutations.inspect", { projectId, requestId }));
    if (result.projectId !== projectId || result.requestId !== requestId) throw new AgentError(-32602, "Game receipt identity differs from its requested mutation.");
    return result;
  }
  async readGameEvents(projectId: string, cursor = 0, limit = 100): Promise<{ events: GameProjectEvent[]; cursor: number; hasMore: boolean }> {
    return this.call("games.events.read", { projectId, cursor, limit });
  }
  async uploadGameFile(filePath: string, content: Uint8Array, mime: string): Promise<GameFile> {
    const data = Buffer.from(content), sha256 = createHash("sha256").update(data).digest("hex");
    const transfer = await this.upload(`game-file:${sha256}`, data, "application/octet-stream");
    return { path: filePath, sha256, size: data.length, mime, transferId: transfer.id };
  }
  async downloadGameFile(projectId: string, filePath: string, revision?: number): Promise<Buffer> {
    const transfer = await this.call<Transfer>("games.files.get", { projectId, path: filePath, ...(revision === undefined ? {} : { revision }) });
    return this.download(transfer.id);
  }
  async exportGameProject(id: string): Promise<GameProjectArchive> {
    const transfer = await this.call<Transfer>("games.projects.export", { id });
    return gameProjectArchive.parse(JSON.parse((await this.download(transfer.id)).toString("utf8")));
  }
  async importGameProject(requestId: string, source: GameProjectArchive, blobs: ReadonlyMap<string, Uint8Array>): Promise<GameProject> {
    const archive = gameProjectArchive.parse(source);
    const needed = new Set(archive.revisions.flatMap((row) => row.document.files.map((file) => file.sha256)));
    const references: { sha256: string; transferId: string }[] = [];
    for (const sha256 of needed) {
      const data = blobs.get(sha256);
      if (!data || createHash("sha256").update(data).digest("hex") !== sha256)
        throw new Error("Imported game is missing original file bytes or their SHA-256 does not match.");
      const transfer = await this.upload(`game-file:${sha256}`, data, "application/octet-stream");
      references.push({ sha256, transferId: transfer.id });
    }
    const data = Buffer.from(JSON.stringify(archive));
    const transfer = await this.upload(`game-archive:${createHash("sha256").update(data).digest("hex")}`, data, "application/json");
    return this.gameRequest("games.projects.import", { requestId, transferId: transfer.id, blobs: references });
  }
  projectCommand<T=unknown>(input:import("../../contracts/src").ProjectCommand):Promise<T>{
    return this.call("projects.command",input);
  }
  guideRun(id:string, messageId:string, key:string, text:string):Promise<{key:string;applied:boolean}> {
    return this.call("desktop.guide",{id,messageId,key,text});
  }
  async startRun(sessionId: string, key: string, spec: unknown, profile: "generic" | "desktop" = "generic"): Promise<Run> {
    const data = Buffer.from(JSON.stringify(spec));
    const method = profile === "desktop" ? "desktop.start" : "runs.start";
    if (data.length < 512 * 1024) return this.call(method, { sessionId, key, spec });
    const digest = createHash("sha256").update(data).digest("hex");
    const transfer = await this.upload(`run:${digest}`, data, "application/json");
    return this.call(method, { sessionId, key, specTransferId: transfer.id });
  }
  async exportSession(id: string): Promise<unknown> {
    const transfer = await this.call<Transfer>("sessions.export", { id });
    return JSON.parse((await this.download(transfer.id)).toString("utf8"));
  }
  async snapshotSession(id: string): Promise<SessionSnapshot> {
    const transfer = await this.call<Transfer>("sessions.snapshot", { id });
    const snapshot = JSON.parse((await this.download(transfer.id)).toString("utf8")) as SessionSnapshot;
    await this.hydrateEvents(snapshot.events);
    return snapshot;
  }
  async inspectTool(runId: string, callId: string): Promise<Run> {
    return this.call("tools.inspect", installedToolInspection.parse({ runId, callId }));
  }
  async inspectInference(runId:string):Promise<Run>{return this.call("inference.inspect",{runId});}
  async listHumanInputs(runId: string): Promise<PendingHumanInput[]> {
    return this.call("runs.inputs.list", { runId });
  }
  async respondHumanInput(runId: string, interruptId: string, response: HumanInputResponse): Promise<Run> {
    return this.call("runs.inputs.respond", { runId, interruptId, response });
  }
  async readEvents(sessionId: string, cursor = 0): Promise<EngineEvent[]> {
    const events = await this.call<EngineEvent[]>("events.read", { sessionId, cursor });
    await this.hydrateEvents(events);
    return events;
  }
  private async hydrateEvents(events: EngineEvent[]): Promise<void> {
    for (const event of events) {
      const data = event.data as { kind?: string; id?: string } | null;
      if (data?.kind === "agent-event-transfer" && data.id)
        event.data = JSON.parse((await this.download(data.id)).toString("utf8"));
    }
  }
  async waitForRun(
    id: string,
    sessionId: string,
    onEvent: (event: EngineEvent) => void,
    host?: (request: {
      id: string;
      kind: string;
      payload: unknown;
    }) => Promise<unknown>,
    signal?: AbortSignal,
    replay: { cursor?: number; onCursor?: (cursor: number) => void; hostResponses?: HostResponses; onState?: (state: RunState) => void;
      humanInput?: (request: PendingHumanInput) => Promise<HumanInputResponse>; humanInputResponses?: HumanInputResponses;
      returnOnReconciliation?: boolean; returnOnCredentials?: boolean } = {},
  ): Promise<Run> {
    let cursor = replay.cursor ?? 0;
    const handled = new Set<string>();
    let previousState: RunState | undefined;
    const responses: HostResponses = replay.hostResponses ?? new Map();
    while (true) {
      signal?.throwIfAborted();
      const events = await this.readEvents(sessionId, cursor);
      for (const event of events) {
        if (event.sequence > cursor) {
          cursor = event.sequence;
          if (event.runId === id) onEvent(event);
          replay.onCursor?.(cursor);
        }
      }
      if (host) {
        const requests =
          await this.call<
            { id: string; runId: string; kind: string; payload: unknown }[]
          >("host.poll");
        for (const request of requests) {
          if (request.runId !== id || handled.has(request.id)) continue;
          handled.add(request.id);
          const normalized = { ...(request.payload as Record<string, unknown>) };
          delete normalized.id;
          const signature = contentHash({ kind: request.kind, payload: normalized });
          const previous = responses.get(request.id);
          if (previous && previous.signature !== signature)
            throw new AgentError(-32009, "Host request identity changed its content.");
          const response = previous?.response ?? Promise.resolve().then(() => host(request));
          responses.set(request.id, { signature, response });
          const effect = request.kind === "tool" && typeof normalized.callId === "string";
          void response
            .then((value) =>
              this.call("host.respond", { id: request.id, value }),
              () => {
                if (effect) return this.call("host.failed", { id: request.id });
                responses.delete(request.id);
                handled.delete(request.id);
              },
            )
            .catch(() => {
              handled.delete(request.id);
            });
        }
      }
      const run = await this.call<Run>("runs.get", { id });
      if (run.state !== previousState) {
        previousState = run.state;
        replay.onState?.(run.state);
      }
      if (run.state === "awaiting_input") {
        if (!replay.humanInput)
          throw new AgentError(errors.unavailable, "This client cannot answer the run's pending user input.");
        const inputResponses = replay.humanInputResponses ?? new Map();
        for (const request of await this.listHumanInputs(id)) {
          const signature = contentHash(request.request);
          const previous = inputResponses.get(request.interruptId);
          if (previous && previous.signature !== signature)
            throw new AgentError(errors.conflict, "Human input identity changed its request.");
          const response = previous?.response ?? Promise.resolve().then(() => replay.humanInput!(request));
          inputResponses.set(request.interruptId, { signature, response });
          await this.respondHumanInput(id, request.interruptId, await response);
        }
      }
      const paused = replay.returnOnReconciliation && run.state === "awaiting_reconciliation" ||
        replay.returnOnCredentials && run.state === "awaiting_credentials";
      if ((terminalStates.has(run.state) || paused) && events.length === 0) {
        const result = run.result as { kind?: string; id?: string } | undefined;
        if (result?.kind === "agent-result-transfer" && result.id)
          run.result = JSON.parse((await this.download(result.id)).toString("utf8"));
        return run;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
    }
  }
  close(): void {
    this.socket?.destroy();
    this.socket = undefined;
  }
  static async fromFiles(
    address: string,
    certificateFile: string,
    credentialFile: string,
  ): Promise<AgentClient> {
    return new AgentClient({
      address,
      certificate: await readFile(certificateFile, "utf8"),
      credential: JSON.parse(
        await readFile(credentialFile, "utf8"),
      ) as ClientCredential,
    });
  }
}

export { GameStudioController } from "./game-studio";
export { exportGameDirectory } from "./game-export";
export { gameStudioDraftKey } from "./game-studio-drafts";
export { fileGameStudioDraftStore } from "./game-studio-file-drafts";
