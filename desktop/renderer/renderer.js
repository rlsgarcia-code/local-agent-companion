import { resolveDesktopContextTarget } from "../context-policy.ts";
import { artifactPanel } from "./artifacts.js";
import { libraryPanel } from "./media.js";
import { workspaceMemoryPanel } from "./workspace-memory.js";
import { updateMarkdownContent } from "./message-markdown.ts";

const appState = {
  snapshot: null,
  activities: [],
  changes: [],
  draftMessages: new Map(),
  approval: null,
  approvalQueue: [],
  inspectorMode: "context",
  inspectorOpen: false,
  executionMode: "activity",
  executionOpen: false,
  sidebarCollapsed: localStorage.getItem("companion.sidebarCollapsed") === "true",
  threadQuery: "",
  recommendationBusy: false,
  settingsDraft: null,
  settingsBusy: false,
  catalogLoading: false,
  catalogError: "",
  recommendationNotice: null,
  selectedOutputs: null,
  contextLauncherOpen: false,
  webResearchBusy: false,
  sending: false,
  lastProgressAt: 0,
  currentDraftThread: null,
  displayedWorkspace: null,
  showingArchived: false,
  composerDrafts: new Map(),
  composerSources: new Map(),
  workspaceTree: {
    workspacePath: null,
    directories: new Map(),
    expanded: new Set([""]),
    loading: new Set(),
    errors: new Map()
  }
};

const SCROLL_STICK_THRESHOLD = 48;
let conversationPinnedToBottom = true;
let readerAnchorLocked = false;
let unseenConversationUpdates = 0;
const countedUnseenMessages = new Set();
const renderedMessageText = new WeakMap();
let pendingStreamFrame = 0;

const el = Object.fromEntries([
  "thread-list", "thread-search", "archived-history", "open-game-studio", "composer", "thread-archived", "restore-thread", "open-unbound-history", "new-thread", "workspace-button", "workspace-label", "ollama-dot", "ollama-label", "sidebar-collapse", "sidebar-reveal",
  "thread-title", "refresh-button", "model-button", "model-label", "web-research-toggle", "settings-button", "conversation", "welcome", "prompt",
  "runtime-button", "runtime-label", "runtime-popover", "close-runtimes", "context-button", "context-launcher",
  "jump-latest",
  "execution-status", "execution-stage", "execution-age", "execution-details", "execution-rail", "execution-rail-status", "execution-toggle", "execution-close", "execution-modes",
  "mode-control", "cancel-button", "send-button", "composer-hint", "attach-source", "composer-sources", "context-title", "run-pulse", "setup-panel", "setup-title", "setup-copy",
  "workspace-run-recovery", "workspace-run-title", "workspace-run-message", "open-workspace-run", "resume-workspace-run", "cancel-workspace-run",
  "thread-workspace-binding", "bind-thread-workspace", "workspace-files-shortcut",
  "setup-action", "activity-count", "activity-list",
  "activity-view", "context-view", "context-count", "context-close", "inspector-resizer", "context-open-form", "context-input",
  "workspace-files-view", "files-workspace-name", "files-workspace-path", "files-change-workspace", "workspace-tree", "workspace-tree-refresh", "workspace-tree-collapse",
  "run-consent", "run-summary", "preview-mode-button", "preview-count", "changes-mode-button", "surface-changes-count", "commands-mode-button", "commands-count", "surface-changes-view", "surface-change-list", "commands-view", "command-list",
  "context-external-toggle", "context-agent-toggle", "context-managed-browser-toggle", "context-tabs", "context-back", "context-forward", "context-reload",
  "context-address", "context-include", "context-browser-host", "context-empty",
  "privacy-title", "privacy-copy",
  "model-popover", "model-scrim", "close-models", "model-picker", "close-model-picker", "model-list", "refresh-picker-catalog", "pull-model-input", "pull-model-button", "pull-progress", "manual-pull", "theme-control",
  "active-model-roles", "active-model-status", "engine-status", "engine-detail", "restart-engine",
  "provider-settings", "provider-advanced", "provider-model-row", "active-provider-summary", "environment-advanced",
  "model-provider", "model-selection-mode", "model-optimization-profile", "openai-key-row", "openai-key", "clear-openai-key",
  "web-research-enabled", "web-research-context", "web-research-domains", "web-research-connector",
  "refresh-model-catalog", "provider-catalog-status", "provider-model-picker", "provider-role-editor", "provider-model-options", "role-executor", "role-planner", "role-evaluator", "role-vision", "role-embedding", "save-model-settings", "model-settings-status", "model-advisor",
  "active-model-roles", "active-model-status", "model-context-form", "model-context-alias", "model-context-tokens", "model-context-save", "model-context-status",
  "recommend-models", "cancel-recommendation", "docker-sandbox-toggle", "prepare-docker", "docker-sandbox-status", "public-catalog-toggle", "refresh-public-catalog", "public-catalog-status", "advisor-progress",
  "advisor-progress-title", "advisor-progress-detail", "recommendation", "recommendation-machine",
  "recommendation-roles", "recommendation-downloads", "recommendation-installed", "recommendation-installed-roles", "recommendation-installed-downloads", "recommendation-warnings", "recommendation-candidates",
  "recommendation-docker", "recommendation-docker-image", "recommendation-docker-reason", "recommendation-docker-command",
  "recommendation-candidate-list", "recommendation-status", "apply-recommendation", "apply-installed-recommendation", "pull-recommended", "reanalyze-models",
  "approval-modal", "approval-title", "approval-detail", "approval-guidance", "approval-auto-note", "deny-approval", "approve-for-me", "allow-approval", "toast"
].map((id) => [id, document.getElementById(id)]));

const environmentNames={"assistant":"Assistente","game-design":"Game Design",media:"Músicas e Vídeos",creation:"Criação de Mídia"};
const environmentControl=document.getElementById("environment");
const environmentButtons = document.querySelectorAll(".environment-switcher [data-environment]");
for (const button of environmentButtons) {
  button.addEventListener("click", () => {
    chooseEnvironment(button.dataset.environment).catch(error => { render(); showError(error); });
  });
}

async function chooseEnvironment(value,items){
  const threadId=appState.snapshot.activeThreadId;
  const next=await window.companion.setEnvironment(threadId,value);
  if(next.activeThreadId!==threadId || appState.snapshot.activeThreadId!==threadId)return;
  appState.snapshot=next;
  render();
  if(items){
    el.prompt.value+=[el.prompt.value?"\n":"","Seleção da biblioteca (dados de referência) ",JSON.stringify(items)].join("");
    resizePrompt();
  }
  if(value==="media")setInspectorMode("library");
  if(value==="creation")setInspectorMode("artifacts");
  el.prompt.focus();
}
environmentControl.onchange=()=>chooseEnvironment(environmentControl.value).catch(e=>{render();showError(e);});
const artifacts=artifactPanel(()=>appState.snapshot,()=>setInspectorMode("artifacts"),showError);
document.getElementById("creation-settings").onclick=()=>{
  setSettingsSheetOpen(false);
  setInspectorMode("artifacts");
  artifacts.catalog();
};
const library=libraryPanel(()=>setInspectorMode("library"),showError,items=>chooseEnvironment("media",items));
const memoryPanel = workspaceMemoryPanel(openMessageLink, selectMemoryThread);

async function selectMemoryThread(id, valid) {
  if (!appState.snapshot.threads.some(thread => thread.id === id))
    throw new Error("Conversa indisponível no histórico deste workspace.");
  const next = await window.companion.selectThread(id);
  if (!valid()) return;
  appState.selectedOutputs = null;
  appState.snapshot = next;
  appState.activities = [];
  appState.changes = [];
  render({ type: "reset" });
}
initialize().catch(showError);
document.getElementById("open-game-studio").addEventListener("click",async(event)=>{const button=event.currentTarget;button.disabled=true;try{await window.companion.openGameStudio();}catch(error){showError(error);}finally{button.disabled=Boolean(appState.snapshot?.threads.find(thread=>thread.id===appState.snapshot.activeThreadId)?.archived);}});

async function initialize() {
  applyUiPreferences();
  appState.snapshot = await window.companion.snapshot();
  if (appState.snapshot.running) {
    appState.lastProgressAt = Date.now();
    appState.executionOpen = true;
  }
  render();
  const contextObserver = new ResizeObserver(syncContextBounds);
  contextObserver.observe(el["context-browser-host"]);
  const memoryDialog = document.getElementById("memory-entry");
  new MutationObserver(syncContextBounds).observe(memoryDialog, { attributeFilter: ["open"] });
  window.addEventListener("resize", syncContextBounds);
  window.companion.onEvent(handleEvent);
  window.companion.onApproval(showApproval);
  setInterval(renderComposerStatus, 1000);
  void window.companion.pendingApprovals().then(items => items.forEach(showApproval)).catch(showError);
  window.companion.onPullProgress((progress) => {
    const message = progress.error || `${progress.model} · ${progress.line}`;
    el["pull-progress"].textContent = message;
    if (progress.model.startsWith("Docker · ")) el["docker-sandbox-status"].textContent = message;
    if (!el.recommendation.classList.contains("hidden")) {
      setRecommendationNotice(message, progress.error ? "error" : progress.done ? "success" : "active");
    }
  });
}

function handleEvent(event) {
  let conversationEffect = null;
  if (event.type === "run-state") {
    if (appState.snapshot.runState !== event.state) appState.lastProgressAt = Date.now();
    appState.snapshot.runState = event.state;
    appState.snapshot.running = Boolean(event.state && !["completed", "failed", "cancelled"].includes(event.state));
  }
  if (event.type === "snapshot") appState.snapshot = event.snapshot;
  if (event.type === "context-snapshot") appState.snapshot.context = event.snapshot;
  if (event.type === "context-focus") {
    appState.inspectorMode = "preview";
    appState.inspectorOpen = true;
  }
  if (event.type === "run-start") {
    appState.lastProgressAt = Date.now();
    appState.activities = [];
    appState.changes = [];
    appState.selectedOutputs = null;
    appState.snapshot.running = true;
    appState.executionMode = "activity";
    appState.executionOpen = true;
    const thread = appState.snapshot.threads.find((candidate) => candidate.id === event.threadId);
    if (thread && !thread.messages.some((message) => message.id === event.message.id)) {
      thread.messages.push(event.message);
      thread.updatedAt = Date.now();
      if (thread.messages.filter((message) => message.role === "user").length === 1) {
        thread.title = event.message.text.replace(/\s+/g, " ").trim().slice(0, 48) || "Nova conversa";
      }
    }
    appState.draftMessages.set(event.threadId, { id: event.assistantMessageId, role: "assistant", text: "", status: "streaming", createdAt: Date.now(), executionSteps: [] });
    conversationEffect = { type: "anchor-request", messageId: event.message.id };
  }
  if (event.type === "assistant-delta") {
    appState.lastProgressAt = Date.now();
    const draft = appState.draftMessages.get(event.threadId) || { id: event.messageId, role: "assistant", text: "", status: "streaming", createdAt: Date.now(), executionSteps: [] };
    draft.id = event.messageId;
    draft.text += event.delta;
    appState.draftMessages.set(event.threadId, draft);
    scheduleStreamRender();
    return;
  }
  if (event.type === "assistant-step") {
    const draft = appState.draftMessages.get(event.threadId);
    if (draft) {
      draft.executionSteps ||= [];
      const existing = draft.executionSteps.findIndex((step) => step.id === event.step.id);
      if (existing >= 0) draft.executionSteps.splice(existing, 1, event.step);
      else draft.executionSteps.push(event.step);
    }
  }
  if (event.type === "assistant-reset") {
    const draft = appState.draftMessages.get(event.threadId);
    if (draft) {
      const text = draft.text.trim();
      draft.executionSteps ||= [];
      if (text && draft.executionSteps.at(-1)?.text !== text) {
        draft.executionSteps.push({ id: crypto.randomUUID(), text, createdAt: Date.now() });
      }
      draft.text = "";
    }
  }
  if (event.type === "assistant-complete") {
    if (event.threadId === appState.snapshot.activeThreadId && event.message.status === "failed") {
      appState.activities = appState.activities.map(activity =>
        activity.status === "active" ? { ...activity, status: "failed" } : activity);
    }
    if (event.message.humanInput) {
      appState.executionOpen = true;
    }
    appState.draftMessages.delete(event.threadId);
    appState.changes = event.changes;
    const thread = appState.snapshot.threads.find((candidate) => candidate.id === event.threadId);
    if (thread) {
      const existing = thread.messages.findIndex((message) => message.id === event.message.id);
      if (existing >= 0) thread.messages[existing] = event.message;
      else thread.messages.push(event.message);
    }
    conversationEffect = { type: "complete", messageId: event.message.id };
  }
  if (event.type === "activity") {
    appState.lastProgressAt = Date.now();
    const existing = appState.activities.findIndex((activity) => activity.id === event.activity.id);
    if (existing >= 0) appState.activities.splice(existing, 1, { ...appState.activities[existing], ...event.activity });
    else appState.activities.unshift(event.activity);
    appState.activities = appState.activities.slice(0, 40);
    if (event.activity.memoryId) memoryPanel.refreshEntry(event.activity.memoryId);
  }
  if (event.type === "run-error") {
    appState.draftMessages.delete(event.threadId);
    showError(event.message);
  }
  if (event.type === "run-done") {
    appState.snapshot.running = false;
    memoryPanel.refresh();
    artifacts.refresh();
    readerAnchorLocked = false;
    appState.approvalQueue = [];
    if (appState.approval) {
      appState.approval = null;
      el["approval-modal"].classList.add("hidden");
    }
  }
  render(conversationEffect);
  if(event.type==="assistant-complete")artifacts.refresh();
}

function scheduleStreamRender() {
  if (pendingStreamFrame) return;
  pendingStreamFrame = requestAnimationFrame(() => {
    pendingStreamFrame = 0;
    const thread = appState.snapshot.threads.find((candidate) => candidate.id === appState.snapshot.activeThreadId);
    const draft = thread && appState.draftMessages.get(thread.id);
    if (!draft) return;
    const effect = { type: "stream", messageId: draft.id };
    const article = el.conversation.querySelector(`.message[data-message-id="${CSS.escape(draft.id)}"]`);
    if (article) {
      updateMessageElement(article, draft);
      applyConversationEffect(effect);
    } else {
      renderConversation(thread, effect);
    }
    renderComposerStatus();
  });
}

