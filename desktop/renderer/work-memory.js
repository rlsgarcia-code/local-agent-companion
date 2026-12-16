const labels = {
  front: "Frente", round: "Rodada", direction: "Direção", finding: "Achado",
  hypothesis: "Hipótese", procedure: "Procedimento", proposal: "Proposta", question: "Questão", blocker: "Bloqueio",
};
const statuses = { active: "Em andamento", queued: "Aguardando síntese", unavailable: "Síntese indisponível" };
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(label, callback) {
  const button = element("button", label);
  button.type = "button";
  button.addEventListener("click", callback);
  return button;
}

export function renderWorkMemory(container, page, { search, openSource, openThread, valid, reload }) {
  function failed(target, error) {
    if (valid()) target.append(element("p", error.message, "workspace-tree-message error"));
  }

  function displayNode(target, node, expanded = false) {
    const details = element("details", "", "memory-branch work-memory-node");
    const heading = element("summary");
    heading.append(element("span", node.title), element("small", node.disabled ? "Desativado" : statuses[node.status] || labels[node.kind]));
    details.append(heading);
    target.append(details);
    let loaded = false;
    details.addEventListener("toggle", async () => {
      if (!details.open || loaded) return;
      loaded = true;
      try {
        const entry = await window.companion.workMemoryGet(node.id);
        if (!valid()) return;
        if (!entry) throw new Error("O registro não está mais disponível neste workspace.");
        const body = element("div", "", "work-memory-body");
        details.append(body);
        body.append(element("p", entry.summary));
        if (entry.kind !== "front") body.append(element("small", date.format(entry.updatedAt)));
        if (entry.request && entry.request !== entry.title) {
          const original = element("details", "", "memory-branch");
          original.append(element("summary", "Pedido da rodada"), element("p", entry.request));
          body.append(original);
        }
        if (entry.state?.length) {
          const state = element("details", "", "memory-branch");
          state.append(element("summary", "Estado da frente"));
          for (const item of entry.state) state.append(action(labels[item.kind] + " · " + item.title, async () => {
            const record = await window.companion.workMemoryGet(item.id);
            if (valid() && record) displayNode(state, record, true);
          }));
          body.append(state);
        }
        if (entry.procedure) {
          const p = entry.procedure;
          body.append(element("h4", "Como verificar"), element("p", p.method),
            element("p", p.step?.join(" ")),
            element("p", [...p.criteria, ...p.targets, ...p.inputs].join(" · ")),
            element("p", p.expected), element("p", "Limites · " + p.limits),
            element("small", [p.image, p.imageId, new Date(p.confirmedAt).toLocaleString(),
              p.successes + " confirmações e " + p.failures + " falhas na rodada"].join(" · ")));
        } else if (entry.kind === "procedure") body.append(element("small", "Histórico sem prova vinculada"));
        if (entry.report || entry.proofIds?.length) {
          const round = entry.report ? entry : await window.companion.workMemoryGet(entry.parentId);
          if (!valid()) return;
          if (round?.report) {
            const proof = element("details", "", "memory-branch");
            proof.append(element("summary", "Verificações, comandos e artefatos"));
            const { validations = [], checks, artifacts, pending, criteria, capabilities, limited } = round.report;
            const include = index => entry.report || entry.proofIds.includes(round.proofIds[index]);
            if (entry.report) {
              for (const criterion of criteria) proof.append(element("p", criterion));
              if (pending) proof.append(element("p", "Pendente · " + pending));
              if (limited) proof.append(element("small", "Inventário parcial"));
              proof.append(element("small", capabilities.join(", ")));
            }
            validations.forEach((item, index) => {
              if (!include(index)) return;
              const p = item.proof;
              proof.append(element("p", [p?.accepted ? "Confirmado" : item.status, item.validator,
                p?.criterionIds.join(", "), p?.justification, p?.command, item.detail,
                item.snapshot && "SHA-256 " + item.snapshot].filter(Boolean).join(" · ")));
            });
            checks.forEach((check, index) => {
              if (include(validations.length + index)) proof.append(element("p", [
                "#" + check.sequence, check.success ? "Concluído" : "Falhou", check.image,
                check.cwd, check.network ? "Rede externa" : "Sem rede", check.command, check.detail,
              ].join(" · ")));
            });
            artifacts.forEach((item, index) => {
              if (include(validations.length + index + checks.length)) proof.append(element("p", [
                item.command ? "#" + item.command : "Edição", item.path, item.bytes + " bytes", "SHA-256 " + item.sha256,
              ].join(" · ")));
            });
            body.append(proof);
          }
        }
        if (entry.result) {
          const result = element("details", "", "memory-branch");
          result.append(element("summary", "Resultado registrado"), element("p", entry.result));
          body.append(result);
        }
        if (search && entry.parentId) {
          body.append(action("Abrir registro superior", async () => {
            try {
              const parent = await window.companion.workMemoryGet(entry.parentId);
              if (valid() && parent) {
                const destination = element("div");
                target.replaceChildren(destination);
                displayNode(destination, parent, true);
              }
            } catch (error) { failed(body, error); }
          }));
        }
        const actions = element("div", "", "work-memory-actions");
        if (entry.procedure) actions.append(action(entry.disabled ? "Reativar" : "Desativar", async () => {
          try {
            await window.companion.workMemoryCorrect({ id: entry.id, revision: entry.revision, disabled: !entry.disabled });
            if (valid()) reload();
          } catch (error) { failed(body, error); }
        }));
        if (entry.threadId) actions.append(action("Abrir conversa", async () => {
          try { await openThread(entry.threadId, valid); } catch (error) { failed(body, error); }
        }));
        actions.append(action("Corrigir", () => edit(body, entry)), action("Remover…", async () => {
          try {
            if (await window.companion.workMemoryRemove({ id: entry.id, revision: entry.revision }) && valid()) reload();
          } catch (error) { failed(body, error); }
        }));
        body.append(actions);
        if (entry.sources.length) {
          const sources = element("details", "", "memory-branch");
          sources.append(element("summary", "Fontes"));
          for (const source of entry.sources) {
            const button = action(source.label, () => void openSource(source.id).catch(error => failed(body, error)));
            button.className = "memory-reading";
            sources.append(button);
          }
          body.append(sources);
        }
        if (entry.childCount) await children(body, entry.id);
      } catch (error) {
        failed(details, error);
      }
    });
    details.open = expanded;
  }

  async function children(target, parentId, before, procedures) {
    const page = await window.companion.workMemoryList({ parentId, procedures, ...(before === undefined ? {} : { before }) });
    if (!valid()) return;
    for (const child of page.items) displayNode(target, child);
    if (page.next !== null) {
      const more = action("Carregar mais", async () => {
        more.disabled = true;
        try {
          await children(target, parentId, page.next, procedures);
          more.remove();
        } catch (error) { failed(target, error); more.disabled = false; }
      });
      target.append(more);
    }
  }

  function edit(target, entry) {
    if (target.querySelector("form")) return;
    const form = element("form", "", "work-memory-edit");
    const title = element("input");
    title.required = true;
    title.maxLength = 160;
    title.value = entry.title;
    const summary = element("textarea");
    summary.required = true;
    summary.maxLength = 2400;
    summary.value = entry.summary;
    const front = element("select");
    front.append(new Option("Manter frente atual", ""));
    const save = element("button", "Salvar");
    save.type = "submit";
    const label = (text, input) => {
      const wrapper = element("label", text);
      wrapper.append(input);
      return wrapper;
    };
    form.append(label("Título", title), label("Síntese", summary));
    if (entry.kind === "round") {
      form.append(label("Frente", front));
      const loadFronts = async (before) => {
        const page = await window.companion.workMemoryList({ ...(before === undefined ? {} : { before }), limit: 40 });
        if (!valid() || !form.isConnected) return;
        for (const node of page.items) if (node.id !== entry.parentId) front.append(new Option(node.title, node.id));
        if (page.next !== null) await loadFronts(page.next);
      };
      void loadFronts().catch(error => failed(form, error));
    }
    form.append(save, action("Cancelar", () => form.remove()));
    form.addEventListener("submit", async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        const values = {
          id: entry.id, revision: entry.revision,
          ...(title.value !== entry.title ? { title: title.value } : {}),
          ...(summary.value !== entry.summary ? { summary: summary.value } : {}),
          ...(front.value ? { frontId: front.value } : {}),
        };
        if (Object.keys(values).length > 2) await window.companion.workMemoryCorrect(values);
        if (valid()) reload();
      } catch (error) { failed(form, error); save.disabled = false; }
    });
    target.append(form);
    title.focus();
  }

  container.replaceChildren();
  if (!search) {
    const procedures = element("details", "", "memory-branch");
    procedures.classList.add("work-procedures");
    procedures.append(element("summary", "Procedimentos"));
    let fetching = false;
    procedures.addEventListener("toggle", async () => {
      if (fetching || !procedures.open || procedures.childElementCount > 1) return;
      fetching = true;
      try {
        await children(procedures, undefined, undefined, "all");
        if (valid() && procedures.childElementCount === 1)
          procedures.append(element("p", "Nenhum procedimento registrado neste workspace."));
      } catch (error) { failed(procedures, error); } finally { fetching = false; }
    });
    container.append(procedures);
    if (page.purpose || page.direction) {
      const overview = element("div", "", "work-memory-overview");
      if (page.purpose) overview.append(element("h3", "Propósito atual"), element("p", page.purpose));
      if (page.direction) overview.append(element("h3", "Direção registrada"), element("p", page.direction.summary));
      container.append(overview);
    }
    for (const [title, entries] of [["Mudanças de direção", page.recentDirections], ["Questões abertas", page.openQuestions]]) {
      if (!entries?.length) continue;
      const section = element("details", "", "memory-branch");
      section.append(element("summary", title));
      for (const entry of entries) displayNode(section, entry);
      container.append(section);
    }
  }
  if (!page.items.length) container.append(element("p", search ? "Nenhum registro encontrado."
    : "As próximas rodadas deste workspace aparecerão aqui.", "workspace-tree-message"));
  for (const entry of page.items) displayNode(container, entry);
}
