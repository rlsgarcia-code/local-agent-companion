import { contextBridge, ipcRenderer } from "electron";
import type {
  ApprovalRequest,
  DesktopAgentRuntime,
  DesktopContextBounds,
  DesktopContextSnapshot,
  DesktopEvent,
  DesktopRunMode,
  DesktopSnapshot,
  DesktopModelSettingsInput,
  PullProgress,
  SendRequest, WorkspaceMemoryEntry, WorkspaceMemoryPage, WorkspaceMemoryQuery,
  WorkMemoryCorrect, WorkMemoryNode, WorkMemoryOverview, WorkMemoryPage, WorkMemoryQuery, WorkMemoryRemove,
} from "./contracts";
import type { DesktopWorkspaceDirectory } from "./workspace-browser";

const api = {
  setEnvironment: (threadId:string,environment:string):Promise<DesktopSnapshot>=>ipcRenderer.invoke("companion:set-environment",threadId,environment),
  creation:(data:unknown)=>ipcRenderer.invoke("workspace:creation",data),
  selectHome:()=>ipcRenderer.invoke("companion:select-home"),
  home:(action:string,args:unknown={})=>ipcRenderer.invoke("home:request",action,args),
  onDeck:(fn:(data:unknown)=>void)=>{ipcRenderer.on("home:deck",(_,data)=>fn(data))},
  onHomeChanged:(fn:()=>void)=>{ipcRenderer.on("home:changed",()=>fn())},
  onMediaPermissions:(fn:(data:unknown)=>void)=>{ipcRenderer.on("home:permissions",(_,data)=>fn(data))},
  onHomeTransfer:(fn:(active:boolean)=>void)=>{ipcRenderer.on("home:transfer",(_,active)=>fn(active))},
  onHomeProgress:(fn:(text:string)=>void)=>{ipcRenderer.on("home:progress",(_,text)=>fn(text))},
  onHomeControlCancelled:(fn:(id:string)=>void)=>{ipcRenderer.on("home:control-cancelled",(_,id)=>fn(id))},
  onHomeControl:(fn:(id:string,q:unknown)=>void)=>{ipcRenderer.on("home:control",(_,id,q)=>fn(id,q))},
  openGameStudio:():Promise<void>=>ipcRenderer.invoke("companion:game-studio-open"),
  snapshot: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:snapshot"),
  pendingApprovals: (): Promise<ApprovalRequest[]> => ipcRenderer.invoke("companion:pending-approvals"),
  restartEngine: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:restart-engine"),
  chooseWorkspace: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:choose-workspace"),
  openUnboundHistory: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:open-unbound-history"),
  bindThreadWorkspace: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:bind-thread-workspace"),
  chooseTextSources: (threadId: string): Promise<Array<{ name: string; text: string }>> =>
    ipcRenderer.invoke("companion:choose-text-sources", threadId),
  listWorkspaceDirectory: (relativePath = ""): Promise<DesktopWorkspaceDirectory> => ipcRenderer.invoke("companion:workspace-list", relativePath),
  workMemoryOverview: (query: WorkMemoryQuery): Promise<WorkMemoryOverview> =>
    ipcRenderer.invoke("companion:work-memory-overview", query),
  workMemoryList: (query: WorkMemoryQuery): Promise<WorkMemoryPage> =>
    ipcRenderer.invoke("companion:work-memory-list", query),
  workMemoryGet: (id: string): Promise<WorkMemoryNode | null> =>
    ipcRenderer.invoke("companion:work-memory-get", { id }),
  workMemoryCorrect: (input: WorkMemoryCorrect): Promise<WorkMemoryNode> =>
    ipcRenderer.invoke("companion:work-memory-correct", input),
  workMemoryRemove: (input: WorkMemoryRemove): Promise<{ deleted: number } | null> =>
    ipcRenderer.invoke("companion:work-memory-remove", input),
  listWorkspaceMemory: (query: WorkspaceMemoryQuery): Promise<WorkspaceMemoryPage> =>
    ipcRenderer.invoke("companion:workspace-memory-list", query),
  readWorkspaceMemory: (id: string): Promise<WorkspaceMemoryEntry | null> =>
    ipcRenderer.invoke("companion:workspace-memory-get", { id }),
  removeWorkspaceMemory: (selection: { id: string } | "workspace"): Promise<{ deleted: number } | null> =>
    ipcRenderer.invoke("companion:workspace-memory-remove", selection),
  openWorkspaceFile: (relativePath: string): Promise<void> => ipcRenderer.invoke("companion:workspace-open-file", relativePath),
  setModelContextWindow:(alias:string,tokens:number|null):Promise<DesktopSnapshot>=>ipcRenderer.invoke("companion:set-model-context-window",alias,tokens),
  setModel: (model: string): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-model", model),
  setWebResearch: (enabled: boolean): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-web-research", enabled),
  saveModelSettings: (settings: DesktopModelSettingsInput): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:save-model-settings", settings),
  clearOpenAiKey: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:clear-openai-key"),
  refreshModelCatalog: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:refresh-model-catalog"),
  setMode: (mode: DesktopRunMode): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-mode", mode),
  setAgentRuntime: (runtime: DesktopAgentRuntime): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-agent-runtime", runtime),
  selectThread: (threadId: string): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:select-thread", threadId),
  newThread: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:new-thread"),
  openWorkspaceRun: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:open-workspace-run"),
  resumeWorkspaceRun: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:resume-workspace-run"),
  cancelWorkspaceRun: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:cancel-workspace-run"),
  openThreadMenu: (threadId: string): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:thread-menu", threadId),
  restoreThread: (threadId: string): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:restore-thread", threadId),
  toggleThreadPin: (threadId: string): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:toggle-thread-pin", threadId),
  refreshOllama: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:refresh-ollama"),
  recommendModels: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:recommend-models"),
  cancelRecommendation: (): Promise<void> => ipcRenderer.invoke("companion:cancel-recommendation"),
  setPublicOllamaCatalog: (enabled: boolean): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-public-ollama-catalog", enabled),
  setDockerSandbox: (enabled: boolean): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-docker-sandbox", enabled),
  prepareDocker: (): Promise<DesktopSnapshot | undefined> => ipcRenderer.invoke("companion:prepare-docker"),
  setDockerAutoApprove: (enabled: boolean): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:set-docker-auto-approve", enabled),
  refreshPublicOllamaCatalog: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:refresh-public-ollama-catalog"),
  applyRecommendation: (roles: Record<string, string>): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:apply-recommendation", roles),
  pullRecommended: (): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:pull-recommended"),
  pullModel: (model: string): Promise<DesktopSnapshot> => ipcRenderer.invoke("companion:pull-model", model),
  send: (request: SendRequest): Promise<void> => ipcRenderer.invoke("companion:send", request),
  continueBrowserTask: (messageId: string): Promise<void> => ipcRenderer.invoke("companion:continue-browser-task", messageId),
  cancel: (): Promise<void> => ipcRenderer.invoke("companion:cancel"),
  openContext: (value: string): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-open", value),
  selectContextTab: (id: string): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-select", id),
  closeContextTab: (id: string): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-close", id),
  toggleContextIncluded: (id: string): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-toggle-included", id),
  navigateContext: (action: "back" | "forward" | "reload"): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-navigate", action),
  setContextExternalAccess: (enabled: boolean): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-external", enabled),
  setContextAgentControl: (enabled: boolean): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-agent-control", enabled),
  setContextManagedBrowser: (enabled: boolean): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-managed-browser", enabled),
  setContextBounds: (bounds: DesktopContextBounds): Promise<DesktopContextSnapshot> => ipcRenderer.invoke("companion:context-bounds", bounds),
  answerApproval: (id: string, approved: boolean, approveForRun = false, guidance = ""): Promise<void> => ipcRenderer.invoke("companion:approval", id, approved, approveForRun, guidance),
  answerHumanInput: (interruptId: string, response: { kind: "option"; optionId: string } | { kind: "freeform"; text: string }): Promise<DesktopSnapshot> =>
    ipcRenderer.invoke("companion:human-input", interruptId, response),
  onEvent: (listener: (event: DesktopEvent) => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, value: DesktopEvent) => listener(value);
    ipcRenderer.on("companion:event", wrapped);
    return () => ipcRenderer.removeListener("companion:event", wrapped);
  },
  onApproval: (listener: (request: ApprovalRequest) => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, value: ApprovalRequest) => listener(value);
    ipcRenderer.on("companion:approval-request", wrapped);
    return () => ipcRenderer.removeListener("companion:approval-request", wrapped);
  },
  onPullProgress: (listener: (progress: PullProgress) => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, value: PullProgress) => listener(value);
    ipcRenderer.on("companion:pull-progress", wrapped);
    return () => ipcRenderer.removeListener("companion:pull-progress", wrapped);
  }
};

contextBridge.exposeInMainWorld("companion", api);

export type CompanionDesktopApi = typeof api;
