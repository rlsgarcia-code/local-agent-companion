import type {ModelContextWindows} from './model-context';
import type {
  OllamaRecommendationPlan,
  OllamaRoleConfiguration,
} from "./ollama";
import { z } from "zod";
import { visualSelection, type VisualSelection } from "./creation";
import { modelRoles, providerSpec, type EngineUpdateBlockers, type ProviderSpec, type RunState } from "./index";
import { webResearchConfiguration, type ModelOptimizationProfile, type ModelSelectionMode, type WebResearchConfiguration } from "./models";
import type { HumanInputRequest, HumanInputResponse, PendingHumanInput } from "./human-input";

export const desktopBrowserConfiguration = z.object({
  enabled: z.boolean(),
  externalAccess: z.boolean(),
}).strict();

export const desktopBrowserAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), url: z.string().trim().min(1).max(2_048) }).strict(),
  z.object({ action: z.literal("inspect") }).strict(),
  z.object({ action: z.literal("fill"), ref: z.string().regex(/^e\d+$/), text: z.string().max(4_000) }).strict(),
  z.object({ action: z.literal("select"), ref: z.string().regex(/^e\d+$/), value: z.string().max(1_000) }).strict(),
  z.object({ action: z.literal("describe_click"), ref: z.string().regex(/^e\d+$/) }).strict(),
  z.object({ action: z.literal("click"), token: z.string().uuid() }).strict(),
  z.object({ action: z.literal("reload") }).strict(),
  z.object({ action: z.literal("go_back") }).strict(),
]);

export type DesktopBrowserConfiguration = z.infer<typeof desktopBrowserConfiguration>;
export type DesktopBrowserAction = z.infer<typeof desktopBrowserAction>;

export const environmentCapability = "environments-v1";
export const environmentId = z.enum(["assistant", "game-design", "media", "creation"]);
export type EnvironmentId = z.infer<typeof environmentId>;
export const desktopRunSpec = z
  .object({
    visualSelection: visualSelection.optional(),
    environment: environmentId.optional(),
    authorizedAudio: z.literal(true).optional(),
    authorizedVideo: z.literal(true).optional(),
    capabilityProfile: z.enum(["workspace", "game-production"]).default("workspace"),
    thread: z
      .object({
        id: z.string().max(128),
        title: z.string().max(300),
        messages: z
          .array(
            z
              .object({
                id: z.string().max(128),
                role: z.enum(["user", "assistant"]),
                text: z.string().max(1_000_000),
                createdAt: z.number(),
              })
              .passthrough(),
          )
          .max(2000),
        createdAt: z.number(),
        updatedAt: z.number(),
      })
      .passthrough(),
    request: z.string().min(1).max(1_000_000),
    userQuestion: z.string().min(1).max(1_000_000).optional(),
    workspacePath: z.string().max(4096),
    modelRoles,
    provider: providerSpec.optional(),
    webResearch: webResearchConfiguration.optional(),
    dockerSandboxEnabled: z.boolean(),
    mode: z.enum(["review", "execute", "plan"]),
    agentRuntime: z.enum(["standard", "deep"]),
    assistantMessageId: z.string().max(128),
    userMessageId: z.string().min(1).max(128).optional(),
    contextPages: z
      .array(
        z
          .object({
            title: z.string().max(1000),
            url: z.string().max(8000),
            visibleText: z.string().max(200_000),
          })
          .strict(),
      )
      .max(30),
    browser: desktopBrowserConfiguration.optional(),
  })
  .strict().refine(value => !value.environment ||
    (value.environment === "game-design") === (value.capabilityProfile === "game-production"),
    "Environment does not match its capability profile");

export type DesktopRunMode = "review" | "execute" | "plan";
export type DesktopAgentRuntime = "standard" | "deep";
export type DesktopCapabilityProfile = "workspace" | "game-production";

export type DesktopExecutionStep = {
  id: string;
  text: string;
  createdAt: number;
};

export const desktopDecisionRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(300),
  options: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(220),
    value: z.string().trim().min(1).max(2_000).optional(),
    recommended: z.boolean().optional(),
  }).strict()).min(2).max(3),
}).strict().superRefine((request, context) => {
  if (new Set(request.options.map((option) => option.label.toLocaleLowerCase("pt-BR"))).size !== request.options.length)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Decision option labels must be unique." });
  if (request.options.filter((option) => option.recommended).length > 1)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Only one decision option may be recommended." });
});

export type DesktopDecisionRequest = z.infer<typeof desktopDecisionRequestSchema>;

export const desktopBrowserBlocker = z.object({
  capability: z.enum(["browser_control", "browser_internet"]),
  objective: z.string().min(1).max(1000),
  target: z.string().min(1).max(2048).optional(),
}).strict();