function render(conversationEffect = null) {
  const snapshot = appState.snapshot;
  if (!snapshot) return;
  if (appState.displayedWorkspace !== snapshot.workspacePath) {
    appState.displayedWorkspace = snapshot.workspacePath;
    appState.showingArchived = false;
    appState.activities = [];
    appState.changes = [];
    appState.selectedOutputs = null;
    appState.lastProgressAt = snapshot.running ? Date.now() : 0;
    appState.executionMode = "activity";
    if (appState.inspectorMode === "preview") appState.inspectorMode = "context";
    appState.threadQuery = "";
    el["thread-search"].value = "";
    el["thread-list"].scrollTop = 0;
    resetConversationScroll();
    conversationEffect = { type: "reset" };
  }
  const active = snapshot.threads.find((thread) =>
    thread.id === snapshot.activeThreadId && (thread.workspacePath ?? "") === snapshot.workspacePath);
  const shell = document.querySelector(".app-shell");
  shell.classList.toggle("inspector-open", appState.inspectorOpen);
  shell.classList.toggle("execution-open", appState.executionOpen);
  shell.classList.toggle("sidebar-collapsed", appState.sidebarCollapsed);
  syncWorkspaceTreeIdentity(snapshot.workspacePath);
  const atHome=Boolean(snapshot.homeWorkspace&&snapshot.workspacePath===snapshot.homeWorkspace);
  const filesShortcut = el["workspace-files-shortcut"];
  filesShortcut.title = atHome ? "Arquivos da Home" : "Arquivos do projeto";
  filesShortcut.setAttribute("aria-label", filesShortcut.title);
  filesShortcut.querySelector("strong").textContent = filesShortcut.title;
  const welcome=el.welcome;
  if(welcome){
    welcome.querySelector(".eyebrow").textContent=atHome?"HOME":"SEU PROJETO";
    welcome.querySelector("h2").textContent=atHome?"Como posso ajudar?":"O que vamos construir?";
    welcome.querySelector("h2 + p").textContent=atHome?"Comece aqui ou escolha um projeto na barra lateral.":"Trabalhe com os arquivos do projeto selecionado.";
    welcome.querySelector(".prompt-row").classList.toggle("hidden",atHome);
  }
  const homeButton=document.getElementById("select-home");
  homeButton.classList.toggle("hidden", !snapshot.homeWorkspace || atHome);
  homeButton.disabled=snapshot.running||appState.sending;
  for(const b of document.querySelectorAll('[data-inspector-mode="library"],[data-context-destination="library"],[data-memory-kind="personal"]'))b.classList.toggle("hidden",!snapshot.homeWorkspace);
  if(!snapshot.homeWorkspace&&appState.inspectorMode==="library")appState.inspectorMode="files";
  el["workspace-label"].textContent = atHome?"Home":snapshot.workspacePath ? basename(snapshot.workspacePath) : "Escolher projeto";
  el["workspace-label"].title = snapshot.workspacePath || "";
  el["workspace-button"].title = "Trocar workspace · " + el["workspace-label"].textContent;
  el["workspace-button"].setAttribute("aria-label", el["workspace-button"].title);
  el["workspace-button"].disabled = snapshot.running || appState.sending;
  el["files-change-workspace"].disabled = snapshot.running || appState.sending;
  const hosted = snapshot.modelProvider === "openai";
  el["ollama-dot"].classList.toggle("online", hosted ? snapshot.openAiKeyStored : snapshot.ollama.connected);
  el["ollama-label"].textContent = hosted
    ? snapshot.openAiKeyStored ? "OpenAI · Chave salva" : "OpenAI · Configure a chave"
    : snapshot.ollama.connected ? `Ollama ${snapshot.ollama.version || "conectado"}` : "Ollama desconectado";
  el["ollama-dot"].title = el["ollama-label"].textContent;
  el["model-label"].textContent = `${snapshot.modelProvider === "openai" ? "OpenAI" : "Ollama"} · ${snapshot.modelRoles?.executor || "Escolher modelo"}`;
  renderWebResearchToggle(snapshot);
  el["runtime-label"].textContent = snapshot.agentRuntime === "deep" ? "Deep Agent" : "Agente padrão";
  el["thread-title"].textContent = active?.title || "Nova conversa";
  renderThreadList();
  el["open-unbound-history"].classList.toggle("hidden", !snapshot.workspacePath || !snapshot.hasUnboundHistory);
  el["open-unbound-history"].disabled = snapshot.running || appState.sending;
  renderConversation(active, conversationEffect);
  el["cancel-button"].classList.toggle("hidden", !snapshot.running && !appState.sending);
  const consent = el["run-consent"];
  if (snapshot.activeThreadId !== appState.currentDraftThread || consent.dataset.workspace !== (snapshot.workspacePath || "")) {
    el["context-input"].value = "";
    consent.checked = false;
  }
  if (snapshot.mode === "plan") consent.checked = false;
  consent.dataset.workspace = snapshot.workspacePath || "";
  consent.disabled = snapshot.mode === "plan" || snapshot.running || appState.sending;
  if (snapshot.activeThreadId !== appState.currentDraftThread) {
    if (appState.currentDraftThread) appState.composerDrafts.set(appState.currentDraftThread, el.prompt.value);
    appState.currentDraftThread = snapshot.activeThreadId;
    el.prompt.value = appState.composerDrafts.get(snapshot.activeThreadId) || "";
    resizePrompt();
  }
  const archived = Boolean(active?.archived);
  const chosen=active?.environment||"assistant";
  environmentControl.value=chosen;
  environmentControl.disabled=archived||!snapshot.environmentsEnabled;
  environmentControl.options[3].disabled=!snapshot.workspacePath;
  environmentControl.options[1].disabled=!snapshot.workspacePath;
  environmentControl.options[2].disabled=!snapshot.homeWorkspace;
  for (const button of environmentButtons) {
    const value = button.dataset.environment;
    const option = environmentControl.querySelector(`option[value="${value}"]`);
    button.disabled = environmentControl.disabled || option.disabled;
    button.setAttribute("aria-pressed", String(chosen === value));
  }
  document.getElementById("home-discuss").hidden=!snapshot.environmentsEnabled||archived;
  const last=active?.messages.findLast(m=>m.role==="user");
  const current=last?.environment||"assistant";
  const changing=(snapshot.running||snapshot.workspaceRun?.busy)&&last&&current!==chosen;
  document.getElementById("environment-run").textContent=!snapshot.environmentsEnabled?"Motor legado":changing?"Próxima rodada · em curso " + environmentNames[current]:"";
  el.prompt.placeholder=chosen==="creation"?"Descreva a cena, a imagem ou o som que você imaginou…":chosen==="game-design"?"Descreva o jogo ou a alteração desejada…":chosen==="media"?"Pesquise, organize ou reproduza sua mídia…":"Peça uma análise, alteração ou investigação…";
  const needsBinding = Boolean(active?.messages.length && !active.workspacePath && !archived);
  el.composer.classList.toggle("hidden", archived);
  el["thread-archived"].classList.toggle("hidden", !archived);
  el["restore-thread"].disabled = snapshot.running || appState.sending;
  el["open-game-studio"].disabled = archived;
  el["attach-source"].disabled = snapshot.running || appState.sending || needsBinding || archived;
  renderComposerSources();
  el["thread-workspace-binding"].classList.toggle("hidden", !needsBinding);
  el["bind-thread-workspace"].disabled = snapshot.running || appState.sending;
  el["new-thread"].disabled = snapshot.running || appState.sending;
  el["send-button"].disabled = snapshot.running || appState.sending || needsBinding || archived || Boolean(snapshot.workspaceRun?.busy);
  renderWorkspaceRunRecovery(snapshot);
  renderModels();
  renderRecommendation();
  renderInspector();
  renderContext();
  document.querySelectorAll("[data-mode]").forEach((button) => button.classList.toggle("active", button.dataset.mode === snapshot.mode));
  document.querySelectorAll("[data-runtime]").forEach((button) => button.classList.toggle("active", button.dataset.runtime === snapshot.agentRuntime));
  const activeContext = snapshot.context?.tabs.find((tab) => tab.id === snapshot.context.activeTabId);
  const inspectorTitles = {
    context: activeContext?.title || "Páginas e pesquisa",
    preview: activeContext?.title || "Preview local",
    files: snapshot.workspacePath ? basename(snapshot.workspacePath) : "Arquivos do workspace",
    artifacts:"Artefatos",
    library:"Biblioteca de mídia",
    memory: "Memória do workspace"
  };
  el["context-title"].textContent = inspectorTitles[appState.inspectorMode];
  renderComposerStatus();
  el["run-pulse"].classList.toggle("active", snapshot.running && (!snapshot.runState || snapshot.runState === "running"));
}

function partialDelivery(message) {
  if (message?.role === "assistant" && message.status === "failed" && message.outcome === "blocked")
    return message.outputs?.report?.partialBatch;
}

function renderComposerStatus() {
  const snapshot = appState.snapshot;
  const active = Boolean(snapshot && (snapshot.running || appState.sending));
  el["execution-status"].classList.toggle("hidden", !active);
  const thread = snapshot?.threads.find(item => item.id === snapshot.activeThreadId);
  const last = thread?.messages.at(-1);
  const report = !active && last?.role === "assistant" ? last.outputs?.report : undefined;
  const objective = active ? appState.activities.find(item => item.phase === "interpretation" && item.status === "complete")?.detail : report?.objective;
  const summary = [objective, ...(report?.criteria || []).map(item => "• " + item)];
  const batch = !active && partialDelivery(last);
  if (batch) {
    summary.push("Entrega parcial · " + batch.available + " de " + (batch.available + batch.skipped) + " itens disponíveis",
      batch.playbackStarted ? "Reprodução iniciada" : "", report.pending);
  } else if (report) summary.push(report.artifacts.length + " arquivo(s) · " + report.checks.length + " comando(s)", report.pending);
  if (report?.validations?.length) {
    const confirmed = report.validations.filter(item => item.proof?.accepted).length;
    summary.push(confirmed + " verificação(ões) confirmada(s) · " + report.validations.length + " tentativa(s)");
  }
  if (!active) {
    appState.waitSince = undefined;
    el["run-summary"].textContent = summary.filter(Boolean).join("\n");
    el["execution-rail-status"].textContent = snapshot?.workspaceRun?.busy ? "Execução preservada" : "";
    return;
  }
  const waiting = snapshot.runState?.startsWith("awaiting_");
  const currentActivity = appState.activities.find((activity) => activity.status === "active" && activity.phase !== undefined)
    || appState.activities.find((activity) => activity.status === "active");
  const draft = appState.draftMessages.get(snapshot.activeThreadId);
  const stage = ({
    awaiting_approval: "Aguardando sua aprovação",
    awaiting_input: "Aguardando sua direção",
    awaiting_host: "Aguardando o aplicativo",
    awaiting_credentials: "Aguardando credenciais",
    awaiting_reconciliation: "Verificando o resultado",
    cancelling: "Interrompendo",
  })[snapshot.runState] || (currentActivity?.phase === "verification" ? activityTitle(currentActivity)
    : draft?.text && currentActivity?.kind === "thinking" ? "Respondendo"
    : currentActivity ? activityTitle(currentActivity)
    : snapshot.running ? "Agente trabalhando" : "Preparando o pedido");
  const seconds = appState.lastProgressAt ? Math.max(0, Math.floor((Date.now() - appState.lastProgressAt) / 1000)) : 0;
  const elapsed = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
  if (el["execution-stage"].textContent !== stage) el["execution-stage"].textContent = stage;
  if (el["execution-rail-status"].textContent !== stage) el["execution-rail-status"].textContent = stage;
  if (waiting || appState.approval) {
    appState.waitSince ??= Date.now();
    const count = appState.approval ? appState.approvalQueue.length + 1 : 0;
    summary.push((count ? count + " aprovação(ões) · " : stage + " · ") + Math.floor((Date.now() - appState.waitSince) / 1000) + " s");
  } else appState.waitSince = undefined;
  summary.push(draft?.executionSteps?.at(-1)?.text.slice(0, 320));
  const next = summary.filter(Boolean).join("\n");
  if (el["run-summary"].textContent !== next) el["run-summary"].textContent = next;
  el["execution-age"].textContent = seconds >= 5 && !waiting ? `${elapsed} sem atualização` : "";
}

function renderComposerSources() {
  const threadId = appState.snapshot.activeThreadId;
  const sources = appState.composerSources.get(threadId) || [];
  el["composer-sources"].replaceChildren(...sources.map((source, index) => {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "context-include";
    remove.textContent = `${source.name} ×`;
    remove.setAttribute("aria-label", `Remover ${source.name}`);
    remove.addEventListener("click", () => {
      appState.composerSources.set(threadId, sources.filter((_, item) => item !== index));
      renderComposerSources();
    });
    return remove;
  }));
}

function renderWebResearchToggle(snapshot) {
  const button = el["web-research-toggle"];
  const enabled = snapshot.webResearch?.enabled === true;
  const blocked = snapshot.running || Boolean(snapshot.workspaceRun?.busy);
  button.classList.toggle("active", enabled);
  button.setAttribute("aria-pressed", String(enabled));
  button.setAttribute("aria-busy", String(appState.webResearchBusy));
  button.disabled = appState.webResearchBusy || blocked;
  button.querySelector("span").textContent = appState.webResearchBusy ? "Web…" : "Web";
  const state = enabled ? "ativada" : "desativada";
  const action = enabled ? "desativar" : "ativar";
  const blockedDetail = blocked ? " Conclua ou retome a execução atual para mudar." : ` Clique para ${action}.`;
  button.title = `Pesquisa web do agente ${state}.${blockedDetail} A navegação em páginas é autorizada separadamente.`;
  button.setAttribute("aria-label", `Pesquisa web ${state}. ${blocked ? "Indisponível durante uma execução." : `Clique para ${action}.`}`);
}

function renderWorkspaceRunRecovery(snapshot) {
  const blocker = snapshot.workspaceRun;
  const visible = Boolean(blocker?.busy && !snapshot.running);
  el["workspace-run-recovery"].classList.toggle("hidden", !visible);
  if (!visible) {
    el["composer-hint"].textContent = "Enter para enviar · Shift+Enter para nova linha";
    return;
  }
  const owned = blocker.owned === true;
  const uncertain = blocker.state === "awaiting_reconciliation";
  el["workspace-run-title"].textContent = !owned
    ? "Projeto em uso por outro cliente"
    : uncertain
    ? "Execução com resultado incerto"
    : "Execução preservada";
  el["workspace-run-message"].textContent = !owned
    ? "Finalize ou recupere a execução no aplicativo que a iniciou antes de continuar aqui."
    : uncertain
    ? "Uma operação pode ter sido executada, mas o recibo final não chegou. Abra a conversa ou cancele conscientemente; o Companion não repetirá a operação."
    : "A conversa anterior ainda pode continuar do checkpoint salvo. Abra-a, retome-a ou cancele-a antes de iniciar outra solicitação neste projeto.";
  el["open-workspace-run"].classList.toggle("hidden", !owned || !blocker.threadId);
  el["resume-workspace-run"].classList.toggle("hidden", !owned || uncertain);
  el["cancel-workspace-run"].classList.toggle("hidden", !owned);
  el["composer-hint"].textContent = owned ? "Resolva a execução preservada para enviar" : "Projeto ocupado em outro cliente";
}

