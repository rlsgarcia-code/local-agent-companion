import { randomUUID } from "node:crypto";
import { applications } from "./domain.mjs";

export function registration(name, project, tools = applications[name].tools) {
  return {
    product: "companion-app", profile: applications[name].profile, workspace: project,
    providers: ["ollama"], hostTools: tools.map(t => t.name), toolCatalog: tools,
  };
}

export async function negotiate(client, app, features = ["app-catalog-v1", "app-decisions-v1"]) {
  const info = await client.engineInfo();
  if (info.protocol !== "1.0" || info.product !== "companion-app" ||
      features.some(cap => !info.capabilities.includes(cap)) ||
      info.application?.profile !== app.profile ||
      JSON.stringify(info.application.tools) !== JSON.stringify(app.hostTools))
    throw Error("Atualize motor e SDK e confira o perfil e o catálogo registrados.");
  return info.application;
}

export async function begin(client, domain, name, provider, objective, options = {}) {
  const app = applications[name];
  if (typeof objective !== "string" || !objective.trim()) throw Error("Escreva o objetivo.");
  if (name === "tasks" && options.handoff) {
    const fresh = await client.readHandoff(options.handoff);
    if (fresh.result) throw Error("Consulte o recibo já disponível.");
  }
  const previous = domain.load("current");
  if (previous) {
    const run = previous.runId
      ? await client.call("runs.get", { id: previous.runId })
      : await client.call("runs.find", { sessionId: previous.sessionId, key: previous.key });
    if (!run || !["completed", "failed", "cancelled"].includes(run.state))
      throw Error("Retome o pedido pendente antes de iniciar outro.");
  }
  const snapshot = options.sessionId && await client.snapshotSession(options.sessionId);
  const { id: sessionId } = snapshot?.session ??
    await client.call("sessions.create", { title: objective.slice(0, 100) });
  // Older assistant answers may mention superseded rules. The focused selection below is authoritative for this turn.
  const history = (snapshot?.domain?.messages ?? []).slice(-12)
    .filter(turn => ["user","assistant"].includes(turn.role) && typeof turn.content === "string" && !turn.status)
    .map(({ role, content }) => ({ role, content: content.slice(-3000) }));
  const key = randomUUID();
  const mode = options.plan ? "plan" : "review";
  const policy = { runtime: "standard", mode };
  const goal = await client.call("goals.create", { ...policy, key, sessionId, objective });
  await client.call("goals.activate", { id: goal.id });
  const spec = {
    ...policy, goalId: goal.id, provider,
    applicationFocus: options.focus ?? app.focus,
    systemPrompt: app.instructions + " Se faltar um dado, use ask_user se estiver habilitado. Sem ele, pergunte na resposta e aguarde. " +
      "Para confirmar alterações use a leitura atual da aplicação. Uma proposta ou recusa não é um efeito.",
    messages: [...history, { role: "user", content: objective }],
    tools: (options.tools ?? app.tools).filter(t => !options.plan || t.effect === "read"),
  };
  domain.save("current", { sessionId, key, goalId: goal.id, spec, handoff: options.handoff });
  return reopen(client, domain);
}

// Replay admission only with the original immutable request. Poll errors never create new intentions.
export async function reopen(client, domain, id) {
  const saved = domain.load(id ? "run:" + id : "current");
  if (!saved) throw Error("Abra uma conversa primeiro.");
  let run;
  if (saved.runId) {
    run = await client.call("runs.get", { id: saved.runId });
  } else {
    const known = await client.call("runs.find", { sessionId: saved.sessionId, key: saved.key });
    run = known ?? await client.startRun(saved.sessionId, saved.key, saved.spec);
  }
  // Once admitted, the SDK snapshot owns history. Retain only the tool policy and identifiers.
  const policy = { ...saved, spec: { tools: saved.spec.tools }, runId: run.id };
  domain.save("current", policy);
  domain.save("run:" + run.id, policy);
  return { ...saved, run };
}