export type DesktopBrowserBlocker = z.infer<typeof desktopBrowserBlocker>;

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const criterionIds = z.array(z.string().regex(/^c[1-9][0-9]*$/)).max(20);
export const validationProof = z.object({
  id: digest, runId: z.string().max(256), callId: z.string().max(256), at: z.number().int(),
  criterionIds, dimension: z.enum(["integrity", "conformance", "behavior", "environment"]),
  targets: z.array(z.string().max(4096)).max(32), inputs: z.array(z.string().max(4096)).max(32),
  command: z.string().max(3000), targetHash: digest, testHash: digest, contractHash: digest,
  image: z.string().max(256), imageId: z.string().max(80), executable: z.string().max(128),
  // Set only by the host after comparing the full output to the authorized snapshot.
  // Historical reports without this marker keep their failed observations.
  replayedInput: z.literal(true).optional(),
  method: z.string().max(800), expected: z.string().max(300), limits: z.string().max(500),
  justification: z.string().max(500), accepted: z.boolean().optional(),
});
// Opaque pointers returned to this conversation. They confer no permission or current evidence.
export const resultReferences = z.array(z.object({
  operation: z.string().regex(/^[a-z_]+(?:\.[a-z_]+)?$/).max(128),
  id: z.string().regex(/^[a-f0-9-]{32,64}$/),
}).strict()).max(12);
export const desktopReport = z.object({
  delivery: z.object({
    state: z.enum(["available","partial","unknown","absent"]),
    verification: z.enum(["confirmed","pending","failed","inconclusive"]),
    redirected: z.boolean(),
    generated: z.number().int().nonnegative(),
  }).strict().optional(),
  partialBatch: z.object({
    available: z.number().int().min(1).max(49),
    skipped: z.number().int().min(1).max(49),
    playbackStarted: z.boolean(),
  }).strict().refine(batch => batch.available + batch.skipped <= 50).optional(),
  environment: environmentId.optional(),
  activeTools: z.array(z.string().max(128)).max(200).optional(),
  exposed: z.array(z.string().max(128)).max(200).optional(),
  invoked: z.array(z.string().max(128)).max(200).optional(),
  references: resultReferences.optional(),
  objective: z.string().max(2000),
  criteria: z.array(z.string().max(1000)).max(20),
  capabilities: z.array(z.string().max(128)).max(200),
  pending: z.string().max(2400).optional(),
  limited: z.boolean(),
  artifacts: z.array(z.object({
    path: z.string().max(4096), kind: z.enum(["created", "modified"]),
    bytes: z.number().int().nonnegative(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
    origin: z.enum(["docker", "edit"]), command: z.number().optional(),
  })).max(100),
  validationCriteria: criterionIds.optional(),
  // Optional for existing reports. IDs refer to criteria in the same snapshot.
  behaviorCriteria: criterionIds.optional(),
  research: z.object({ hosted: z.number(), local: z.number(), repeated: z.number() }).optional(),
  validations: z.array(z.object({
    validator: z.string().max(100), snapshot: z.string().max(64),
    status: z.enum(["passed", "failed", "warning", "blocked"]), detail: z.string().max(3200),
    proof: validationProof.optional(),
  })).max(24).optional(),
  checks: z.array(z.object({
    sequence: z.number().int().positive(), command: z.string().max(500), image: z.string().max(256),
    cwd: z.string().max(4096), network: z.boolean(), success: z.boolean(), detail: z.string().max(600),
  })).max(40),
});
export type DesktopReport = z.infer<typeof desktopReport>;

export type DesktopRunOutputs = {
  report?: DesktopReport;
  activityCount: number;
  commandCount: number;
  changeCount: number;
  contextCount: number;
  previewUrls: string[];
  changes: DesktopChange[];
  commands: DesktopCommandOutput[];
  activities: DesktopActivityOutput[];
};

export type DesktopCommandOutput = {
  title: string;
  detail?: string;
  status: "complete" | "failed";
};

export type DesktopActivityOutput = {
  kind:
    | "browser"
    | "context"
    | "read"
    | "search"
    | "edit"
    | "command"
    | "thinking"
    | "verification";
  title: string;
  detail?: string;
  memoryId?: string;
  collectionId?: string;
  status: "complete" | "failed";
};

export type DesktopMessage = {
  environment?: EnvironmentId;
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  status?: "complete" | "streaming" | "failed";
  executionSteps?: DesktopExecutionStep[];
  outputs?: DesktopRunOutputs;
  decisionRequest?: DesktopDecisionRequest;
  browserBlocker?: DesktopBrowserBlocker;
  outcome?: "verified" | "blocked" | "failed";
  humanInput?: {
    interruptId: string;
    request: HumanInputRequest;
    response?: HumanInputResponse;
  };
};

export type DesktopThread = {
  environment?: EnvironmentId;
  id: string;
  title: string;
  /** Local Mac binding. Absent on legacy conversations until confirmed. */
  workspacePath?: string;
  messages: DesktopMessage[];
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  archived?: boolean;
};

export type DesktopState = {
  homeMigration?: {version:1; pending:string[]};
  workspacePath: string;
  modelRoles: OllamaRoleConfiguration;
  modelProvider: "ollama" | "openai";
  modelSelectionMode: ModelSelectionMode;
  modelOptimizationProfile: ModelOptimizationProfile;
  webResearch: WebResearchConfiguration;
  openAiKeyStored: boolean;
  ollamaPublicCatalogEnabled: boolean;
  dockerSandboxEnabled: boolean;
  /** User opt-in for bounded Docker approvals in the currently selected workspace. */
  dockerAutoApprove: boolean;
  lastRecommendation?: OllamaRecommendationPlan;
  mode: DesktopRunMode;
  agentRuntime: DesktopAgentRuntime;
  activeThreadId: string;
  threads: DesktopThread[];
};

export type OllamaModel = {
  name: string;
  size: number;
  modifiedAt?: string;
  capabilities?: string[];
  contextLength?: number;
};

export type DesktopOllamaStatus = {
  connected: boolean;
  version?: string;
  models: OllamaModel[];
  error?: string;
};

export type DesktopDockerStatus = {
  available: boolean;
  version?: string;
  images: Array<{
    alias: string;
    id: string;
    size: string;
  }>;
  error?: string;
};

export type DesktopContextTab = {
  id: string;
  kind: "local" | "web" | "search";
  title: string;
  url: string;
  status: "loading" | "ready" | "failed";
  error?: string;
  included: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
};

export type DesktopContextSnapshot = {
  externalAccess: boolean;
  agentControl: boolean;
  agentTarget: "embedded" | "managed-browser";
  managedBrowserOpen: boolean;
  managedBrowserUrl?: string;
  activeTabId?: string;
  tabs: DesktopContextTab[];
};

export type DesktopBrowserElement = {
  ref: string;
  tag: string;
  role?: string;
  name?: string;
  type?: string;
  placeholder?: string;
  autocomplete?: string;
  disabled: boolean;
  hasValue: boolean;
  valueLength: number;
  value?: string;
  checked?: boolean;
  selectedText?: string;
  options?: Array<{ value: string; label: string }>;
};

export type DesktopBrowserSnapshot = {
  url: string;
  title: string;
  visibleText: string;
  elements: DesktopBrowserElement[];
};

export type DesktopBrowserClickIntent = {
  token: string;
  kind: "navigation" | "selection" | "button" | "submit";
  label: string;
  pageUrl: string;
};

export type DesktopContextBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
};