function renderThreadList() {
  const { threads, activeThreadId, workspacePath } = appState.snapshot;
  const query = appState.threadQuery.trim().toLocaleLowerCase("pt-BR");
  const scoped = threads.filter(thread => (thread.workspacePath ?? "") === workspacePath);
  const hasArchive = scoped.some(thread => thread.archived);
  if (!hasArchive) appState.showingArchived = false;
  el["archived-history"].classList.toggle("hidden", !hasArchive);
  el["archived-history"].setAttribute("aria-pressed", String(appState.showingArchived));
  el["archived-history"].textContent = appState.showingArchived ? "Voltar às conversas" : "Arquivadas";
  const filtered = scoped.filter(thread => Boolean(thread.archived) === appState.showingArchived &&
    thread.title.toLocaleLowerCase("pt-BR").includes(query));
  const groups = appState.showingArchived ? [["ARQUIVADAS", filtered]] : [
    ["FIXADAS", filtered.filter(thread => thread.pinned)],
    [workspacePath&&workspacePath===appState.snapshot.homeWorkspace?"HOME":workspacePath ? "PROJETO ATUAL" : "SEM PASTA", filtered.filter(thread => !thread.pinned)],
  ];
  const nodes = groups.flatMap(([label, values]) => {
    if (!values.length) return [];
    const heading = document.createElement("p");
    heading.className = "thread-group-label";
    heading.textContent = label;
    return [heading, ...values.map((thread) => threadButton(thread, activeThreadId))];
  });
  if (!nodes.length) nodes.push(paragraph(query ? "Nenhuma conversa encontrada." : "Nenhuma conversa.", "thread-empty"));
  el["thread-list"].replaceChildren(...nodes);
}

function threadButton(thread, activeThreadId) {
  const row = document.createElement("div");
  row.className = `thread-row${thread.id === activeThreadId ? " active" : ""}`;
  const button = document.createElement("button");
  button.className = "thread-item";
  if (thread.pinned && !thread.archived) {
    const marker = document.createElement("span");
    marker.className = "thread-pinned";
    marker.textContent = "◆";
    marker.setAttribute("aria-hidden", "true");
    button.append(marker);
  }
  button.append(thread.title);
  button.title = thread.workspacePath || "Conversa antiga sem pasta confirmada";
  button.disabled = (appState.snapshot.running || appState.sending) && thread.id !== activeThreadId;
  const small = document.createElement("small");
  small.textContent = relativeTime(thread.updatedAt);
  button.append(small);
  button.addEventListener("click", async () => {
    try {
      appState.selectedOutputs = null;
      appState.snapshot = await window.companion.selectThread(thread.id);
      appState.activities = [];
      appState.changes = [];
      render({ type: "reset" });
    } catch (error) { showError(error); }
  });
  const menu = document.createElement("button");
  menu.type = "button";
  menu.className = "thread-menu";
  menu.dataset.threadId = thread.id;
  menu.textContent = "⋯";
  menu.title = "Opções da conversa";
  menu.setAttribute("aria-label", `Opções da conversa: ${thread.title}`);
  menu.setAttribute("aria-haspopup", "menu");
  async function openMenu() {
    try {
      applyThreadHistorySnapshot(await window.companion.openThreadMenu(thread.id), thread.id);
      el["thread-list"].querySelector(`.thread-menu[data-thread-id="${CSS.escape(thread.id)}"]`)?.focus();
    } catch (error) { showError(error); }
  }
  menu.addEventListener("click", openMenu);
  row.addEventListener("contextmenu", event => { event.preventDefault(); void openMenu(); });
  row.append(button, menu);
  return row;
}

function applyThreadHistorySnapshot(snapshot, targetId) {
  const previous = appState.snapshot.activeThreadId;
  if (snapshot.workspacePath !== appState.snapshot.workspacePath) {
    appState.snapshot = snapshot;
    render({ type: "reset" });
    return;
  }
  if (snapshot.activeThreadId !== previous) {
    const active = snapshot.threads.find(thread => thread.id === snapshot.activeThreadId);
    appState.showingArchived = Boolean(active?.archived);
    appState.selectedOutputs = null;
    appState.activities = [];
    appState.changes = [];
  }
  const currentIds = new Set(snapshot.threads.map(thread => thread.id));
  if (!currentIds.has(appState.currentDraftThread)) appState.currentDraftThread = null;
  if (targetId && !currentIds.has(targetId)) {
    appState.composerDrafts.delete(targetId);
    appState.composerSources.delete(targetId);
    appState.draftMessages.delete(targetId);
  }
  appState.snapshot = snapshot;
  render({ type: "reset" });
}

function renderConversation(thread, effect) {
  const messages = [...(thread?.messages || [])];
  const draft = thread ? appState.draftMessages.get(thread.id) : null;
  if (draft) {
    const index = messages.findIndex((message) => message.id === draft.id);
    if (index >= 0) messages[index] = draft;
    else messages.push(draft);
  }
  el.welcome.classList.toggle("hidden", messages.length > 0);
  const existing = new Map([...el.conversation.querySelectorAll(".message")].map((node) => [node.dataset.messageId, node]));
  const existingStepGroups = new Map([...el.conversation.querySelectorAll(".run-steps")].map((node) => [node.dataset.messageId, node]));
  const existingOutputGroups = new Map([...el.conversation.querySelectorAll(".message-outputs")].map((node) => [node.dataset.messageId, node]));
  const existingDecisionGroups = new Map([...el.conversation.querySelectorAll(".decision-request")].map((node) => [node.dataset.messageId, node]));
  const desiredIds = new Set(messages.map((message) => message.id));
  for (const [id, node] of existing) if (!desiredIds.has(id)) node.remove();
  for (const [id, node] of existingStepGroups) if (!desiredIds.has(id)) node.remove();
  for (const [id, node] of existingOutputGroups) if (!desiredIds.has(id)) node.remove();
  for (const [id, node] of existingDecisionGroups) if (!desiredIds.has(id)) node.remove();
  let position = el.welcome.nextSibling;
  for (const [messageIndex, message] of messages.entries()) {
    const steps = message.role === "assistant" && Array.isArray(message.executionSteps) ? message.executionSteps : [];
    let stepGroup = existingStepGroups.get(message.id);
    if (steps.length) {
      if (!stepGroup) stepGroup = createExecutionStepsElement(message.id);
      updateExecutionStepsElement(stepGroup, steps, message.status === "streaming");
      if (stepGroup !== position) el.conversation.insertBefore(stepGroup, position);
      position = stepGroup.nextSibling;
    } else {
      if (stepGroup && stepGroup === position) position = stepGroup.nextSibling;
      stepGroup?.remove();
    }
    let article = existing.get(message.id);
    if (!article) article = createMessageElement(message);
    updateMessageElement(article, message, appState.snapshot.running);
    if (article !== position) el.conversation.insertBefore(article, position);
    position = article.nextSibling;
    let decision = existingDecisionGroups.get(message.id);
    if (message.role === "assistant" && message.humanInput) {
      if (!decision) decision = createDecisionRequestElement(message.id);
      updateHumanInputElement(decision, message.humanInput);
      if (decision !== position) el.conversation.insertBefore(decision, position);
      position = decision.nextSibling;
    } else if (message.role === "assistant" && message.browserBlocker && messageIndex === messages.length - 1) {
      if (!decision) decision = createDecisionRequestElement(message.id);
      updateBrowserContinuation(decision, message);
      if (decision !== position) el.conversation.insertBefore(decision, position);
      position = decision.nextSibling;
    } else if (message.role === "assistant" && message.decisionRequest) {
      if (!decision) decision = createDecisionRequestElement(message.id);
      const answered = messages.slice(messageIndex + 1).some((candidate) => candidate.role === "user");
      updateDecisionRequestElement(decision, message.decisionRequest, answered);
      if (decision !== position) el.conversation.insertBefore(decision, position);
      position = decision.nextSibling;
    } else {
      if (decision && decision === position) position = decision.nextSibling;
      decision?.remove();
    }
    let outputs = existingOutputGroups.get(message.id);
    if (message.role === "assistant" && message.outputs && outputDescriptors(message.outputs).length) {
      if (!outputs) outputs = createMessageOutputsElement(message.id);
      updateMessageOutputsElement(outputs, message.outputs);
      if (outputs !== position) el.conversation.insertBefore(outputs, position);
      position = outputs.nextSibling;
    } else {
      if (outputs && outputs === position) position = outputs.nextSibling;
      outputs?.remove();
    }
  }
  applyConversationEffect(effect);
}

function createDecisionRequestElement(messageId) {
  const section = document.createElement("section");
  section.className = "decision-request";
  section.dataset.messageId = messageId;
  section.setAttribute("aria-label", "Escolha a próxima direção");
  return section;
}

function updateHumanInputElement(section, interaction) {
  const request = interaction.request;
  const answered = Boolean(interaction.response);
  const signature = `human:${JSON.stringify(interaction)}:${section.classList.contains("submitting")}`;
  if (section.dataset.signature === signature) return;
  section.dataset.signature = signature;
  section.classList.toggle("answered", answered);
  const eyebrow = paragraph(answered ? "DIREÇÃO RESPONDIDA" : "ESCOLHA A DIREÇÃO", "decision-eyebrow");
  const options = document.createElement("div");
  options.className = "decision-options";
  for (const [index, option] of request.options.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "decision-option";
    button.disabled = answered;
    if (interaction.response?.kind === "option" && interaction.response.optionId === option.id) button.classList.add("selected");
    const mark = document.createElement("span");
    mark.className = "decision-option-mark";
    mark.textContent = String(index + 1);
    const copy = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = option.label;
    if (option.recommended) {
      const recommended = document.createElement("em");
      recommended.textContent = "Recomendado";
      title.append(recommended);
    }
    const description = document.createElement("small");
    description.textContent = option.description;
    copy.append(title, description);
    button.append(mark, copy);
    button.addEventListener("click", () => void submitHumanInput(interaction.interruptId, { kind: "option", optionId: option.id }, section));
    options.append(button);
  }
  const custom = document.createElement("div");
  custom.className = "decision-custom";
  if (interaction.response?.kind === "freeform") {
    custom.append(paragraph(interaction.response.text, "decision-custom-answer"));
  } else if (!answered) {
    const customToggle = document.createElement("button");
    customToggle.type = "button";
    customToggle.className = "decision-custom-toggle";
    customToggle.textContent = "＋ Outra direção";
    const customForm = document.createElement("form");
    customForm.className = "decision-custom-form hidden";
    const input = document.createElement("textarea");
    input.rows = 2;
    input.maxLength = 2_000;
    input.placeholder = "Diga o que deve ser priorizado ou como o alvo deve mudar…";
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Enviar direção";
    customForm.append(input, submit);
    customToggle.addEventListener("click", () => { customToggle.classList.add("hidden"); customForm.classList.remove("hidden"); input.focus(); });
    customForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (input.value.trim()) void submitHumanInput(interaction.interruptId, { kind: "freeform", text: input.value.trim() }, section);
    });
    custom.append(customToggle, customForm);
  }
  section.replaceChildren(eyebrow, options, custom);
}

async function submitHumanInput(interruptId, response, section) {
  if (!interruptId || section.classList.contains("submitting")) return;
  section.classList.add("submitting");
  section.querySelectorAll("button, textarea").forEach((control) => { control.disabled = true; });
  try {
    appState.snapshot = await window.companion.answerHumanInput(interruptId, response);
    render();
  } catch (error) {
    section.querySelectorAll("button, textarea").forEach((control) => { control.disabled = false; });
    showError(error);
  } finally {
    section.classList.remove("submitting");
  }
}

function updateDecisionRequestElement(section, request, answered) {
  const unavailable = answered || appState.snapshot.running || appState.snapshot.workspaceRun?.busy;
  const signature = `${JSON.stringify(request)}:${unavailable}:${answered}`;
  if (section.dataset.signature === signature) return;
  section.dataset.signature = signature;
  section.classList.toggle("answered", answered);
  const eyebrow = paragraph(answered ? "DIREÇÃO RESPONDIDA" : "ESCOLHA A DIREÇÃO", "decision-eyebrow");
  const prompt = document.createElement("h4");
  prompt.textContent = request.prompt;
  const options = document.createElement("div");
  options.className = "decision-options";
  for (const [index, option] of request.options.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "decision-option";
    button.disabled = unavailable;
    const mark = document.createElement("span");
    mark.className = "decision-option-mark";
    mark.textContent = String(index + 1);
    const copy = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = option.label;
    if (option.recommended) {
      const recommended = document.createElement("em");
      recommended.textContent = "Recomendado";
      title.append(recommended);
    }
    const description = document.createElement("small");
    description.textContent = option.description;
    copy.append(title, description);
    button.append(mark, copy);
    button.addEventListener("click", () => void submitDecision(decisionSelectionText(request, option), section));
    options.append(button);
  }
  const custom = document.createElement("div");
  custom.className = "decision-custom";
  const customToggle = document.createElement("button");
  customToggle.type = "button";
  customToggle.className = "decision-custom-toggle";
  customToggle.textContent = "＋ Outra direção";
  customToggle.disabled = unavailable;
  const customForm = document.createElement("form");
  customForm.className = "decision-custom-form hidden";
  const input = document.createElement("textarea");
  input.rows = 2;
  input.maxLength = 2_000;
  input.placeholder = "Diga o que deve ser priorizado ou como o alvo deve mudar…";
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.textContent = "Enviar direção";
  customForm.append(input, submit);
  customToggle.addEventListener("click", () => {
    customToggle.classList.add("hidden");
    customForm.classList.remove("hidden");
    input.focus();
  });
  customForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (input.value.trim()) void submitDecision(input.value.trim(), section);
  });
  custom.append(customToggle, customForm);
  section.replaceChildren(eyebrow, prompt, options, custom);
}

async function submitDecision(value, section) {
  if (!value || appState.snapshot.running || appState.snapshot.workspaceRun?.busy || section.classList.contains("submitting")) return;
  section.classList.add("submitting");
  section.querySelectorAll("button, textarea").forEach((control) => { control.disabled = true; });
  el.prompt.value = value;
  resizePrompt();
  try {
    await send();
  } finally {
    section.classList.remove("submitting");
    render();
  }
}

