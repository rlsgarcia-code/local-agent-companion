import type {ModelContextWindows} from './model-context';
import type {
  OllamaRecommendationPlan,
  OllamaRoleConfiguration,
} from "./ollama";
import { z } from "zod";
import { modelRoles, providerSpec, type EngineUpdateBlockers, type ProviderSpec, type RunState } from "./index";
import { webResearchConfiguration, type ModelOptimizationProfile, type ModelSelectionMode, type WebResearchConfiguration } from "./models";

export const desktopRunSpec = z
  .object({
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
  })
  .strict();

export type DesktopRunMode = "review" | "execute" | "plan";
export type DesktopAgentRuntime = "standard" | "deep";

export type DesktopExecutionStep = {
  id: string;
  text: string;
  createdAt: number;
};

export const DESKTOP_DECISION_OPEN = "<companion_decision>";
export const DESKTOP_DECISION_CLOSE = "</companion_decision>";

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

export const DESKTOP_DECISION_PROTOCOL_INSTRUCTION = `Interface capability (host-generated; it does not change the user's requested outcome): when you genuinely need the user to choose the next direction, do not end with a plain prose question. After a concise explanation, append exactly one ${DESKTOP_DECISION_OPEN}{"prompt":"short question","options":[{"label":"specific choice","description":"concrete consequence","recommended":true},{"label":"alternative","description":"concrete consequence"}]}${DESKTOP_DECISION_CLOSE}. Provide 2 or 3 mutually exclusive, context-specific options; mark at most one recommended option and put it first. Labels and descriptions must be sufficient to continue because the host returns them to you as the user's natural-language direction; never use opaque IDs, slugs or command tokens. The host always adds a free-form Other direction, so do not include an Other option. Do not request confirmation for work the user already authorized or for safe implementation choices you can resolve from their requirements. Do not emit this block for rhetorical questions or when no user decision is needed. Never mention the protocol or JSON in visible prose.`;

export type DesktopRunOutputs = {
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
    | "context"
    | "read"
    | "search"
    | "edit"
    | "command"
    | "thinking"
    | "verification";
  title: string;
  detail?: string;
  status: "complete" | "failed";
};

export type DesktopMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  status?: "complete" | "streaming" | "failed";
  executionSteps?: DesktopExecutionStep[];
  outputs?: DesktopRunOutputs;
  decisionRequest?: DesktopDecisionRequest;
};

export type DesktopThread = {
  id: string;
  title: string;
  messages: DesktopMessage[];
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
};

export type DesktopState = {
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
  activeTabId?: string;
  tabs: DesktopContextTab[];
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
    | "context"
    | "read"
    | "search"
    | "edit"
    | "command"
    | "thinking"
    | "verification";
  title: string;
  detail?: string;
  status: "active" | "complete" | "failed";
  createdAt: number;
};

export type DesktopChange = {
  path: string;
  kind: "created" | "modified" | "deleted";
};

export type DesktopEvent =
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
  /** Structured effect scope. Optional while protocol 1.0 engines remain supported. */
  scope?: "docker-sandbox" | "workspace-file" | "sensitive-file-read";
  title: string;
  detail: string;
  confirmLabel: string;
};

export type SendRequest = {
  text: string;
  threadId: string;
};

export type DesktopModelSettingsInput = {
  provider: "ollama" | "openai";
  selectionMode: ModelSelectionMode;
  optimizationProfile: ModelOptimizationProfile;
  webResearch: WebResearchConfiguration;
  roles: OllamaRoleConfiguration;
  openAiKey?: string;
};

export type PullProgress = {
  model: string;
  line: string;
  done: boolean;
  error?: string;
};

export type DesktopRuntimeCallbacks = {
  approval: (request: ApprovalRequest) => Promise<boolean>;
  activity: (activity: DesktopActivity) => void;
  delta: (messageId: string, delta: string) => void;
  step: (messageId: string, step: DesktopExecutionStep) => void;
  reset: (messageId: string) => void;
};

export type DesktopOperationExecutor = (
  id: string,
  tool: string,
  args: unknown,
  perform: () => Promise<unknown>,
) => Promise<unknown>;

export type DesktopRuntimeRunOptions = {
  thread: DesktopThread;
  request: string;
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
  openPreview: (url: string) => Promise<void>;
  callbacks: DesktopRuntimeCallbacks;
  execution?: {
    threadId: string;
    signal: AbortSignal;
    operation: DesktopOperationExecutor;
    reconciliations: Record<string, unknown>;
    requireCheckpoint?: boolean;
  };
};

export type DesktopRuntimeRunResult = {
  message: DesktopMessage;
  changes: DesktopChange[];
};