export async function recover(client, domain, run, confirm) {
  const snapshot = await client.snapshotSession(run.sessionId);
  const unknown = snapshot.reconciliation.filter(item => item.runId === run.id);
  for (const item of unknown) {
    const receipt = domain.receipt(item.operationId);
    if (!receipt || !await confirm({ receipt, current: domain.get(), operationId: item.operationId }))
      throw Error("Efeito incerto. Inspecione os itens antes de continuar.");
    await client.call("tools.reconcile", { runId: run.id, callId: item.callId, result: receipt });
  }
  if (run.state === "awaiting_reconciliation" && !unknown.length)
    throw Error("Confira a operação pendente no aplicativo.");
  return client.call("runs.resume", { id: run.id });
}

export async function follow(client, domain, current, ui) {
  const { run, sessionId, goalId, handoff } = current;
  const position = "cursor:" + run.id;
  const events = event => {
    ui.event(event);
    domain.save(position, event.sequence);
  };
  const grants = new Set();
  const result = await client.waitForRun(run.id, sessionId, events, async ({ kind, payload }) => {
    const { tool, input, callId } = payload;
    const definition = current.spec.tools.find(item => item.name === tool);
    if (!definition || !callId || definition.host === "service-input")
      throw Error("Operação fora do catálogo do host.");
    const operation = run.id + ":" + callId;
    const binding = JSON.stringify([operation, tool, input]);
    if (kind === "approval") {
      if (definition.effect === "read") return false;
      if (!await ui.approve({ tool, input, current: domain.get() })) return false;
      grants.add(binding);
      return true;
    }
    if (kind !== "tool") throw Error("Pedido desconhecido");
    if (definition.effect !== "read" && !grants.delete(binding) &&
        !await ui.approve({ tool, input, current: domain.get() })) throw Error("Confirmação pendente.");
    const request = handoff && definition.effect !== "read" ? await client.readHandoff(handoff) : undefined;
    if (handoff && request?.result) return request.result;
    return domain.perform(tool, input, operation, request);
  }, ui.signal, { cursor: domain.load(position) ?? 0,
    returnOnReconciliation: true, returnOnCredentials: true, humanInput: ui.humanInput });
  if (handoff && result.state === "completed") {
    const saved = domain.receipt("handoff:" + handoff);
    if (saved) await client.finishHandoff(handoff, saved);
  }
  const goal = await client.call("goals.get", { id: goalId });
  return { run: result, goal, pending: goal.criteria.filter(item => item.status !== "verified"),
    next: goal.nextAction ?? goal.history.at(-1)?.detail };
}

export async function offerReview(client, editor, id, targetClientId, approve) {
  const document = editor.get();
  if (document.drafts.length !== 2) throw Error("Prepare os dois rascunhos.");
  const earlier = editor.load("offer:" + id);
  if (earlier && earlier.sourceRevision !== document.revision) {
    const differences = document.drafts.map((row, i) => ({ before: earlier.excerpts[i], after: row.text }));
    throw Error("Compare revisions before a new authorization. " + JSON.stringify(differences));
  }
  const request = { id, targetClientId, sourceId: "manual", sourceRevision: document.revision,
    excerpts: document.drafts.map(row => row.text), expected: "Duas tarefas com prazo. Deixar responsáveis em aberto." };
  if (!await approve(request)) throw Error("Envio recusado.");
  if (editor.get().revision !== document.revision) throw Error("Documento alterado. Compare as diferenças.");
  editor.save("offer:" + id, request);
  return client.offerHandoff({ ...request, approved: true });
}

export async function acceptReview(client, tasks, id, trustedSource, approve) {
  const envelope = await client.readHandoff(id);
  if (envelope.sourceClientId !== trustedSource) throw Error("Origem não vinculada.");
  if (envelope.result) return envelope.result;
  const receipt = tasks.receipt("handoff:" + id);
  if (receipt) return (await client.finishHandoff(id, receipt)).result;
  if (!await approve(envelope)) throw Error("Pedido pendente.");
  return envelope;
}