function updateBrowserContinuation(section, message) {
  if (section.classList.contains("submitting")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "decision-option";
  const internet = message.browserBlocker.capability === "browser_internet";
  const enabled = internet ? appState.snapshot.context?.externalAccess : appState.snapshot.context?.agentControl;
  button.textContent = enabled ? "Continuar tarefa" : internet ? "Ativar internet e continuar" : "Ativar controle e continuar";
  button.disabled = Boolean(appState.snapshot.running || appState.snapshot.workspaceRun?.busy);
  button.addEventListener("click", async () => {
    section.classList.add("submitting");
    button.disabled = true;
    try { await window.companion.continueBrowserTask(message.id); }
    catch (error) { showError(error.message); }
    finally { section.classList.remove("submitting"); render(); }
  });
  const objective = document.createElement("p");
  objective.className = "decision-prompt";
  objective.textContent = message.browserBlocker.objective;
  section.replaceChildren(objective, button);
}

function decisionSelectionText(request, option) {
  return `Em resposta a "${request.prompt}", escolho "${option.label}". ${option.description}`;
}

function outputDescriptors(outputs) {
  return [
    ...(outputs.previewUrls?.length ? [{ mode: "preview", icon: "▣", label: `${outputs.previewUrls.length} preview${outputs.previewUrls.length === 1 ? "" : "s"}`, url: outputs.previewUrls[0] }] : []),
    ...(outputs.changeCount ? [{ mode: "changes", icon: "±", label: `${outputs.changeCount} arquivo${outputs.changeCount === 1 ? "" : "s"}` }] : []),
    ...(outputs.activityCount ? [{ mode: "activity", icon: "↳", label: `${outputs.activityCount} ações` }] : []),
    ...(outputs.commandCount ? [{ mode: "commands", icon: ">_", label: `${outputs.commandCount} comando${outputs.commandCount === 1 ? "" : "s"}` }] : []),
    ...(outputs.contextCount ? [{ mode: "context", icon: "◎", label: `${outputs.contextCount} contexto${outputs.contextCount === 1 ? "" : "s"}` }] : [])
  ];
}

function createMessageOutputsElement(messageId) {
  const nav = document.createElement("nav");
  nav.className = "message-outputs";
  nav.dataset.messageId = messageId;
  nav.setAttribute("aria-label", "Resultados desta execução");
  return nav;
}

function updateMessageOutputsElement(nav, outputs) {
  const signature = JSON.stringify(outputs);
  if (nav.dataset.signature === signature) return;
  nav.dataset.signature = signature;
  nav.replaceChildren(...outputDescriptors(outputs).map((descriptor) => {
    const button = document.createElement("button");
    const icon = document.createElement("span");
    icon.textContent = descriptor.icon;
    const label = document.createElement("strong");
    label.textContent = descriptor.label;
    button.append(icon, label);
    button.addEventListener("click", () => void openInspectorSurface(descriptor.mode, descriptor.url, outputs));
    return button;
  }));
}

function createExecutionStepsElement(messageId) {
  const details = document.createElement("details");
  details.className = "run-steps";
  details.dataset.messageId = messageId;
  const summary = document.createElement("summary");
  const label = document.createElement("span");
  label.className = "run-steps-label";
  const count = document.createElement("small");
  count.className = "run-steps-count";
  summary.append(label, count);
  const list = document.createElement("div");
  list.className = "run-steps-list";
  details.append(summary, list);
  return details;
}

function updateExecutionStepsElement(details, steps, streaming) {
  details.classList.toggle("live", streaming);
  const label = details.querySelector(".run-steps-label");
  const count = details.querySelector(".run-steps-count");
  label.textContent = streaming ? "Etapas da execução · em andamento" : "Etapas da execução";
  count.textContent = `${steps.length} ${steps.length === 1 ? "etapa" : "etapas"}`;
  const signature = steps.map((step) => `${step.id}:${step.text.length}`).join("|");
  if (details.dataset.signature === signature) return;
  details.dataset.signature = signature;
  const list = details.querySelector(".run-steps-list");
  list.replaceChildren(...steps.map((step, index) => {
    const item = document.createElement("section");
    item.className = "run-step";
    const meta = document.createElement("div");
    meta.className = "run-step-meta";
    const title = document.createElement("strong");
    title.textContent = `Etapa ${index + 1}`;
    const time = document.createElement("time");
    time.dateTime = new Date(step.createdAt).toISOString();
    time.textContent = new Date(step.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    meta.append(title, time);
    const content = document.createElement("p");
    content.textContent = step.text;
    item.append(meta, content);
    return item;
  }));
}

function createMessageElement(message) {
  const article = document.createElement("article");
  article.dataset.messageId = message.id;
  const label = document.createElement("div");
  label.className = "message-label";
  const content = document.createElement("div");
  content.className = "message-content";
  article.append(label, content);
  if(message.role==="assistant" && message.status!=="streaming")artifacts.chat(article,message.id);
  return article;
}

function updateMessageElement(article, message, running = true) {
  const streaming = message.status === "streaming" && running;
  const partial = partialDelivery(message);
  article.className = `message ${message.role}${streaming ? " streaming" : ""}${partial ? " partial" : message.status === "failed" ? " failed" : ""}`;
  const label = article.querySelector(".message-label");
  const content = article.querySelector(".message-content");
  const nextLabel = message.role === "user" ? (message.environment?"VOCÊ  ·  "+environmentNames[message.environment]:"VOCÊ") : streaming ? "COMPANION · RESPONDENDO" : partial ? "COMPANION · ENTREGA PARCIAL" : "COMPANION";
  const nextText = message.text || (streaming ? "Pensando…" : message.status === "streaming" ? "Resposta pausada." : "");
  if (label.textContent !== nextLabel) label.textContent = nextLabel;
  const formatted = message.role === "assistant" && Boolean(message.text);
  if (renderedMessageText.get(content) === nextText && content.classList.contains("message-markdown") === formatted) return;
  renderedMessageText.set(content, nextText);
  content.classList.toggle("message-markdown", formatted);
  if (formatted) updateMarkdownContent(content, nextText);
  else content.textContent = nextText;
}

function conversationIsNearBottom() {
  return el.conversation.scrollHeight - el.conversation.scrollTop - el.conversation.clientHeight <= SCROLL_STICK_THRESHOLD;
}

function renderJumpLatest() {
  const visible = !conversationPinnedToBottom && unseenConversationUpdates > 0;
  el["jump-latest"].classList.toggle("hidden", !visible);
  if (visible) el["jump-latest"].textContent = unseenConversationUpdates === 1 ? "1 nova atualização ↓" : `${unseenConversationUpdates} novas atualizações ↓`;
}

function resetConversationScroll() {
  conversationPinnedToBottom = true;
  readerAnchorLocked = false;
  unseenConversationUpdates = 0;
  countedUnseenMessages.clear();
  renderJumpLatest();
}

function scrollConversationToBottom() {
  requestAnimationFrame(() => {
    el.conversation.scrollTop = el.conversation.scrollHeight;
    resetConversationScroll();
  });
}

function applyConversationEffect(effect) {
  if (!effect) return;
  if (effect.type === "reset") {
    scrollConversationToBottom();
    return;
  }
  if (effect.type === "anchor-request") {
    requestAnimationFrame(() => {
      const request = el.conversation.querySelector(`[data-message-id="${CSS.escape(effect.messageId)}"]`);
      if (request) el.conversation.scrollTop = Math.max(0, request.offsetTop - 20);
      conversationPinnedToBottom = false;
      readerAnchorLocked = true;
      unseenConversationUpdates = 0;
      countedUnseenMessages.clear();
      renderJumpLatest();
    });
    return;
  }
  if (effect.type === "stream" || effect.type === "complete") {
    if (conversationPinnedToBottom && !readerAnchorLocked) {
      requestAnimationFrame(() => { el.conversation.scrollTop = el.conversation.scrollHeight; });
    } else if (!countedUnseenMessages.has(effect.messageId)) {
      countedUnseenMessages.add(effect.messageId);
      unseenConversationUpdates += 1;
      renderJumpLatest();
    }
  }
}

function renderModels() {
  const snapshot = appState.snapshot;
  const hosted = snapshot.modelProvider === "openai";
  const models = hosted
    ? activeProviderModels(snapshot).filter(name => !/embedding/i.test(name)).map(name => ({ name, size: 0 }))
    : snapshot.ollama.models;
  el["manual-pull"].classList.toggle("hidden", hosted);
  el["model-list"].replaceChildren(...(models.length ? models.map((model) => {
    const button = document.createElement("button");
    button.className = `model-option${model.name === appState.snapshot.modelRoles?.executor ? " active" : ""}`;
    const text = document.createElement("span");
    text.textContent = model.name;
    const size = document.createElement("small");
    size.textContent = hosted ? "" : formatBytes(model.size);
    button.append(text, size);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        appState.snapshot = await window.companion.setModel(model.name);
        setModelPickerOpen(false);
        render();
      } catch (error) {
        button.disabled = false;
        showError(error);
      }
    });
    return button;
  }) : [paragraph(hosted ? openAiCatalogStatus(snapshot) || "Abra a configuração para informar a chave da API." : "Nenhum modelo instalado.", "empty-copy")]));
  el["model-list"].setAttribute("aria-busy", String(hosted && appState.catalogLoading));
  el["refresh-picker-catalog"].classList.toggle("hidden", !hosted || !snapshot.openAiKeyStored);
  el["refresh-picker-catalog"].disabled = appState.catalogLoading;
}

const legacyActivityTitles = new Map([
  ["Modelo local processando", "Modelo processando"],
  ["Modelo local respondeu", "Modelo respondeu"],
  ["Planejamento local", "Planejamento"],
]);

function activityTitle(activity) {
  return legacyActivityTitles.get(activity.title) ?? activity.title;
}