export type DesktopContextPage = {
  title: string;
  url: string;
  visibleText: string;
};

export type DesktopSnapshot = DesktopState & {
  environmentsEnabled?: boolean;
  homeWorkspace?: string;
  hasUnboundHistory?: boolean;
  modelContextWindows?:ModelContextWindows;
  engine: {
    version: string;
    state: "ready" | "busy";
    blockers: EngineUpdateBlockers;
  };
  workspaceRun: {
    busy: boolean;
    state?: RunState;
    /** True only when this Mac registration owns and can recover the run. */
    owned?: boolean;
    /** Local conversation projection; never an engine authority identifier. */
    threadId?: string;
  };
  ollama: {
    connected: boolean;
    version?: string;
    models: OllamaModel[];
    error?: string;
  };
  context: DesktopContextSnapshot;
  ollamaPublicCatalogLoaded: boolean;
  modelRoleNotices: string[];
  providerCatalog: {
    provider: "ollama" | "openai";
    models: string[];
    loadedAt?: number;
    error?: string;
  };
  providerRecommendation?: OllamaRoleConfiguration;
  running: boolean;
  runState?: RunState;
};

export type DesktopActivity = {
  id: string;
  kind:
    | "browser"
    | "context"
    | "read"
    | "search"
    | "edit"
    | "command"
    | "thinking"
    | "verification";
  title: string;
  detail?: string;
  memoryId?: string;
  collectionId?: string;
  status: "active" | "complete" | "failed";
  createdAt: number;
  phase?: "interpretation" | "memory_lookup" | "reading_question" | "execution" | "answer" | "verification";
};

export type DesktopChange = {
  path: string;
  kind: "created" | "modified" | "deleted";
};

