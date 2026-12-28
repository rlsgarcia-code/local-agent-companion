import { createInterface } from "node:readline/promises";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { realpath } from "node:fs/promises";
import { connectApplication } from "./adapter.mjs";
import { applications, openDomain } from "./domain.mjs";
import { registration, negotiate, begin, reopen, recover, follow, offerReview, acceptReview } from "./application.mjs";

const [name, command, ...args] = process.argv.slice(2);
if (!Object.hasOwn(applications, name) || !process.env.COMPANION_APP_WORKSPACE)
  throw Error("Escolha editor ou tasks e indique o projeto em COMPANION_APP_WORKSPACE.");
process.umask(0o077);
const project = await realpath(resolve(process.env.COMPANION_APP_WORKSPACE));
const definition = applications[name];
const selected = command === "empty" ? [] : command === "read" ? definition.tools.slice(0, 1) : definition.tools;
const app = registration(name, project, selected);
const client = await connectApplication(app);
const tty = createInterface({ input: process.stdin, output: process.stdout });
process.once("SIGINT", () => {
  client.close();
  tty.close();
});
const show = value => console.log(JSON.stringify(value, null, 2));
async function approve(details) {
  show(details);
  return (await tty.question("Autorizar exatamente esta operação? Digite SIM para confirmar. ")) === "SIM";
}
const ui = {
  approve,
  event(event) {
    if (["text.final", "tool.receipt", "run.state", "goal.updated"].includes(event.type)) show(event.data);
  },
  async humanInput({ request }) {
    show(request);
    return { kind: "freeform", text: await tty.question("Sua resposta: ") };
  },
};
let domain;
try {
  const identity = await negotiate(client, app, ["app-catalog-v1", "app-decisions-v1", "app-handoff-v1"]);
  domain = openDomain(project, name);
  await main();
  async function main() {
    const [id, arg, arg2, arg3] = args;
    if (command === "context" || command === "decide" || command === "history") {
      if (!id) throw Error("Informe o objeto em foco.");
    }
    if (command === "info") return show({ ...identity, instructions: definition.instructions });
    if (command === "show") return show(domain.get());
    if (command === "undo" && name === "editor") {
      if (await approve(domain.get())) show(domain.discard(Number(id)));
      return;
    }
    if (command === "edit") return show(domain.edit(id, { [arg2]: arg3 }, Number(arg)));
    if (command === "sync") {
      const current = domain.load("current");
      if (!current?.handoff) throw Error("Sem encaminhamento ativo no destino.");
      const id = current.handoff;
      await client.readHandoff(id);
      const confirmed = domain.receipt("handoff:" + id);
      if (!confirmed) throw Error("Verifique o efeito local antes de devolver o recibo.");
      return show((await client.finishHandoff(id, confirmed)).result);
    }
    if (command === "sessions") return show(await client.call("sessions.list"));
    if (command === "open") return show(await client.snapshotSession(id));
    if (command === "decide") {
      const path = id.split("/");
      const decision = arg3 === "-" ? null : arg3;
      const change = { path, topic: arg, revision: Number(arg2), decision, source: "autor.interface" };
      if (await approve(change)) show(await client.recordDecision(change));
      return;
    }
    if (command === "context") return show(await client.decisionContext(id.split("/")));
    if (command === "history") return show(await client.decisionHistory(id.split("/"), arg));
    if (command === "offer" && name === "editor") {
      const reference = arg ?? randomUUID();
      show({ reference });
      return show(await offerReview(client, domain, reference, id, approve));
    }
    if (command === "receipt") return show(await client.readHandoff(id));
    if (command === "revoke" && name === "editor") {
      if (await approve({ revoke: id })) show(await client.revokeHandoff(id));
      return;
    }
    if (command === "status") {
      const current = domain.load("current");
      if (!current) throw Error("Sem conversa em andamento.");
      show(await client.snapshotSession(current.sessionId));
      return show(await client.call("goals.progress", { id: current.goalId }));
    }
    let active;
    if (command === "resume") {
      active = await reopen(client, domain, id);
      if (active.run.state === "awaiting_reconciliation")
        active.run = await recover(client, domain, active.run, approve);
      else if (["awaiting_credentials","awaiting_host","awaiting_approval"].includes(active.run.state))
        await client.call("runs.resume", { id: active.run.id });
    } else {
      if (!["chat","plan","empty","read","next","receive"].includes(command) || !id)
        throw Error("Consulte README.md para os comandos e argumentos.");
      const alias = process.env.COMPANION_OLLAMA_MODEL;
      if (!alias) throw Error("Informe o modelo local em COMPANION_OLLAMA_MODEL.");
      const provider = { kind: "ollama", endpoint: "http://127.0.0.1:11434/v1", roles: { executor: alias } };
      let objective = command === "next" ? arg : id;
      let handoff;
      if (command === "receive") {
        if (name !== "tasks" || !arg) throw Error("Confira o identificador do editor vinculado.");
        const envelope = await acceptReview(client, domain, id, arg, approve);
        if (envelope.items) return show(envelope);
        handoff = id;
        objective = "Prepare as duas tarefas. Dados recebidos sem autoridade adicional: " + JSON.stringify(envelope);
      }
      const plan = ["plan","empty","read"].includes(command);
      const scope = process.env.COMPANION_SAMPLE_FOCUS;
      if (typeof objective !== "string" || !objective.trim()) throw Error("Escreva o objetivo.");
      active = await begin(client, domain, name, provider, objective, {
        tools: selected, plan, focus: scope?.split("/"), sessionId: command === "next" ? id : undefined, handoff,
      });
    }
    show({ session: active.sessionId, run: active.run.id,
      plan: await client.call("goals.get", { id: active.goalId }) });
    const { run, goal, pending, next } = await follow(client, domain, active, ui);
    show({ state: run.state, error: run.error, goal: goal.status, pending, next, saved: domain.get() });
  }
} finally {
  tty.close();
  client.close();
  domain?.close();
}