function renderInspector() {
  const snapshot = appState.snapshot;
  const selected = appState.selectedOutputs;
  const activities = selected
    ? (selected.activities || []).map((activity, index) => ({ ...activity, id: `saved-${index}` }))
    : appState.activities;
  const changes = selected ? (selected.changes || []) : appState.changes;
  const commands = selected
    ? (selected.commands || [])
    : activities.filter((activity) => activity.kind === "command");
  const hasWorkspace = Boolean(snapshot.workspacePath);
  const providerReady = snapshot.modelProvider === "openai"
    ? snapshot.openAiKeyStored && Boolean(snapshot.modelRoles?.executor)
    : snapshot.ollama.connected && snapshot.ollama.models.some((model) => model.name === snapshot.modelRoles?.executor);
  el["setup-panel"].classList.toggle("hidden", hasWorkspace && providerReady);
  el["setup-title"].textContent = snapshot.modelProvider === "openai" ? "OpenAI" : "Ollama local";
  if (!hasWorkspace) {
    const needsBinding = !el["thread-workspace-binding"].classList.contains("hidden");
    el["setup-copy"].textContent = needsBinding
      ? "Vincule esta conversa a uma pasta para continuar."
      : "Escolha a pasta do projeto que o agente poderá ler e alterar.";
    el["setup-action"].textContent = needsBinding ? "Vincular pasta" : "Escolher workspace";
  } else if (snapshot.modelProvider === "openai" && !snapshot.openAiKeyStored) {
    el["setup-copy"].textContent = "Salve a chave OpenAI no Keychain para usar o provedor hospedado.";
    el["setup-action"].textContent = "Configurar provedor";
  } else if (snapshot.modelProvider === "ollama" && !snapshot.ollama.connected) {
    el["setup-copy"].textContent = "Inicie o Ollama neste Mac. O Companion acessa apenas o endpoint local 127.0.0.1.";
    el["setup-action"].textContent = "Verificar novamente";
  } else if (snapshot.modelProvider === "ollama") {
    el["setup-copy"].textContent = `O modelo ${snapshot.modelRoles?.executor} ainda não está instalado localmente.`;
    el["setup-action"].textContent = "Baixar modelo recomendado";
  } else {
    el["setup-copy"].textContent = "Escolha um modelo executor para continuar.";
    el["setup-action"].textContent = "Configurar provedor";
  }
  const activityCount = selected?.activityCount ?? activities.length;
  el["activity-count"].textContent = `${activityCount} evento${activityCount === 1 ? "" : "s"}`;
  el["activity-list"].replaceChildren(...(activities.length ? activities.map((activity) => {
    const item = document.createElement("div");
    item.className = `activity-item ${activity.status}`;
    item.dataset.kind = activity.kind;
    const icon = document.createElement("span");
    icon.className = "activity-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = activityIcon(activity.kind);
    const body = document.createElement("div");
    body.className = "activity-body";
    const heading = document.createElement("div");
    heading.className = "activity-title";
    const title = document.createElement("strong");
    title.textContent = activityTitle(activity);
    const status = document.createElement("small");
    status.textContent = activity.status === "active" ? "em andamento" : activity.status === "failed" ? "falhou" : "concluído";
    heading.append(title, status);
    body.append(heading);
    if (activity.detail) body.append(paragraph(activity.detail));
    if (activity.collectionId && snapshot.homeWorkspace) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "activity-memory-link";
      link.textContent = "Ver coleção";
      link.addEventListener("click", () => library.openCollection(activity.collectionId));
      body.append(link);
    }
    if (activity.memoryId && hasWorkspace) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "activity-memory-link";
      link.textContent = "Ver na memória";
      link.setAttribute("aria-label", `Ver na memória: ${activity.detail || activityTitle(activity)}`);
      link.addEventListener("click", () => void memoryPanel.open(activity.memoryId, snapshot.running).catch(showError));
      body.append(link);
    }
    item.append(icon, body);
    return item;
  }) : [paragraph("A leitura de arquivos, buscas, alterações e comandos aparecerão aqui.", "empty-copy")]));
  const localPreviews = selected?.previewUrls || snapshot.context?.tabs.filter((tab) => tab.kind === "local" && tab.status === "ready").map((tab) => tab.url) || [];
  const changeCount = selected?.changeCount ?? changes.length;
  const commandCount = selected?.commandCount ?? commands.length;
  el["preview-mode-button"].classList.toggle("hidden", !localPreviews.length);
  el["preview-count"].textContent = String(localPreviews.length);
  el["changes-mode-button"].classList.toggle("hidden", !changeCount);
  el["surface-changes-count"].textContent = String(changeCount);
  el["commands-mode-button"].classList.toggle("hidden", !commandCount);
  el["commands-count"].textContent = String(commandCount);
  el["execution-rail"].classList.toggle("hidden", !appState.executionOpen);
  el["execution-toggle"].classList.toggle("active", appState.executionOpen);
  el["execution-toggle"].setAttribute("aria-expanded", String(appState.executionOpen));
  const executionToggleLabel = appState.executionOpen ? "Ocultar execução" : "Mostrar execução";
  el["execution-toggle"].setAttribute("aria-label", executionToggleLabel);
  el["execution-toggle"].title = executionToggleLabel;
  el["execution-modes"].classList.toggle("hidden", !changeCount && !commandCount);
  if ((appState.executionMode === "changes" && !changeCount) || (appState.executionMode === "commands" && !commandCount))
    appState.executionMode = "activity";
  document.querySelectorAll("[data-execution-mode]").forEach(button => {
    const selected = button.dataset.executionMode === appState.executionMode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  el["activity-view"].classList.toggle("hidden", appState.executionMode !== "activity");
  el["surface-changes-view"].classList.toggle("hidden", appState.executionMode !== "changes");
  el["commands-view"].classList.toggle("hidden", appState.executionMode !== "commands");
  el["surface-change-list"].replaceChildren(...(changes.length ? changes.map((change) => {
    const item = document.createElement("div");
    item.className = "surface-row change-surface-row";
    const mark = document.createElement("i");
    mark.textContent = change.kind === "created" ? "+" : change.kind === "deleted" ? "−" : "~";
    const body = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = change.path;
    const meta = document.createElement("small");
    meta.textContent = ({ created: "Criado", modified: "Modificado", deleted: "Excluído" })[change.kind];
    body.append(title, meta);
    item.append(mark, body);
    return item;
  }) : [paragraph(changeCount ? "O resumo foi preservado, mas esta execução antiga não possui detalhes por arquivo." : "Nenhuma alteração observada nesta execução.", "surface-empty")]));
  el["command-list"].replaceChildren(...(commands.length ? commands.map((activity) => {
    const item = document.createElement("div");
    item.className = `surface-row command-surface-row ${activity.status}`;
    const mark = document.createElement("i");
    mark.textContent = ">_";
    const body = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = activity.title;
    const meta = document.createElement("small");
    meta.textContent = [activity.detail, activity.status === "failed" ? "Falhou" : activity.status === "active" ? "Em andamento" : "Concluído"].filter(Boolean).join(" · ");
    body.append(title, meta);
    item.append(mark, body);
    return item;
  }) : [paragraph(commandCount ? "O resumo foi preservado, mas esta execução antiga não possui detalhes dos comandos." : "Nenhum comando foi executado.", "surface-empty")]));
}

let contextWindowEditing=false,contextWindowSaving=false;
function renderRecommendation() {
  const snapshot = appState.snapshot;
  renderModelSettings(snapshot);
  const blockerCount = Object.values(snapshot.engine.blockers || {}).reduce((sum, value) => sum + Number(value || 0), 0);
  el["engine-status"].textContent = `Motor ${snapshot.engine.version} · ${snapshot.engine.state === "ready" ? "pronto" : "ocupado"}`;
  el["engine-detail"].textContent = blockerCount ? `${blockerCount} recurso(s) em uso` : "Serviço compartilhado ativo";
  el["restart-engine"].disabled = Boolean(snapshot.running);
  const plan = snapshot.lastRecommendation;
  const activeLabels = { executor: "Executor", planner: "Planner", evaluator: "Evaluator", vision: "Vision", embedding: "Embedding" };
  el["active-model-roles"].replaceChildren(...Object.entries(snapshot.modelRoles || {}).map(([role, model]) => {
    const row = document.createElement("div");
    const label = document.createElement("span");
    const value = document.createElement("strong");
    label.textContent = activeLabels[role] || role;
    value.textContent = model;
    row.append(label, value);
    return row;
  }));
  if(!contextWindowEditing&&!contextWindowSaving){
    const alias=el["model-context-alias"].value||snapshot.modelRoles?.executor||"";
    const aliases=[...new Set([...activeProviderModels(snapshot),...Object.values(snapshot.modelRoles||{})].filter(Boolean))];
    el["model-context-alias"].replaceChildren(...aliases.map(name=>{const option=document.createElement("option");option.value=name;option.textContent=name;return option;}));
    el["model-context-alias"].value=aliases.includes(alias)?alias:aliases[0]||"";
    el["model-context-tokens"].value=snapshot.modelContextWindows?.[el["model-context-alias"].value]??"";
  }
  const contextAvailable=snapshot.modelContextWindows!==undefined&&Boolean(el["model-context-alias"].value);
  for(const id of ["model-context-save","model-context-alias","model-context-tokens"])el[id].disabled=contextWindowSaving||!contextAvailable;
  if(!contextAvailable)el["model-context-status"].textContent="Esta configuração exige motor compatível e um modelo selecionado.";
  const activeCatalog = snapshot.providerCatalog?.provider === snapshot.modelProvider ? snapshot.providerCatalog.models : [];
  const activeCatalogModels = new Set(activeCatalog.map((model) => model.toLowerCase()));
  const incompatibleActiveRoles = snapshot.modelProvider === "openai" && activeCatalog.length
    ? Object.entries(snapshot.modelRoles || {}).filter(([role, model]) => model && (
      !activeCatalogModels.has(model.toLowerCase()) || (role === "embedding" ? !/embedding/i.test(model) : /(embedding|audio|realtime|transcribe|tts|search|image)/i.test(model))
    ))
    : [];
  el["active-model-status"].textContent = snapshot.modelRoleNotices?.join(" ")
    || (incompatibleActiveRoles.length ? "Selecione um modelo disponível e salve a configuração." : "");
  el["docker-sandbox-toggle"].checked = Boolean(snapshot.dockerSandboxEnabled);
  el["prepare-docker"].disabled = !snapshot.dockerSandboxEnabled;
  el["docker-sandbox-status"].textContent = snapshot.dockerSandboxEnabled
    ? "Ativo e preferencial; o Mac nativo é usado somente quando necessário e com aprovação."
    : "Desativado; comandos nativos continuam disponíveis com aprovação.";
  el["public-catalog-toggle"].checked = Boolean(snapshot.ollamaPublicCatalogEnabled);
  el["refresh-public-catalog"].classList.toggle("hidden", !snapshot.ollamaPublicCatalogEnabled);
  el["public-catalog-status"].textContent = !snapshot.ollamaPublicCatalogEnabled
    ? "Somente catálogo incorporado e modelos instalados."
    : snapshot.ollamaPublicCatalogLoaded
      ? "Catálogo público carregado nesta sessão."
      : "Será carregado ao analisar; use Atualizar para forçar um novo GET."
  el.recommendation.classList.toggle("hidden", !plan);
  if (!plan) return;
  el["recommendation-machine"].textContent = `${plan.machineSummary} · ${plan.source === "advisor" ? `análise por ${plan.advisorModel}` : "estimativa inicial"}`;
  const labels = { executor: "Executor", planner: "Planner", evaluator: "Evaluator", vision: "Vision", embedding: "Embedding" };
  const roleRows = (roles, rationaleByRole, attribute) => Object.entries(roles || {}).map(([role, model]) => {
    const row = document.createElement("div");
    row.className = "recommendation-role";
    const label = document.createElement("strong");
    label.textContent = labels[role] || role;
    const value = document.createElement("input");
    value.value = model;
    value.dataset[attribute] = role;
    value.setAttribute("aria-label", `${labels[role] || role} model`);
    const reason = document.createElement("small");
    reason.textContent = rationaleByRole?.[role] || "Seleção compatível com o perfil detectado.";
    row.append(label, value, reason);
    return row;
  });
  el["recommendation-roles"].replaceChildren(...roleRows(plan.roles, plan.rationaleByRole, "roleModel"));
  el["recommendation-downloads"].textContent = plan.requiredPulls.length
    ? `${plan.requiredPulls.length} ausente(s) · ${formatBytes(plan.downloadBytes)} de download estimado`
    : "Todos os modelos recomendados já estão instalados.";
  const installedAlternative = plan.installedAlternative;
  el["recommendation-installed"].classList.toggle("hidden", !installedAlternative);
  el["apply-installed-recommendation"].classList.toggle("hidden", !installedAlternative);
  if (installedAlternative) {
    el["recommendation-installed-roles"].replaceChildren(...roleRows(installedAlternative.roles, installedAlternative.rationaleByRole, "installedRoleModel"));
    el["recommendation-installed-downloads"].textContent = "Sem downloads adicionais · pronta para aplicar.";
  }
  el["recommendation-docker"].classList.toggle("hidden", !plan.docker);
  if (plan.docker) {
    el["recommendation-docker-image"].textContent = `${plan.docker.image} · ${plan.docker.installed ? "instalada" : "ausente"}`;
    el["recommendation-docker-reason"].textContent = `${plan.docker.rationale} Limite adaptativo: ${plan.docker.memoryLimitGb} GB RAM e ${plan.docker.cpuLimit} CPU. Gateway loopback: ${plan.docker.proxyImage} (${plan.docker.proxyInstalled ? "instalado" : "ausente"}).`;
    const commands = [
      ...(plan.docker.installed ? [] : [plan.docker.pullCommand]),
      ...(plan.docker.proxyInstalled ? [] : [plan.docker.proxyPullCommand])
    ];
    el["recommendation-docker-command"].textContent = commands.length ? commands.join(" · ") : "Pronta para execução";
  }
  el["recommendation-warnings"].replaceChildren(...(plan.warnings || []).map((warning) => {
    const item = document.createElement("li"); item.textContent = warning; return item;
  }));
  const considered = Object.entries(plan.consideredCandidates || {}).filter(([, aliases]) => Array.isArray(aliases) && aliases.length);
  el["recommendation-candidates"].classList.toggle("hidden", !considered.length);
  el["recommendation-candidate-list"].replaceChildren(...considered.map(([role, aliases]) => {
    const row = document.createElement("div");
    row.className = "recommendation-candidate-row";
    const label = document.createElement("strong");
    label.textContent = labels[role] || role;
    const values = document.createElement("span");
    values.textContent = aliases.join(" · ");
    row.append(label, values);
    return row;
  }));
  el["pull-recommended"].disabled = !plan.requiredPulls.length;
  el["apply-recommendation"].disabled = Boolean(plan.requiredPulls.length);
  if (appState.recommendationNotice) {
    setRecommendationNotice(appState.recommendationNotice.text, appState.recommendationNotice.kind);
  } else {
    const nextStep = plan.requiredPulls.length
      ? `A configuração ideal está pendente. Baixe ${plan.requiredPulls.length} modelo(s) antes de aplicá-la; a configuração ativa permanece pronta para uso.`
      : "Aplicar escolhe os papéis imediatamente; nenhum download adicional é necessário.";
    setRecommendationNotice(nextStep, "neutral", false);
  }
}

const modelRoleNames = ["executor", "planner", "evaluator", "vision", "embedding"];

function activeProviderModels(snapshot) {
  return snapshot.providerCatalog?.provider === snapshot.modelProvider ? snapshot.providerCatalog.models : [];
}

function openAiCatalogStatus(snapshot) {
  if (!snapshot.openAiKeyStored) return "";
  if (appState.catalogLoading) return "Consultando modelos da OpenAI…";
  if (appState.catalogError) return appState.catalogError;
  if (!snapshot.providerCatalog?.loadedAt) return "Atualize para consultar os modelos da OpenAI.";
  const count = activeProviderModels(snapshot).filter(model => !/embedding/i.test(model)).length;
  return count ? `${count} ${count === 1 ? "modelo disponível" : "modelos disponíveis"}`
    : "A OpenAI respondeu, mas a conta não retornou modelos compatíveis para conversa.";
}

async function refreshProviderCatalog(force = false) {
  const snapshot = appState.snapshot;
  if (!snapshot || appState.catalogLoading || appState.settingsBusy) return;
  const hosted = snapshot.modelProvider === "openai";
  if (!force && (!hosted || !snapshot.openAiKeyStored || snapshot.providerCatalog?.loadedAt || appState.catalogError)) return;
  appState.catalogLoading = true;
  appState.catalogError = "";
  render();
  try {
    appState.snapshot = await window.companion.refreshModelCatalog();
  } catch (error) {
    const message = (error?.message || String(error)).replace(/^Error invoking remote method '[^']+': Error:\s*/i, "");
    if (hosted) appState.catalogError = message;
    else showError(message);
  } finally {
    appState.catalogLoading = false;
    render();
  }
}

function settingsDraft(snapshot, provider = snapshot.modelProvider || "ollama") {
  const sameProvider = provider === snapshot.modelProvider;
  return {
    provider,
    selectionMode: sameProvider ? snapshot.modelSelectionMode || "custom" : "optimized",
    optimizationProfile: snapshot.modelOptimizationProfile || "balanced",
    roles: sameProvider ? { ...snapshot.modelRoles } : {},
    webResearch: { ...snapshot.webResearch, enabled: sameProvider && snapshot.webResearch?.enabled === true },
  };
}

function renderModelSettings(snapshot) {
  const draft = appState.settingsDraft ?? settingsDraft(snapshot);
  const hosted = draft.provider === "openai";
  const changed = draft.provider !== snapshot.modelProvider;
  const catalog = changed
    ? hosted ? [] : (snapshot.ollama.models || []).map(model => model.name)
    : activeProviderModels(snapshot);
  const chatModels = catalog.filter(model => !/embedding/i.test(model));
  const custom = draft.selectionMode === "custom";
  const executor = draft.roles.executor || "";
  const activeLabel = snapshot.modelProvider === "openai" ? "OpenAI" : "Ollama local";

  el["active-provider-summary"].textContent = changed
    ? `Em uso agora · ${activeLabel}`
    : `Em uso · ${activeLabel}${snapshot.modelRoles?.executor ? ` · ${snapshot.modelRoles.executor}` : ""}`;
  el["model-provider"].value = draft.provider;
  el["model-selection-mode"].value = draft.selectionMode;
  el["model-optimization-profile"].value = draft.optimizationProfile;
  el["web-research-enabled"].checked = draft.webResearch.enabled;
  el["web-research-context"].value = draft.webResearch.contextSize || "medium";
  if (document.activeElement !== el["web-research-domains"]) {
    el["web-research-domains"].value = (draft.webResearch.allowedDomains || []).join(", ");
  }
  el["web-research-connector"].textContent = hosted ? "OpenAI Web Search" : "SearXNG local";
  el["openai-key-row"].classList.toggle("hidden", !hosted);
  el["clear-openai-key"].classList.toggle("hidden", !snapshot.openAiKeyStored);
  el["clear-openai-key"].disabled = appState.settingsBusy || appState.catalogLoading;
  el["provider-role-editor"].classList.toggle("read-only", !custom);
  for (const role of modelRoleNames) {
    const input = el[`role-${role}`];
    if (document.activeElement !== input) input.value = draft.roles[role] || "";
    input.readOnly = !custom;
  }
  const picker = el["provider-model-picker"];
  const loading = hosted && !changed && appState.catalogLoading;
  picker.replaceChildren(new Option(loading ? "Carregando…" : chatModels.length ? "Seleção automática" : "Sem modelos disponíveis", ""),
    ...chatModels.map(model => new Option(model, model)));
  picker.value = custom && chatModels.includes(executor) ? executor : "";
  picker.disabled = loading || !chatModels.length;
  el["provider-model-row"].classList.toggle("hidden", !chatModels.length && !(hosted && !changed && snapshot.openAiKeyStored));
  el["provider-model-options"].replaceChildren(...catalog.map(model => new Option(model, model)));
  el["provider-catalog-status"].textContent = hosted
    ? snapshot.openAiKeyStored
      ? changed ? "Chave salva no Keychain." : openAiCatalogStatus(snapshot)
      : "Informe a chave da API para ativar a OpenAI."
    : chatModels.length ? "" : "Inicie o Ollama e instale um modelo de conversa.";
  el["refresh-model-catalog"].classList.toggle("hidden", changed || (hosted && !snapshot.openAiKeyStored));
  el["refresh-model-catalog"].disabled = appState.settingsBusy || appState.catalogLoading;
  el["model-provider"].disabled = appState.settingsBusy;
  el["save-model-settings"].disabled = appState.settingsBusy || Boolean(snapshot.running || snapshot.workspaceRun?.busy);
  el["save-model-settings"].textContent = changed ? hosted ? "Ativar OpenAI" : "Ativar Ollama" : "Salvar configuração";
  el["refresh-button"].classList.toggle("hidden", hosted);
  el["model-advisor"].classList.toggle("hidden", hosted);
}

function setRecommendationNotice(text, kind = "neutral", remember = true) {
  if (remember) appState.recommendationNotice = { text, kind };
  el["recommendation-status"].textContent = text;
  el["recommendation-status"].className = `recommendation-status ${kind === "neutral" ? "" : kind}`.trim();
}

function setRecommendationBusy(busy, title = "Analisando máquina e modelos…") {
  appState.recommendationBusy = busy;
  el["model-popover"].classList.toggle("is-recommending", busy);
  el["model-popover"].setAttribute("aria-busy", String(busy));
  el["advisor-progress"].classList.toggle("hidden", !busy);
  el["advisor-progress-title"].textContent = title;
  el["cancel-recommendation"].classList.toggle("hidden", !busy);
  el["recommend-models"].textContent = busy ? "Analisando…" : "Analisar";
  for (const control of ["recommend-models", "reanalyze-models", "refresh-public-catalog", "public-catalog-toggle", "docker-sandbox-toggle", "prepare-docker", "apply-recommendation", "apply-installed-recommendation", "pull-recommended", "close-models"]) {
    el[control].disabled = busy;
  }
  if (!busy && appState.snapshot?.lastRecommendation) {
    el["pull-recommended"].disabled = !appState.snapshot.lastRecommendation.requiredPulls.length;
    el["apply-recommendation"].disabled = Boolean(appState.snapshot.lastRecommendation.requiredPulls.length);
  }
  if (!busy) el["prepare-docker"].disabled = !appState.snapshot?.dockerSandboxEnabled;
}

async function runRecommendation(title = "Analisando máquina e modelos…", action = () => window.companion.recommendModels()) {
  if (appState.recommendationBusy) return;
  appState.recommendationNotice = null;
  setRecommendationBusy(true, title);
  try {
    appState.snapshot = await action();
    render();
  } catch (error) {
    showError(error?.message || String(error));
  } finally {
    setRecommendationBusy(false);
  }
}

async function applyRoleConfiguration(roles, label) {
  for (const control of ["apply-recommendation", "apply-installed-recommendation", "pull-recommended", "reanalyze-models"]) el[control].disabled = true;
  setRecommendationNotice(`Aplicando ${label.toLowerCase()}…`, "active");
  try {
    appState.snapshot = await window.companion.applyRecommendation(roles);
    setRecommendationNotice(`${label} aplicada e pronta para uso.`, "success");
    render();
  } catch (error) {
    setRecommendationNotice(error?.message || String(error), "error");
    showError(error);
  } finally {
    el["apply-recommendation"].disabled = Boolean(appState.snapshot?.lastRecommendation?.requiredPulls?.length);
    el["apply-installed-recommendation"].disabled = false;
    el["reanalyze-models"].disabled = false;
    el["pull-recommended"].disabled = !appState.snapshot?.lastRecommendation?.requiredPulls?.length;
  }
}

function renderContext() {
  const context = appState.snapshot.context || { externalAccess: false, agentControl: false, tabs: [] };
  const active = context.tabs.find((tab) => tab.id === context.activeTabId);
  const browserVisible = appState.inspectorOpen && ["context", "preview"].includes(appState.inspectorMode);
  const filesVisible = appState.inspectorOpen && appState.inspectorMode === "files";
  const memoryVisible = appState.inspectorOpen && appState.inspectorMode === "memory";
  artifacts.show(appState.inspectorOpen && appState.inspectorMode==="artifacts");
  library.show(Boolean(appState.snapshot.homeWorkspace),appState.inspectorOpen && appState.inspectorMode==="library");
  memoryPanel.show(memoryVisible, appState.snapshot.workspacePath);
  document.querySelector(".inspector").classList.toggle("preview-mode", appState.inspectorMode === "preview");
  document.querySelectorAll("[data-inspector-mode]").forEach((button) => {
    const selected = button.dataset.inspectorMode === appState.inspectorMode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  el["context-view"].classList.toggle("hidden", !browserVisible);
  el["workspace-files-view"].classList.toggle("hidden", !filesVisible);
  el["context-button"].classList.toggle("active", appState.contextLauncherOpen || (appState.inspectorOpen && ["context", "preview", "files", "memory", "artifacts", "library"].includes(appState.inspectorMode)));
  el["context-button"].setAttribute("aria-expanded", String(appState.contextLauncherOpen));
  el["context-launcher"].classList.toggle("hidden", !appState.contextLauncherOpen);
  el["privacy-title"].textContent = appState.inspectorMode==="artifacts"?"Artefatos do projeto":appState.inspectorMode==="library"?"Home · nesta instalação":filesVisible || memoryVisible ? "Workspace atual" : browserVisible ? (appState.inspectorMode === "preview" ? "Preview isolado" : "Contexto sob controle") : appState.snapshot.modelProvider === "openai" ? "OpenAI" : "Local por padrão";
  el["privacy-copy"].textContent = appState.inspectorMode==="artifacts"?"Aceite para reutilizar. Compartilhe quando quiser.":appState.inspectorMode==="library"?"O acervo e a fila acompanham você entre projetos.":memoryVisible ? "O provedor configurado pode receber lembranças selecionadas." : filesVisible ? "A árvore mostra somente a pasta associada a esta sessão." : browserVisible ? (appState.inspectorMode === "preview" ? "A aplicação permanece no loopback deste Mac." : "Só abas marcadas entram no próximo pedido.") : appState.snapshot.modelProvider === "openai"
    ? "O contexto usado na resposta é enviado à OpenAI."
    : "Projeto e conversas permanecem neste Mac.";
  el["context-count"].textContent = String(context.tabs.length);
  el["context-external-toggle"].classList.toggle("active", context.externalAccess);
  el["context-external-toggle"].setAttribute("aria-pressed", String(context.externalAccess));
  el["context-external-toggle"].querySelector("span").textContent = context.externalAccess ? "Internet permitida nesta sessão" : "Ativar navegação";
  document.getElementById("context-access-help").textContent = context.externalAccess
    ? "Clique em ＋ para abrir. Novos domínios e envios exigem aprovação."
    : "A pesquisa do agente é independente. Clique no link ou em ＋ para autorizar a navegação.";
  el["context-agent-toggle"].classList.toggle("active", context.agentControl);
  el["context-agent-toggle"].querySelector("span").textContent = context.agentControl ? "Controle do agente ligado" : "Controle do agente desligado";
  el["context-agent-toggle"].setAttribute("aria-pressed", String(context.agentControl));
  const managedBrowserActive = context.agentTarget === "managed-browser";
  el["context-managed-browser-toggle"].classList.toggle("active", managedBrowserActive);
  el["context-managed-browser-toggle"].querySelector("span").textContent = managedBrowserActive ? "Navegador separado em uso" : "Usar navegador separado";
  el["context-managed-browser-toggle"].setAttribute("aria-pressed", String(managedBrowserActive));
  el["context-managed-browser-toggle"].title = managedBrowserActive
    ? `O agente atua no perfil separado${context.managedBrowserUrl ? `: ${contextAddress(context.managedBrowserUrl)}` : ""}`
    : "Abrir Chrome ou Edge visível em um perfil separado do seu navegador pessoal";
  el["context-tabs"].replaceChildren(...context.tabs.map(contextTabButton));
  el["context-empty"].classList.toggle("hidden", Boolean(active));
  el["context-address"].textContent = active ? contextAddress(active.url) : "Nenhuma aba aberta";
  el["context-address"].title = active?.url || "";
  el["context-back"].disabled = !active?.canGoBack;
  el["context-forward"].disabled = !active?.canGoForward;
  el["context-reload"].disabled = !active;
  el["context-include"].disabled = !active || active.status !== "ready";
  el["context-include"].classList.toggle("active", Boolean(active?.included));
  el["context-include"].textContent = active?.included ? "No contexto ✓" : "Usar no agente";
  el["context-include"].title = active?.included
    ? "Esta página será anexada ao próximo pedido"
    : "Anexar o texto visível desta página ao próximo pedido";
  renderWorkspaceFiles(filesVisible);
  requestAnimationFrame(syncContextBounds);
}

function contextTabButton(tab) {
  const item = document.createElement("div");
  item.className = `context-tab${tab.id === appState.snapshot.context.activeTabId ? " active" : ""}${tab.included ? " included" : ""}`;
  item.setAttribute("role", "presentation");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "context-tab-select";
  button.setAttribute("role", "tab");
  button.setAttribute("aria-selected", String(tab.id === appState.snapshot.context.activeTabId));
  const kind = document.createElement("small");
  kind.textContent = tab.kind === "local" ? "LOCAL" : tab.kind === "search" ? "BUSCA" : "WEB";
  const title = document.createElement("span");
  title.textContent = tab.title;
  const status = document.createElement("i");
  status.className = tab.status;
  status.title = tab.error || tab.status;
  button.append(kind, title, status);
  button.addEventListener("click", () => performContextAction(() => window.companion.selectContextTab(tab.id)));
  const close = document.createElement("button");
  close.type = "button";
  close.className = "context-tab-close";
  close.setAttribute("aria-label", `Fechar ${tab.title}`);
  close.textContent = "×";
  close.addEventListener("click", () => performContextAction(() => window.companion.closeContextTab(tab.id)));
  item.append(button, close);
  return item;
}

function updateContext(snapshot) {
  appState.snapshot.context = snapshot;
  render();
}

async function performContextAction(action) {
  try {
    updateContext(await action());
  } catch (error) {
    showError(error);
  }
}

function setInspectorMode(mode, outputs = null) {
  if (["activity", "changes", "commands"].includes(mode)) {
    appState.executionMode = mode;
    appState.executionOpen = true;
    appState.selectedOutputs = outputs;
    render();
    return;
  }
  appState.inspectorMode = mode;
  appState.inspectorOpen = true;
  appState.contextLauncherOpen = false;
  localStorage.setItem("companion.inspectorMode", mode);
  render();
}

async function openInspectorSurface(mode, url, outputs) {
  if (url) {
    const tab = appState.snapshot.context?.tabs.find((candidate) => candidate.url === url);
    if (!tab && mode === "context" && !appState.snapshot.context?.externalAccess &&
        resolveDesktopContextTarget(url).kind === "web") {
      if (el["context-open-form"].querySelector("button").disabled) return;
      setInspectorMode(mode, outputs);
      el["context-input"].value = url;
      await openContextInput();
      return;
    }
    appState.snapshot.context = tab
      ? await window.companion.selectContextTab(tab.id)
      : await window.companion.openContext(url);
  }
  setInspectorMode(mode, outputs);
}

function contextAddress(value) {
  try {
    const url = new URL(value);
    return `${url.host}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return value;
  }
}

function syncWorkspaceTreeIdentity(workspacePath) {
  if (appState.workspaceTree.workspacePath === workspacePath) return;
  appState.workspaceTree = {
    workspacePath,
    directories: new Map(),
    expanded: new Set([""]),
    loading: new Set(),
    errors: new Map()
  };
}

function renderWorkspaceFiles(visible) {
  const workspacePath = appState.snapshot.workspacePath || "";
  el["files-workspace-name"].textContent = workspacePath ? basename(workspacePath) : "Nenhum workspace";
  el["files-workspace-path"].textContent = workspacePath || "Escolha uma pasta para visualizar sua estrutura.";
  el["files-workspace-path"].title = workspacePath;
  el["workspace-tree-refresh"].disabled = !workspacePath;
  el["workspace-tree-collapse"].disabled = !workspacePath;

  if (!workspacePath) {
    el["workspace-tree"].replaceChildren(paragraph("Escolha um workspace para ver suas pastas e arquivos.", "workspace-tree-message"));
    return;
  }
  if (visible && !appState.workspaceTree.directories.has("") && !appState.workspaceTree.loading.has("") && !appState.workspaceTree.errors.has("")) {
    void loadWorkspaceDirectory("");
  }
  const nodes = workspaceTreeNodes("", 0);
  el["workspace-tree"].replaceChildren(...(nodes.length ? nodes : [paragraph("Carregando estrutura…", "workspace-tree-message")]));
}

function workspaceTreeNodes(directoryPath, depth) {
  if (appState.workspaceTree.loading.has(directoryPath)) return [workspaceTreeMessage("Carregando…", depth)];
  const error = appState.workspaceTree.errors.get(directoryPath);
  if (error) return [workspaceTreeMessage(error, depth, true)];
  const directory = appState.workspaceTree.directories.get(directoryPath);
  if (!directory) return [];
  const nodes = [];
  for (const entry of directory.entries) {
    const row = document.createElement("div");
    const expanded = entry.kind === "directory" && appState.workspaceTree.expanded.has(entry.relativePath);
    row.className = `workspace-tree-row ${entry.kind}${expanded ? " expanded" : ""}`;
    row.style.paddingLeft = `${8 + depth * 16}px`;
    row.tabIndex = 0;
    row.setAttribute("role", "treeitem");
    row.title = entry.relativePath;
    if (entry.kind === "directory") row.setAttribute("aria-expanded", String(expanded));
    const chevron = document.createElement("span");
    chevron.className = "workspace-tree-chevron";
    chevron.textContent = entry.kind === "directory" ? "›" : "";
    const kind = document.createElement("span");
    kind.className = "workspace-tree-kind";
    kind.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "workspace-tree-name";
    name.textContent = entry.name;
    row.append(chevron, kind, name);
    if (entry.kind === "directory") {
      const toggle = () => toggleWorkspaceDirectory(entry.relativePath);
      row.addEventListener("click", toggle);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); toggle(); }
      });
    } else if (entry.kind === "file") {
      const open = () => openWorkspaceFile(entry.relativePath);
      row.addEventListener("dblclick", open);
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter") { event.preventDefault(); open(); }
      });
    }
    nodes.push(row);
    if (expanded) nodes.push(...workspaceTreeNodes(entry.relativePath, depth + 1));
  }
  if (directory.truncated) nodes.push(workspaceTreeMessage("Esta pasta possui mais de 500 itens. A lista foi limitada.", depth + 1));
  return nodes;
}

function workspaceTreeMessage(text, depth, error = false) {
  const message = paragraph(text, `workspace-tree-message${error ? " error" : ""}`);
  message.style.marginLeft = `${8 + depth * 16}px`;
  return message;
}

async function loadWorkspaceDirectory(relativePath) {
  if (appState.workspaceTree.loading.has(relativePath)) return;
  const requestedWorkspace = appState.snapshot.workspacePath;
  appState.workspaceTree.loading.add(relativePath);
  appState.workspaceTree.errors.delete(relativePath);
  renderWorkspaceFiles(true);
  try {
    const directory = await window.companion.listWorkspaceDirectory(relativePath);
    if (appState.snapshot.workspacePath !== requestedWorkspace) return;
    appState.workspaceTree.directories.set(relativePath, directory);
  } catch (error) {
    if (appState.snapshot.workspacePath === requestedWorkspace) appState.workspaceTree.errors.set(relativePath, error?.message || String(error));
  } finally {
    if (appState.snapshot.workspacePath === requestedWorkspace) {
      appState.workspaceTree.loading.delete(relativePath);
      renderWorkspaceFiles(true);
    }
  }
}

function toggleWorkspaceDirectory(relativePath) {
  if (appState.workspaceTree.expanded.has(relativePath)) {
    appState.workspaceTree.expanded.delete(relativePath);
    renderWorkspaceFiles(true);
    return;
  }
  appState.workspaceTree.expanded.add(relativePath);
  renderWorkspaceFiles(true);
  if (!appState.workspaceTree.directories.has(relativePath)) void loadWorkspaceDirectory(relativePath);
}

async function openWorkspaceFile(relativePath) {
  try {
    await window.companion.openWorkspaceFile(relativePath);
  } catch (error) {
    showError(error);
  }
}

function refreshWorkspaceTree() {
  const workspacePath = appState.snapshot.workspacePath;
  appState.workspaceTree = {
    workspacePath,
    directories: new Map(),
    expanded: new Set([""]),
    loading: new Set(),
    errors: new Map()
  };
  renderWorkspaceFiles(true);
}

async function chooseWorkspace() {
  try {
    appState.snapshot = await window.companion.chooseWorkspace();
    syncWorkspaceTreeIdentity(appState.snapshot.workspacePath);
    render();
  } catch (error) {
    showError(error);
  }
}

function setContextLauncherOpen(open) {
  appState.contextLauncherOpen = open;
  if (open) {
    setSettingsSheetOpen(false);
    setModelPickerOpen(false);
  }
  renderContext();
}

function syncContextBounds() {
  if (!appState.snapshot) return;
  const active = appState.snapshot.context?.tabs.some((tab) => tab.id === appState.snapshot.context.activeTabId);
  const visible = appState.inspectorOpen
    && ["context", "preview"].includes(appState.inspectorMode)
    && Boolean(active)
    && !el["context-view"].classList.contains("hidden")
    && !appState.contextLauncherOpen
    && !document.getElementById("memory-entry").open
    && el["model-popover"].classList.contains("hidden")
    && el["model-picker"].classList.contains("hidden")
    && el["approval-modal"].classList.contains("hidden");
  const rect = el["context-browser-host"].getBoundingClientRect();
  void window.companion.setContextBounds({
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.max(0, Math.round(rect.width)),
    height: Math.max(0, Math.round(rect.height)),
    visible
  });
}

async function send() {
  const text = el.prompt.value.trim();
  if (!text || appState.sending || el["send-button"].disabled) return;
  const threadId = appState.snapshot.activeThreadId;
  const sources = appState.composerSources.get(threadId) || [];
  const approveForRun = el["run-consent"].checked;
  el["run-consent"].checked = false;
  appState.sending = true;
  appState.lastProgressAt = Date.now();
  el.prompt.value = "";
  resizePrompt();
  render();
  try {
    const selection=artifacts.selection();
    await window.companion.send({ text, threadId, sources, approveForRun, visualSelection:selection });
    artifacts.sent(selection);
    appState.composerSources.delete(threadId);
  } catch (error) {
    if (appState.snapshot.activeThreadId === threadId && !el.prompt.value.trim()) {
      el.prompt.value = text;
      resizePrompt();
    }
    showError(error.message || String(error));
    try { appState.snapshot = await window.companion.snapshot(); } catch { /* Keep the restored draft. */ }
  } finally {
    appState.sending = false;
    render();
  }
}

function showApproval(request) {
  if (appState.approval?.id === request.id || appState.approvalQueue.some(item => item.id === request.id)) return;
  if (appState.approval) {
    appState.approvalQueue.push(request);
    return;
  }
  appState.approval = request;
  el["approval-title"].textContent = request.title;
  el["approval-detail"].textContent = request.detail;
  el["allow-approval"].textContent = request.confirmLabel;
  el["approval-guidance"].value = "";
  el["deny-approval"].textContent = "Recusar";
  const canApproveForRun = request.risk === "standard" && (
    (request.kind === "file" && request.scope === "workspace-file") ||
    (request.kind === "command" && request.scope === "docker-sandbox"));
  el["approve-for-me"].classList.toggle("hidden", !canApproveForRun);
  el["approval-auto-note"].classList.toggle("hidden", !canApproveForRun);
  el["approval-modal"].classList.remove("hidden");
  void syncContextBounds();
}

el["approval-guidance"].addEventListener("input", () => {
  el["deny-approval"].textContent = el["approval-guidance"].value.trim() ? "Recusar e orientar" : "Recusar";
});

async function answerApproval(approved, approveForRun = false) {
  if (!appState.approval) return;
  const request = appState.approval;
  const { id } = request;
  appState.approval = null;
  el["approval-modal"].classList.add("hidden");
  void syncContextBounds();
  try {
    const guidance = approved ? "" : el["approval-guidance"].value.trim();
    await window.companion.answerApproval(id, approved, approveForRun, guidance);
    const next = appState.approvalQueue.shift();
    if (next) showApproval(next);
  } catch (error) {
    showApproval(request);
    showError(error);
  }
}

function showError(error) {
  const message = error instanceof Error ? error.message : String(error);
  el.toast.textContent = message.replace(/^Error invoking remote method '[^']+': Error:\s*/i, "");
  el.toast.classList.remove("hidden");
  clearTimeout(showError.timer);
  showError.timer = setTimeout(() => el.toast.classList.add("hidden"), 5500);
}

function resizePrompt() {
  el.prompt.style.height = "auto";
  el.prompt.style.height = `${Math.min(el.prompt.scrollHeight, 180)}px`;
}

function applyUiPreferences() {
  const theme = localStorage.getItem("companion.theme") || "system";
  document.documentElement.dataset.theme = theme;
  const savedWidth = Number(localStorage.getItem("companion.inspectorWidth"));
  if (Number.isFinite(savedWidth) && savedWidth >= 310 && savedWidth <= 900) {
    document.documentElement.style.setProperty("--context-inspector", `${Math.round(savedWidth)}px`);
  }
  const savedMode = localStorage.getItem("companion.inspectorMode");
  if (["context", "preview", "files", "memory", "artifacts", "library"].includes(savedMode)) appState.inspectorMode = savedMode;
  document.querySelectorAll("[data-theme]").forEach((button) => button.classList.toggle("active", button.dataset.theme === theme));
}

function setTheme(theme) {
  if (!["system", "dark", "light"].includes(theme)) return;
  localStorage.setItem("companion.theme", theme);
  applyUiPreferences();
}

function setSidebarCollapsed(collapsed) {
  appState.sidebarCollapsed = collapsed;
  localStorage.setItem("companion.sidebarCollapsed", String(collapsed));
  render();
}

function setSettingsSheetOpen(open) {
  if (appState.recommendationBusy && !open) return;
  if (open) {
    setModelPickerOpen(false);
    if (el["model-popover"].classList.contains("hidden") && appState.snapshot) {
      appState.settingsDraft = settingsDraft(appState.snapshot);
      el["provider-advanced"].open = false;
      el["environment-advanced"].open = false;
      el["model-settings-status"].textContent = "";
      renderModelSettings(appState.snapshot);
    }
  } else if (!appState.settingsBusy) {
    appState.settingsDraft = null;
    el["openai-key"].value = "";
  }
  el["model-popover"].classList.toggle("hidden", !open);
  el["model-scrim"].classList.toggle("hidden", !open);
  el["settings-button"].classList.toggle("active", open);
  if (open) void refreshProviderCatalog();
  void syncContextBounds();
}

function setModelPickerOpen(open) {
  if (open && appState.recommendationBusy) return;
  if (open) setSettingsSheetOpen(false);
  el["model-picker"].classList.toggle("hidden", !open);
  el["model-button"].classList.toggle("active", open);
  if (open) void refreshProviderCatalog();
  void syncContextBounds();
}

el["new-thread"].addEventListener("click", async () => {
  try {
    appState.showingArchived = false;
    appState.snapshot = await window.companion.newThread();
    appState.activities = [];
    appState.changes = [];
    appState.selectedOutputs = null;
    render({ type: "reset" });
  } catch (error) { showError(error); }
});
el["workspace-files-shortcut"].addEventListener("click", () => setInspectorMode("files"));
el["execution-details"].addEventListener("click", () => setInspectorMode("activity"));
el["execution-toggle"].addEventListener("click", () => {
  appState.executionOpen = !appState.executionOpen;
  render();
});
el["execution-close"].addEventListener("click", () => {
  appState.executionOpen = false;
  render();
  el["execution-toggle"].focus();
});
document.querySelectorAll("[data-execution-mode]").forEach(button => {
  button.addEventListener("click", () => setInspectorMode(button.dataset.executionMode, appState.selectedOutputs));
});
el["attach-source"].addEventListener("click", async () => {
  const threadId = appState.snapshot.activeThreadId;
  try {
    const sources = await window.companion.chooseTextSources(threadId);
    if (appState.snapshot.activeThreadId !== threadId || !sources.length) return;
    appState.composerSources.set(threadId, sources);
    renderComposerSources();
  } catch (error) { showError(error); }
});
el["bind-thread-workspace"].addEventListener("click", async () => {
  try { appState.snapshot = await window.companion.bindThreadWorkspace(); render(); }
  catch (error) { showError(error); }
});
el["thread-search"].addEventListener("input", () => { appState.threadQuery = el["thread-search"].value; renderThreadList(); });
el["archived-history"].addEventListener("click", () => {
  appState.showingArchived = !appState.showingArchived;
  renderThreadList();
});
el["restore-thread"].addEventListener("click", async () => {
  try {
    const snapshot = await window.companion.restoreThread(appState.snapshot.activeThreadId);
    appState.showingArchived = false;
    applyThreadHistorySnapshot(snapshot);
  } catch (error) { showError(error); }
});
el["open-unbound-history"].addEventListener("click", async () => {
  try { appState.snapshot = await window.companion.openUnboundHistory(); render(); }
  catch (error) { showError(error); }
});
el["sidebar-collapse"].addEventListener("click", () => setSidebarCollapsed(true));
el["sidebar-reveal"].addEventListener("click", () => setSidebarCollapsed(false));
document.getElementById("select-home").onclick=async()=>{
  try{appState.snapshot=await window.companion.selectHome();render()}catch(e){showError(e)}
};
el["workspace-button"].addEventListener("click", chooseWorkspace);
el["files-change-workspace"].addEventListener("click", chooseWorkspace);
el["workspace-tree-refresh"].addEventListener("click", refreshWorkspaceTree);
el["workspace-tree-collapse"].addEventListener("click", () => {
  appState.workspaceTree.expanded = new Set([""]);
  renderWorkspaceFiles(true);
});
el["model-context-tokens"].addEventListener("input",()=>{contextWindowEditing=true;el["model-context-status"].textContent="";});
el["model-context-alias"].addEventListener("change",()=>{contextWindowEditing=true;el["model-context-tokens"].value=appState.snapshot.modelContextWindows?.[el["model-context-alias"].value]??"";el["model-context-status"].textContent="";});
el["model-context-form"].addEventListener("submit",async event=>{
 event.preventDefault();if(contextWindowSaving)return;const alias=el["model-context-alias"].value,text=el["model-context-tokens"].value;contextWindowSaving=true;for(const id of ["model-context-save","model-context-alias","model-context-tokens"])el[id].disabled=true;
 try{appState.snapshot=await window.companion.setModelContextWindow(alias,text===""?null:Number(text));if(el["model-context-alias"].value===alias)contextWindowEditing=false;el["model-context-status"].textContent="Janela salva para as próximas execuções. A execução atual conserva sua configuração.";}catch(error){el["model-context-status"].textContent=String(error.message||error);}finally{contextWindowSaving=false;render();}
});
el["refresh-button"].addEventListener("click", async () => { appState.snapshot = await window.companion.refreshOllama(); render(); });
el["restart-engine"].addEventListener("click", async () => {
  el["restart-engine"].disabled = true;
  try { appState.snapshot = await window.companion.restartEngine(); render(); }
  catch (error) { showError(error); }
  finally { el["restart-engine"].disabled = Boolean(appState.snapshot?.running); }
});
el["refresh-model-catalog"].addEventListener("click", () => void refreshProviderCatalog(true));
el["refresh-picker-catalog"].addEventListener("click", () => void refreshProviderCatalog(true));
el["model-provider"].addEventListener("change", () => {
  const provider = el["model-provider"].value;
  appState.settingsDraft = settingsDraft(appState.snapshot, provider);
  el["environment-advanced"].open = false;
  el["openai-key"].value = "";
  el["model-settings-status"].textContent = "";
  renderModelSettings(appState.snapshot);
});
el["model-selection-mode"].addEventListener("change", () => {
  appState.settingsDraft.selectionMode = el["model-selection-mode"].value;
  renderModelSettings(appState.snapshot);
});
el["model-optimization-profile"].addEventListener("change", () => {
  appState.settingsDraft.optimizationProfile = el["model-optimization-profile"].value;
});
for (const role of modelRoleNames) {
  el[`role-${role}`].addEventListener("input", () => {
    appState.settingsDraft.roles[role] = el[`role-${role}`].value;
  });
}
el["provider-model-picker"].addEventListener("change", () => {
  const model = el["provider-model-picker"].value;
  appState.settingsDraft.selectionMode = model ? "custom" : "optimized";
  if (model) appState.settingsDraft.roles.executor = model;
  renderModelSettings(appState.snapshot);
});
el["web-research-enabled"].addEventListener("change", () => {
  appState.settingsDraft.webResearch.enabled = el["web-research-enabled"].checked;
});
el["web-research-context"].addEventListener("change", () => {
  appState.settingsDraft.webResearch.contextSize = el["web-research-context"].value;
});
el["web-research-domains"].addEventListener("input", () => {
  appState.settingsDraft.webResearch.allowedDomains = el["web-research-domains"].value.split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
});
el["save-model-settings"].addEventListener("click", async () => {
  if (appState.settingsBusy || !appState.settingsDraft) return;
  const draft = appState.settingsDraft;
  const openAiKey = draft.provider === "openai" ? el["openai-key"].value.trim() : "";
  if (draft.provider === "openai" && !appState.snapshot.openAiKeyStored && !openAiKey) {
    el["openai-key"].focus();
    return;
  }
  appState.settingsBusy = true;
  el["model-settings-status"].textContent = "Salvando…";
  renderModelSettings(appState.snapshot);
  try {
    const roles = Object.fromEntries(Object.entries(draft.roles).map(([role, model]) => [role, model.trim()]).filter(([, model]) => model));
    appState.snapshot = await window.companion.saveModelSettings({
      provider: draft.provider,
      selectionMode: draft.selectionMode,
      optimizationProfile: draft.optimizationProfile,
      webResearch: draft.webResearch,
      ...(roles.executor ? { roles } : {}),
      ...(openAiKey ? { openAiKey } : {}),
    });
    el["openai-key"].value = "";
    appState.catalogError = "";
    appState.settingsDraft = settingsDraft(appState.snapshot);
    el["model-settings-status"].textContent = "Configuração ativa.";
  } catch (error) {
    el["model-settings-status"].textContent = error?.message || String(error);
  } finally {
    appState.settingsBusy = false;
    render();
  }
});
el["clear-openai-key"].addEventListener("click", async () => {
  try {
    appState.snapshot = await window.companion.clearOpenAiKey();
    appState.catalogError = "";
    render();
    el["model-settings-status"].textContent = "Chave removida do Keychain.";
  } catch (error) { showError(error); }
});
el["context-button"].addEventListener("click", () => {
  setContextLauncherOpen(!appState.contextLauncherOpen);
});
document.querySelectorAll("[data-context-destination]").forEach((button) => button.addEventListener("click", () => setInspectorMode(button.dataset.contextDestination)));
document.addEventListener("pointerdown", (event) => {
  if (!appState.contextLauncherOpen || el["context-launcher"].contains(event.target) || el["context-button"].contains(event.target)) return;
  setContextLauncherOpen(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && appState.contextLauncherOpen) setContextLauncherOpen(false);
});
el["context-close"].addEventListener("click", () => {
  appState.inspectorOpen = false;
  appState.contextLauncherOpen = false;
  render();
  el["context-button"].focus();
});
document.querySelectorAll("[data-inspector-mode]").forEach((button) => button.addEventListener("click", () => setInspectorMode(button.dataset.inspectorMode)));
el.conversation.addEventListener("click", (event) => {
  const link = event.target.closest("button.message-link");
  if (link) openMessageLink(link);
});

function openMessageLink(link) {
  const { linkKind, linkTarget } = link.dataset;
  if (linkKind === "web") {
    void openInspectorSurface("context", linkTarget).catch(showError);
    return;
  }
  const thread = appState.snapshot.threads.find((candidate) => candidate.id === appState.snapshot.activeThreadId);
  if (linkKind === "workspace" && thread?.workspacePath && thread.workspacePath === appState.snapshot.workspacePath) {
    void openWorkspaceFile(linkTarget);
  } else {
    showError("Selecione o workspace desta conversa para abrir o arquivo.");
  }
}
async function openContextInput() {
  const input = el["context-input"];
  const submit = el["context-open-form"].querySelector("button");
  const value = input.value.trim();
  if (!value || submit.disabled) return;
  submit.disabled = true;
  try {
    const snapshot = await window.companion.openContext(value);
    if (input.value.trim() === value) input.value = "";
    updateContext(snapshot);
  } finally {
    submit.disabled = false;
  }
}
el["context-open-form"].addEventListener("submit", (event) => {
  event.preventDefault();
  void openContextInput().catch(showError);
});
el["context-external-toggle"].addEventListener("click", () => performContextAction(() => window.companion.setContextExternalAccess(!appState.snapshot.context.externalAccess)));
el["context-agent-toggle"].addEventListener("click", () => performContextAction(() => window.companion.setContextAgentControl(!appState.snapshot.context.agentControl)));
el["context-managed-browser-toggle"].addEventListener("click", () => performContextAction(() => window.companion.setContextManagedBrowser(appState.snapshot.context.agentTarget !== "managed-browser")));
el["context-back"].addEventListener("click", () => performContextAction(() => window.companion.navigateContext("back")));
el["context-forward"].addEventListener("click", () => performContextAction(() => window.companion.navigateContext("forward")));
el["context-reload"].addEventListener("click", () => performContextAction(() => window.companion.navigateContext("reload")));
el["context-include"].addEventListener("click", () => {
  const id = appState.snapshot.context.activeTabId;
  if (id) void performContextAction(() => window.companion.toggleContextIncluded(id));
});
el["inspector-resizer"].addEventListener("pointerdown", (event) => {
  if (!appState.inspectorOpen || window.innerWidth <= 980) return;
  const startX = event.clientX;
  const startWidth = document.querySelector(".inspector").getBoundingClientRect().width;
  const canvasMin = parseFloat(getComputedStyle(document.querySelector(".app-shell")).getPropertyValue("--canvas-min"));
  document.body.classList.add("resizing-inspector");
  const move = (moveEvent) => {
    const sidebar = document.querySelector(".sidebar").getBoundingClientRect().width;
    const execution = el["execution-rail"].getBoundingClientRect().width;
    const maximum = Math.min(900, window.innerWidth - sidebar - execution - canvasMin);
    const minimum = Math.min(300, maximum);
    const width = Math.max(minimum, Math.min(maximum, startWidth + startX - moveEvent.clientX));
    document.documentElement.style.setProperty("--context-inspector", `${Math.round(width)}px`);
  };
  const stop = () => {
    const width = Math.round(document.querySelector(".inspector").getBoundingClientRect().width);
    if (width >= 310) localStorage.setItem("companion.inspectorWidth", String(width));
    document.body.classList.remove("resizing-inspector");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
});
el["model-button"].addEventListener("click", () => {
  setModelPickerOpen(el["model-picker"].classList.contains("hidden"));
});
el["settings-button"].addEventListener("click", () => {
  setSettingsSheetOpen(el["model-popover"].classList.contains("hidden"));
});
el["web-research-toggle"].addEventListener("click", async () => {
  if (appState.webResearchBusy) return;
  const enabled = appState.snapshot.webResearch?.enabled !== true;
  appState.webResearchBusy = true;
  render();
  try {
    appState.snapshot = await window.companion.setWebResearch(enabled);
  } catch (error) {
    showError(error);
  } finally {
    appState.webResearchBusy = false;
    render();
  }
});
el["close-models"].addEventListener("click", () => {
  if (!appState.recommendationBusy) setSettingsSheetOpen(false);
});
el["close-model-picker"].addEventListener("click", () => setModelPickerOpen(false));
el["model-scrim"].addEventListener("click", () => setSettingsSheetOpen(false));
el["theme-control"].addEventListener("click", (event) => setTheme(event.target.dataset.theme));
el["runtime-button"].addEventListener("click", () => {
  setModelPickerOpen(false);
  if (!appState.recommendationBusy) setSettingsSheetOpen(false);
  el["runtime-popover"].classList.toggle("hidden");
});
el["close-runtimes"].addEventListener("click", () => el["runtime-popover"].classList.add("hidden"));
document.querySelectorAll("[data-runtime]").forEach((button) => button.addEventListener("click", async () => {
  appState.snapshot = await window.companion.setAgentRuntime(button.dataset.runtime);
  el["runtime-popover"].classList.add("hidden");
  render();
}));
el["pull-model-button"].addEventListener("click", async () => {
  el["pull-progress"].textContent = "Iniciando download…";
  try { appState.snapshot = await window.companion.pullModel(el["pull-model-input"].value.trim()); render(); }
  catch (error) { showError(error.message || String(error)); }
});
el["recommend-models"].addEventListener("click", () => runRecommendation());
el["reanalyze-models"].addEventListener("click", () => runRecommendation("Reanalisando com o modelo local…"));
el["cancel-recommendation"].addEventListener("click", async () => {
  el["advisor-progress-title"].textContent = "Cancelando análise…";
  el["cancel-recommendation"].disabled = true;
  try { await window.companion.cancelRecommendation(); }
  catch (error) { showError(error?.message || String(error)); }
  finally { el["cancel-recommendation"].disabled = false; }
});
el["public-catalog-toggle"].addEventListener("change", async () => {
  try { appState.snapshot = await window.companion.setPublicOllamaCatalog(el["public-catalog-toggle"].checked); render(); }
  catch (error) { showError(error); }
});
el["docker-sandbox-toggle"].addEventListener("change", async () => {
  try { appState.snapshot = await window.companion.setDockerSandbox(el["docker-sandbox-toggle"].checked); render(); }
  catch (error) { el["docker-sandbox-toggle"].checked = !el["docker-sandbox-toggle"].checked; showError(error); }
});
el["prepare-docker"].addEventListener("click", async () => {
  const button = el["prepare-docker"];
  button.disabled = true;
  button.textContent = "Preparando…";
  el["docker-sandbox-status"].textContent = "Aguardando confirmação para baixar as imagens…";
  try {
    const prepared = await window.companion.prepareDocker();
    if (prepared) {
      appState.snapshot = prepared;
      render();
      el["docker-sandbox-status"].textContent = "Imagens verificadas e prontas para execução isolada.";
    } else {
      render();
    }
  } catch (error) {
    showError(error);
  } finally {
    button.textContent = "Preparar imagens Docker";
    button.disabled = !appState.snapshot?.dockerSandboxEnabled;
  }
});
el["refresh-public-catalog"].addEventListener("click", async () => {
  await runRecommendation("Atualizando catálogo e analisando…", () => window.companion.refreshPublicOllamaCatalog());
});
el["apply-recommendation"].addEventListener("click", async () => {
  const roles = Object.fromEntries([...el["recommendation-roles"].querySelectorAll("[data-role-model]")]
    .map((input) => [input.dataset.roleModel, input.value.trim()]));
  await applyRoleConfiguration(roles, "Configuração ideal");
});
el["apply-installed-recommendation"].addEventListener("click", async () => {
  const roles = Object.fromEntries([...el["recommendation-installed-roles"].querySelectorAll("[data-installed-role-model]")]
    .map((input) => [input.dataset.installedRoleModel, input.value.trim()]));
  await applyRoleConfiguration(roles, "Configuração instalada");
});
el["pull-recommended"].addEventListener("click", async () => {
  const button = el["pull-recommended"];
  button.disabled = true;
  button.textContent = "Baixando…";
  setRecommendationNotice("Iniciando downloads dos modelos ausentes…", "active");
  try {
    appState.snapshot = await window.companion.pullRecommended();
    setRecommendationNotice("Downloads concluídos. A configuração ideal está pronta para uso.", "success");
    render();
  } catch (error) {
    setRecommendationNotice(error?.message || String(error), "error");
    showError(error);
  } finally {
    button.textContent = "Baixar ausentes";
    button.disabled = !appState.snapshot?.lastRecommendation?.requiredPulls?.length;
  }
});
el["setup-action"].addEventListener("click", async () => {
  if (!appState.snapshot.workspacePath) {
    if (el["thread-workspace-binding"].classList.contains("hidden")) await chooseWorkspace();
    else el["bind-thread-workspace"].click();
    return;
  }
  if (appState.snapshot.modelProvider === "openai" && (!appState.snapshot.openAiKeyStored || !appState.snapshot.modelRoles?.executor)) {
    setSettingsSheetOpen(true);
    return;
  }
  if (appState.snapshot.modelProvider === "ollama" && !appState.snapshot.ollama.connected) appState.snapshot = await window.companion.refreshOllama();
  else if (appState.snapshot.modelProvider === "ollama") appState.snapshot = await window.companion.pullModel(appState.snapshot.modelRoles?.executor || "qwen3-coder:30b");
  render();
});
el["mode-control"].addEventListener("click", async (event) => {
  const mode = event.target.dataset.mode;
  if (!mode) return;
  appState.snapshot = await window.companion.setMode(mode);
  render();
});
el.prompt.addEventListener("input", resizePrompt);
el.prompt.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } });
el["send-button"].addEventListener("click", send);
el["cancel-button"].addEventListener("click", () => window.companion.cancel());
el["open-workspace-run"].addEventListener("click", async () => {
  try { appState.snapshot = await window.companion.openWorkspaceRun(); render({ type: "reset" }); }
  catch (error) { showError(error); }
});
el["resume-workspace-run"].addEventListener("click", async () => {
  el["resume-workspace-run"].disabled = true;
  try { appState.snapshot = await window.companion.resumeWorkspaceRun(); render({ type: "reset" }); }
  catch (error) { showError(error); }
  finally { el["resume-workspace-run"].disabled = false; }
});
el["cancel-workspace-run"].addEventListener("click", async () => {
  el["cancel-workspace-run"].disabled = true;
  try { appState.snapshot = await window.companion.cancelWorkspaceRun(); render(); }
  catch (error) { showError(error); }
  finally { el["cancel-workspace-run"].disabled = false; }
});
el["deny-approval"].addEventListener("click", () => answerApproval(false));
el["approve-for-me"].addEventListener("click", () => answerApproval(true, true));
el["allow-approval"].addEventListener("click", () => answerApproval(true));
document.querySelectorAll("[data-prompt]").forEach((button) => button.addEventListener("click", () => { el.prompt.value = button.dataset.prompt; resizePrompt(); el.prompt.focus(); }));
el["jump-latest"].addEventListener("click", scrollConversationToBottom);
el.conversation.addEventListener("wheel", () => { readerAnchorLocked = false; }, { passive: true });
el.conversation.addEventListener("pointerdown", () => { readerAnchorLocked = false; });
el.conversation.addEventListener("scroll", () => {
  if (readerAnchorLocked) return;
  conversationPinnedToBottom = conversationIsNearBottom();
  if (conversationPinnedToBottom) resetConversationScroll();
});
window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  setModelPickerOpen(false);
  el["runtime-popover"].classList.add("hidden");
  if (!appState.recommendationBusy) setSettingsSheetOpen(false);
});

function basename(value) { return value.split(/[\\/]/).filter(Boolean).at(-1) || value; }
function formatBytes(value) { if (!value) return ""; const units = ["B", "KB", "MB", "GB"]; const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1); return `${(value / 1024 ** index).toFixed(index > 1 ? 1 : 0)} ${units[index]}`; }
function relativeTime(value) { const minutes = Math.floor((Date.now() - value) / 60000); if (minutes < 1) return "agora"; if (minutes < 60) return `${minutes} min`; const hours = Math.floor(minutes / 60); if (hours < 24) return `${hours} h`; return new Date(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }); }
function paragraph(text, className) { const node = document.createElement("p"); node.textContent = text; if (className) node.className = className; return node; }
function activityIcon(kind) { return ({ browser: "◎", context: "⌁", read: "▤", search: "⌕", edit: "✎", command: ">_", thinking: "◇", verification: "✓" })[kind] || "·"; }
