import { updateMarkdownContent } from "./message-markdown.ts";
import { renderPersonal } from "./media.js";
import { renderWorkMemory } from "./work-memory.js";

export function workspaceMemoryPanel(openLink, openThread) {
  const panel = document.getElementById("workspace-memory-view");
  const tree = document.getElementById("memory-tree");
  const search = document.getElementById("memory-search");
  const more = document.getElementById("memory-more");
  const dialog = document.getElementById("memory-entry");
  const roundDetails = document.getElementById("memory-entry-round");
  const documentDetails = document.getElementById("memory-document");
  const sourceDetails = document.getElementById("memory-entry-source-details");
  const clearButton = document.getElementById("memory-clear");
  const deleteButton = document.getElementById("memory-delete");
  const status = document.getElementById("memory-status");
  const indexing = document.getElementById("memory-indexing");
  const entryError = document.getElementById("memory-entry-error");
  const switches = Array.from(panel.querySelectorAll("[data-memory-kind]"));
  const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
  let workspace = null;
  let visible = false;
  let kind = "file";
  let items = [];
  let cursor = null;
  let generation = 0;
  let timer;
  let refreshTimer;
  let entryTimer;
  let entryRequest = 0;
  let currentEntry = null;
  let workPage = null;
  let deleting = false;
  const expanded = new Set();

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function branch(parent, label, key, count) {
    const details = element("details", "", "memory-branch");
    details.open = expanded.has(key);
    const summary = element("summary");
    summary.append(element("span", label));
    if (count !== undefined) summary.append(element("small", String(count)));
    details.append(summary);
    details.addEventListener("toggle", () => details.open ? expanded.add(key) : expanded.delete(key));
    parent.append(details);
    return details;
  }

  function render() {
    tree.replaceChildren();
    more.hidden = cursor === null;
    if (!items.length) {
      tree.append(element("p", search.value.trim() ? "Nenhum registro encontrado."
        : kind === "file" ? "As leituras do agente aparecerão aqui." : "As pesquisas do agente aparecerão aqui.", "workspace-tree-message"));
      return;
    }
    const groups = Map.groupBy(items, item => kind === "file" ? item.path : item.question);
    const directories = new Map();
    for (const [key, records] of Array.from(groups).sort(([a], [b]) => String(a).localeCompare(String(b), "pt-BR"))) {
      if (kind === "web") {
        const section = branch(tree, key, `web:${key}`, records.length);
        section.append(...records.map(item => row(item, item.query || item.source)));
        continue;
      }
      let parent = tree;
      const parts = key.split("/");
      const filename = parts.pop();
      let directory = "";
      for (const part of parts) {
        directory += `/${part}`;
        if (!directories.has(directory)) directories.set(directory, branch(parent, part, `folder:${directory}`));
        parent = directories.get(directory);
      }
      const file = branch(parent, filename, `file:${key}`, records.length);
      file.append(...records.map(item => row(item, item.sourceQuestion || item.question.trim() || "Leitura do arquivo")));
    }
  }

  function row(item, label) {
    const button = element("button", "", "memory-reading");
    button.type = "button";
    button.title = label;
    button.append(element("span", label), element("small", date.format(item.createdAt)));
    button.addEventListener("click", () => void open(item.id).catch(error => {
      tree.prepend(element("p", error.message, "workspace-tree-message error"));
    }));
    return button;
  }

  async function open(id, expandSource = false) {
    const requestedWorkspace = workspace;
    const request = ++entryRequest;
    const entry = await window.companion.readWorkspaceMemory(id);
    if (request !== entryRequest || requestedWorkspace !== workspace) return;
    if (!entry) throw new Error("Este registro foi apagado ou não está disponível neste workspace.");
    currentEntry = entry.id;
    entryError.classList.add("hidden");
    const fileReading = entry.kind === "file";
    roundDetails.open = false;
    sourceDetails.open = !fileReading || (expandSource && !entry.sourceAnswer);
    document.getElementById("memory-source-answer").classList.toggle("hidden", !fileReading);
    documentDetails.open = false;
    documentDetails.classList.toggle("hidden", !fileReading);
    dialog.scrollTop = 0;
    document.getElementById("memory-entry-title").textContent = entry.path || "Consulta web";
    document.getElementById("memory-entry-meta").textContent = `${date.format(entry.createdAt)} · ${entry.source}`;
    document.getElementById("memory-entry-question").textContent = entry.question;
    const query = document.getElementById("memory-entry-query");
    query.textContent = entry.query || "";
    query.classList.toggle("hidden", !entry.query);
    document.getElementById("memory-entry-source-label").textContent = entry.kind === "file" ? "Trecho lido" : "Fontes retornadas";
    const excerpt = document.getElementById("memory-entry-excerpt");
    excerpt.textContent = entry.excerpt || (entry.kind === "file" ? "Arquivo vazio." : "O provedor não retornou fontes para esta consulta.");
    if (entry.truncated) excerpt.textContent += "\n\n[Trecho limitado para a memória]";
    renderAnswers(entry);
    if (!dialog.open) dialog.showModal();
  }

  function renderAnswers(entry) {
    clearTimeout(entryTimer);
    if (entry.analysisStatus === "pending" || entry.analysisStatus === "analyzing")
      entryTimer = setTimeout(() => refreshEntry(entry.id), 1000);
    document.getElementById("memory-source-question").textContent = entry.sourceQuestion ||
      (entry.runInProgress ? "Aguardando a pergunta específica desta leitura…" : "Este registro não tem uma pergunta específica.");
    const context = document.getElementById("memory-document-context");
    if (entry.documentContext) updateMarkdownContent(context, entry.documentContext);
    else context.textContent = entry.path
      ? `Pista inicial pelo caminho: ${entry.path}. O contexto detalhado ainda não foi salvo.`
      : "O contexto detalhado ainda não foi salvo.";
    const sourceAnswer = document.getElementById("memory-entry-source-answer");
    if (entry.sourceAnswer) updateMarkdownContent(sourceAnswer, entry.sourceAnswer);
    else sourceAnswer.textContent = ({
      pending: "Análise deste trecho na fila.",
      analyzing: "Analisando este trecho…",
      unavailable: "A análise ficou indisponível. O trecho continua salvo.",
    })[entry.analysisStatus] || (entry.runInProgress ? "Aguardando a análise deste trecho…" : "Esta leitura não tem uma resposta específica salva.");
    const answer = document.getElementById("memory-entry-answer");
    if (entry.answer) updateMarkdownContent(answer, entry.answer);
    else answer.textContent = entry.runInProgress ? "A rodada ainda está em andamento." : "Nenhuma resposta foi registrada.";
  }

  function refreshEntry(id = currentEntry) {
    if (!dialog.open || !id || currentEntry !== id) return;
    const requestedWorkspace = workspace;
    const request = entryRequest;
    void window.companion.readWorkspaceMemory(id).then(entry => {
      if (entry && request === entryRequest && currentEntry === id && workspace === requestedWorkspace && dialog.open)
        renderAnswers(entry);
    }).catch(() => { /* Keep the displayed snapshot if the engine is reconnecting. */ });
  }

  async function load(append = false, quiet = false) {
    const request = ++generation;
    more.disabled = true;
    if (!append && !quiet) tree.replaceChildren(element("p", "Carregando memória…", "workspace-tree-message"));
    try {
      if (!workspace) {
        tree.replaceChildren(element("p", "Escolha um workspace para consultar a memória.", "workspace-tree-message"));
        more.hidden = true;
        return;
      }
      if(kind==="personal"){
        if(indexing)indexing.hidden=true;
        clearTimeout(refreshTimer);
        more.hidden=true;
        return await renderPersonal(tree,search.value,()=>request===generation&&visible,()=>load());
      }
      const work = kind === "work";
      const query = search.value;
      const page = work ? await window.companion.workMemoryOverview({ query, ...(append ? { before: cursor } : {}) })
        : await window.companion.listWorkspaceMemory({
        kind, query: search.value, ...(append ? { before: cursor } : {}),
      });
      if (request !== generation) return;
      if (indexing) {
        const pending = work ? page.pending : page.analysisPending;
        indexing.hidden = !pending;
        indexing.textContent = pending ? `Atualizando memória · ${pending} ${work ? "rodada(s)" : "leitura(s)"}` : "";
      }
      clearTimeout(refreshTimer);
      if ((work ? page.pending : page.analysisPending) && visible) refreshTimer = setTimeout(() => {
        if (visible) void load(false, true);
      }, 1000);
      items = append ? [...items, ...page.items] : page.items;
      cursor = page.next;
      if (work) {
        const nextPage = { ...page, items };
        if (quiet && JSON.stringify(workPage) === JSON.stringify(nextPage)) return;
        workPage = nextPage;
        renderWorkMemory(tree, workPage, {
          search: query.trim(), openSource: open, openThread,
          valid: () => visible && kind === "work" && workPage === nextPage, reload: () => void load(),
        });
        more.hidden = cursor === null;
        return;
      }
      workPage = null;
      render();
    } catch (error) {
      if (request !== generation) return;
      more.hidden = true;
      tree.replaceChildren(element("p", error.message, "workspace-tree-message error"));
    } finally {
      if (request === generation) more.disabled = false;
    }
  }

  async function removeMemory(selection) {
    if (!workspace || deleting) return;
    const requestedWorkspace = workspace;
    const clearing = selection === "workspace";
    const feedback = clearing ? status : entryError;
    feedback.classList.add("hidden");
    deleting = true;
    clearButton.disabled = true;
    deleteButton.disabled = true;
    try {
      const result = await window.companion.removeWorkspaceMemory(selection);
      if (!result || workspace !== requestedWorkspace) return;
      entryRequest++;
      if (dialog.open) dialog.close();
      if (clearing) {
        expanded.clear();
        search.value = "";
      }
      status.textContent = clearing
        ? (result.deleted ? "Memória do workspace limpa." : "A memória deste workspace já está vazia.")
        : (result.deleted ? "Registro apagado." : "Este registro já foi apagado.");
      status.classList.remove("hidden");
      if (visible) await load();
    } catch (error) {
      if (workspace === requestedWorkspace) {
        feedback.textContent = error.message;
        feedback.classList.remove("hidden");
      }
    } finally {
      deleting = false;
      clearButton.disabled = !workspace;
      deleteButton.disabled = false;
    }
  }

  clearButton.addEventListener("click", () => void removeMemory("workspace"));
  deleteButton.addEventListener("click", () => {
    if (currentEntry) void removeMemory({ id: currentEntry });
  });

  dialog.addEventListener("click", event => {
    const link = event.target.closest("button.message-link");
    if (!link) return;
    dialog.close();
    openLink(link);
  });
  dialog.addEventListener("close", () => clearTimeout(entryTimer));
  for (const button of switches) button.addEventListener("click", () => {
    kind = button.dataset.memoryKind;
    workPage = null;
    clearButton.hidden = kind === "work" || kind==="personal";
    for (const choice of switches) choice.setAttribute("aria-pressed", String(choice === button));
    void load();
  });
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (visible) void load(); }, 160);
  });
  more.addEventListener("click", () => { if (cursor !== null) void load(true); });
  panel.querySelector("#memory-refresh").addEventListener("click", () => void load());

  return {
    open,
    show(nextVisible, nextWorkspace) {
      panel.classList.toggle("hidden", !nextVisible);
      if (workspace !== nextWorkspace) {
        clearTimeout(refreshTimer);
        clearTimeout(entryTimer);
        if (indexing) indexing.hidden = true;
        items = [];
        workPage = null;
        cursor = null;
        search.value = "";
        expanded.clear();
        status.classList.add("hidden");
        currentEntry = null;
        if (dialog.open) dialog.close();
        generation++;
        entryRequest++;
      }
      const refresh = nextVisible && (!visible || workspace !== nextWorkspace);
      workspace = nextWorkspace;
      visible = nextVisible;
      clearButton.disabled = !workspace || deleting;
      if (refresh) void load();
    },
    refreshEntry,
    refresh() {
      if (visible) void load();
      refreshEntry();
    },
  };
}
