import type { HostedWebObservation } from "./workspace-memory";
import {ContextualChatCompletions,ContextualChatResponses,StatelessChatResponses} from './model-context';
import { withOfflineTokenCounting } from "./offline-token-count";
import type { Registration, RunSpec } from "../../contracts/src/index";
import { embeddingsBaseUrl, embeddingsUrl } from "./litellm";
import { ChatOpenAICompletions, ChatOpenAIResponses } from "@langchain/openai";
import { Agent as UndiciAgent } from "undici";
import { AgentError, errors, type ProviderSpec } from "../../contracts/src/index";
import { chatCompletionsBaseUrl, chatCompletionsModelOptions, chatCompletionsUrl, responsesBaseUrl, responsesUrl, resolveLiteLlmModelApi, validateLiteLlmModelProfile } from "./litellm";
import { gatewayFetch } from "./gateway";

export function validateProvider(
  reg: Registration,
  spec: RunSpec["provider"],
): URL {
  if (!reg.providers.includes(spec.kind))
    throw new AgentError(
      errors.forbidden,
      "This product does not permit the requested provider.",
    );
  const url = new URL(spec.endpoint);
  if (url.username || url.password || url.hash || url.search)
    throw new AgentError(
      errors.invalid,
      "Provider URLs cannot contain credentials, query or fragment.",
    );
  if (spec.kind === "ollama") {
    if (
      !["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) ||
      !["http:", "https:"].includes(url.protocol) ||
      !/^\/v1\/?$/.test(url.pathname)
    )
      throw new AgentError(
        errors.forbidden,
        "Ollama must use an explicit loopback /v1 endpoint.",
      );
  } else if (spec.kind === "openai") {
    if (url.href.replace(/\/$/, "") !== "https://api.openai.com/v1")
      throw new AgentError(
        errors.forbidden,
        "OpenAI variant permits only the fixed API endpoint.",
      );
  } else if (spec.kind === "kidos-gateway") {
    if (url.href.replace(/\/$/, "") !== "http://127.0.0.1:8788")
      throw new AgentError(
        errors.forbidden,
        "KidOS uses only its protected local gateway.",
      );
  } else if (url.protocol !== "https:")
    throw new AgentError(
      errors.forbidden,
      "LiteLLM requires the configured HTTPS endpoint.",
    );
  return url;
}


// Match the pinned SDK's request deadline instead of Undici's shorter default
// header/body inactivity limits. Per-call SDK/run aborts remain authoritative.
const MODEL_REQUEST_TIMEOUT_MS = 10 * 60_000;
// Direct OpenAI documents Responses for function tools on these exact families.
const DESKTOP_OPENAI_RESPONSES_MODELS = /^gpt-6\.2-(?:sol|astra)(?:-\d{4}-\d{2}-\d{2})?$/i;

export class ProviderModels {
  private readonly dispatchers = new Map<number, UndiciAgent>();
  constructor(private readonly provider: ProviderSpec,private readonly credential:string|undefined,private readonly signal:AbortSignal, private readonly surface?: "desktop") {
    if(provider.corporateCa?.length) {
      if(provider.kind!=="litellm")throw new AgentError(errors.forbidden,"Corporate CA configuration belongs only to the configured LiteLLM provider.");
    }
  }
  private dispatcher(timeout = MODEL_REQUEST_TIMEOUT_MS): UndiciAgent {
    if (!Number.isSafeInteger(timeout) || timeout <= 0)
      throw new AgentError(errors.invalid, "A positive model request timeout is required.");
    let dispatcher = this.dispatchers.get(timeout);
    if (!dispatcher) {
      dispatcher = new UndiciAgent({ headersTimeout: timeout, bodyTimeout: timeout,
        ...(this.provider.corporateCa?.length ? { connect: { ca: this.provider.corporateCa } } : {}) });
      this.dispatchers.set(timeout, dispatcher);
    }
    return dispatcher;
  }
  model(role:"executor"|"planner"|"evaluator"|"advisor"|"vision"="executor",streaming=role==="executor", options: { timeout?: number; maxRetries?: number; requiresTools?: boolean; webSearch?: boolean; onWebSearch?: (observation: HostedWebObservation) => void } = {}) {
    const provider=this.provider;
    const alias=provider.roles[role]||provider.roles.executor;
    const profile=provider.modelProfiles?.[alias] ?? (alias===provider.roles.executor ? provider.profile??{} : {});
    if(provider.kind==="kidos-gateway")throw new AgentError(errors.unavailable,"Install the protected KidOS model adapter.");
    if(provider.kind!=="litellm"&&profile.api==="responses"&&provider.kind!=="openai")throw new AgentError(errors.forbidden,"This product permits only Chat Completions for this provider.");
    if(provider.kind==="litellm" || profile.capabilities)validateLiteLlmModelProfile(alias,profile,true,options.requiresTools !== false,provider.endpoint);
    if(role==="vision" && profile.capabilities && !profile.capabilities.vision)
      throw new AgentError(errors.invalid,"Vision is not declared for the selected model alias.");
    const connection={endpoint:provider.endpoint,model:provider.roles[role]||provider.roles.executor,apiKey:this.credential||"ollama-local",authHeader:provider.authHeader};
    const desktopResponses = this.surface === "desktop" && provider.kind === "openai"
      && DESKTOP_OPENAI_RESPONSES_MODELS.test(alias);
    const responses=desktopResponses || provider.kind==="openai"&&options.webSearch===true || provider.kind==="litellm"&&resolveLiteLlmModelApi(connection.model,profile,connection.endpoint)==="responses";
    const timeout = options.timeout ?? MODEL_REQUEST_TIMEOUT_MS;
    const dispatcher = this.dispatcher(timeout);
    const common={model:connection.model,apiKey:connection.apiKey,streaming,disableStreaming:!streaming,maxRetries:options.maxRetries ?? 0,timeout,
      configuration:{baseURL:responses?responsesBaseUrl(connection,connection.model):chatCompletionsBaseUrl(connection),
        ...(this.credential&&provider.authHeader!=="authorization"?{defaultHeaders:{[provider.authHeader]:this.credential}}:{}),
        fetch:gatewayFetch(responses?responsesUrl(connection,connection.model):chatCompletionsUrl(connection),provider.authHeader!=="authorization",dispatcher,this.signal)}};
    const includeSearchSources = options.webSearch && options.onWebSearch ? ["web_search_call.action.sources"] : [];
    if (desktopResponses) {
      return withOfflineTokenCounting(new StatelessChatResponses({
        ...common, zdrEnabled: true, modelKwargs: { include: ["reasoning.encrypted_content", ...includeSearchSources] },
      }, profile.contextWindow, options.onWebSearch), alias);
    }
    if (responses)
      return withOfflineTokenCounting(new ContextualChatResponses({
        ...common, ...(includeSearchSources.length ? { modelKwargs: { include: includeSearchSources } } : {}),
      }, profile.contextWindow, options.onWebSearch), alias);
    return withOfflineTokenCounting(new ContextualChatCompletions({ ...common, ...chatCompletionsModelOptions(profile) }, profile.contextWindow), alias);
  }
  embeddingOptions(model: string, endpoint?: string) {
    validateProvider({ providers: [this.provider.kind] } as Registration, { ...this.provider, endpoint: endpoint || this.provider.endpoint });
    const connection = { endpoint: endpoint || this.provider.endpoint, model: this.provider.roles.executor };
    return { embeddingModel: model, embeddingsBaseUrl: embeddingsBaseUrl(connection, model, Boolean(endpoint)),
      apiKey: this.credential || "ollama-local",
      ...(this.credential && this.provider.authHeader !== "authorization" ? { defaultHeaders: { [this.provider.authHeader]: this.credential } } : {}),
      fetch: gatewayFetch(embeddingsUrl(connection, model, Boolean(endpoint)), this.provider.authHeader !== "authorization", this.dispatcher(), this.signal) };
  }
  async listModels(): Promise<string[]> {
    if (this.provider.kind === "kidos-gateway")
      throw new AgentError(errors.forbidden, "The protected KidOS catalog is managed by its system authority.");
    const url = `${this.provider.endpoint.replace(/\/$/, "")}/models`;
    const request = gatewayFetch(url, false, this.dispatcher(), this.signal, undefined, ["GET"]);
    const headers = new Headers({ accept: "application/json", "cache-control": "no-cache" });
    if (this.credential) {
      const header = this.provider.authHeader ?? "authorization";
      headers.set(header, header === "authorization" ? `Bearer ${this.credential}` : this.credential);
    }
    const response = await request(url, { method: "GET", headers });
    if (!response.ok) throw new Error(`Model catalog request failed with HTTP ${response.status}.`);
    const body = await response.json() as { data?: { id?: unknown }[]; models?: { name?: unknown; model?: unknown }[] };
    const aliases = Array.isArray(body.data)
      ? body.data.map((item) => item?.id)
      : Array.isArray(body.models) ? body.models.map((item) => item?.name ?? item?.model) : [];
    return [...new Set(aliases.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      .map((value) => value.trim()))].sort((left, right) => left.localeCompare(right));
  }
  async close(){await Promise.all([...this.dispatchers.values()].map(dispatcher => dispatcher.close()));}
}