export type DesktopEvent =
  | { type:"guidance-applied"; key:string }
  | { type: "snapshot"; snapshot: DesktopSnapshot }
  | {
      type: "run-start";
      threadId: string;
      message: DesktopMessage;
      assistantMessageId: string;
    }
  | {
      type: "assistant-delta";
      threadId: string;
      messageId: string;
      delta: string;
    }
  | {
      type: "assistant-step";
      threadId: string;
      messageId: string;
      step: DesktopExecutionStep;
    }
  | { type: "assistant-reset"; threadId: string; messageId: string }
  | {
      type: "assistant-complete";
      threadId: string;
      message: DesktopMessage;
      changes: DesktopChange[];
    }
  | { type: "run-state"; state?: RunState }
  | { type: "activity"; activity: DesktopActivity }
  | { type: "context-snapshot"; snapshot: DesktopContextSnapshot }
  | { type: "context-focus"; url: string }
  | { type: "run-error"; threadId: string; message: string }
  | { type: "run-done"; threadId: string };

export type ApprovalRequest = {
  id: string;
  kind: "file" | "command";
  /** Host may reuse explicit run consent only for this operation. Omitted by older engines. */
  mediaOperation?: "media_acquire";
  mediaFormat?: "audio" | "video";
  /** Structured effect scope. Optional while protocol 1.0 engines remain supported. */
  scope?: "docker-sandbox" | "native-process" | "workspace-file" | "sensitive-file-read" | "browser-interaction" | "browser-submit" | "media-library";
  risk?: "standard" | "network" | "destructive" | "sensitive";
  title: string;
  detail: string;
  confirmLabel: string;
};

export const desktopApprovalResponse = z.union([
  z.boolean(),
  z.object({ approved: z.literal(false), guidance: z.string().trim().min(1).max(2_000) }).strict(),
]);
export type ApprovalResponse = z.infer<typeof desktopApprovalResponse>;

export type SendRequest = {
  visualSelection?: VisualSelection;
  approveForRun?: boolean;
  text: string;
  threadId: string;
  sources?: Array<{ name: string; text: string }>;
};

export type DesktopModelSettingsInput = {
  provider: "ollama" | "openai";
  selectionMode: ModelSelectionMode;
  optimizationProfile: ModelOptimizationProfile;
  webResearch: WebResearchConfiguration;
  roles?: OllamaRoleConfiguration;
  openAiKey?: string;
};

export type PullProgress = {
  model: string;
  line: string;
  done: boolean;
  error?: string;
};

export type DesktopRuntimeCallbacks = {
  approval: (request: ApprovalRequest) => Promise<ApprovalResponse>;
  activity: (activity: DesktopActivity) => void;
  delta: (messageId: string, delta: string) => void;
  step: (messageId: string, step: DesktopExecutionStep) => void;
  reset: (messageId: string) => void;
  humanInput?: (request: PendingHumanInput) => Promise<HumanInputResponse>;
};

export type DesktopOperationExecutor = (
  id: string,
  tool: string,
  args: unknown,
  perform: () => Promise<unknown>,
) => Promise<unknown>;

export type DesktopWorkspaceProcessName =
  | "run_command"
  | "start_local_process"
  | "inspect_local_process"
  | "wait_for_local_process"
  | "stop_local_process"
  | "restart_local_process";

export type DesktopWorkspaceProcessPort = {
  invoke: (name: DesktopWorkspaceProcessName, input: unknown) => Promise<unknown>;
};

export type DesktopRuntimeRunOptions = {
  visualSelection?: VisualSelection;
  environment?: EnvironmentId;
  capabilityProfile?: DesktopCapabilityProfile;
  thread: DesktopThread;
  request: string;
  userQuestion?: string;
  workspacePath: string;
  modelRoles: OllamaRoleConfiguration;
  provider?: ProviderSpec;
  webResearch?: WebResearchConfiguration;
  credential?: string;
  dockerSandboxEnabled: boolean;
  mode: DesktopRunMode;
  agentRuntime: DesktopAgentRuntime;
  assistantMessageId: string;
  userMessageId?: string;
  contextPages: DesktopContextPage[];
  browser?: DesktopBrowserConfiguration;
  browserAction?: (action: DesktopBrowserAction) => Promise<unknown>;
  browserHost?: {
    invoke: (action: DesktopBrowserAction) => Promise<unknown>;
  };
  openPreview: (url: string) => Promise<void>;
  callbacks: DesktopRuntimeCallbacks;
  workspaceProcesses?: DesktopWorkspaceProcessPort;
  execution?: {
    threadId: string;
    signal: AbortSignal;
    operation: DesktopOperationExecutor;
    reconciliations: Record<string, unknown>;
    resumes: Record<string, HumanInputResponse>;
    requireCheckpoint?: boolean;
  };
};

export type DesktopRuntimeRunResult = {
  message: DesktopMessage;
  changes: DesktopChange[];
};

export * from "./workspace-memory";
export * from "./work-memory";
export * from "./creation";
