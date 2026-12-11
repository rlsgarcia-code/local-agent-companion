import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { FakeToolCallingModel } from "langchain";
import { createDesktopBrowserTools } from "../packages/agent-core/src/desktop-runtime";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import { AgentService } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { desktopBrowserAction, desktopRunSpec, type ApprovalRequest, type DesktopBrowserAction, type DesktopBrowserClickIntent, type DesktopBrowserSnapshot } from "../packages/contracts/src/desktop";
import type { Registration, Run } from "../packages/contracts/src/index";

const snapshot = (overrides: Partial<DesktopBrowserSnapshot> = {}): DesktopBrowserSnapshot => ({
  url: "http://127.0.0.1:3000/form",
  title: "Formulário",
  visibleText: "Nome Categoria Enviar",
  elements: [
    { ref: "e1", tag: "input", name: "Nome", type: "text", disabled: false, hasValue: false, valueLength: 0 },
    { ref: "e2", tag: "button", name: "Enviar", type: "submit", disabled: false, hasValue: false, valueLength: 0 },
  ],
  ...overrides,
});

function fixture(mode: "plan" | "review" | "execute" = "execute") {
  const actions: DesktopBrowserAction[] = [];
  const approvals: Array<Omit<ApprovalRequest, "id">> = [];
  const activities: string[] = [];
  let intent: DesktopBrowserClickIntent["kind"] = "submit";
  let approve = true;
  const tools = createDesktopBrowserTools({
    configuration: { enabled: true, externalAccess: false },
    mode,
    signal: new AbortController().signal,
    host: { invoke: async (action) => {
      actions.push(action);
      if (action.action === "describe_click") return {
        token: "8dc8c4c1-c76e-4f13-b693-d67400703030",
        kind: intent,
        label: intent === "submit" ? "Enviar" : "Continuar",
        pageUrl: "http://127.0.0.1:3000/form",
      } satisfies DesktopBrowserClickIntent;
      return snapshot(action.action === "fill" ? {
        elements: [{ ref: "e1", tag: "input", name: "Nome", type: "text", disabled: false, hasValue: true, valueLength: action.text.length, value: action.text }],
      } : {});
    } },
    approve: async (request) => { approvals.push(request); return approve; },
    onActivity: (title) => activities.push(title),
  });
  const invoke = async (name: string, input: unknown = {}) => {
    const selected = tools.find((tool) => tool.name === name) as StructuredToolInterface | undefined;
    assert.ok(selected, `missing tool ${name}`);
    return String(await selected.invoke(input));
  };
  return {
    actions, approvals, activities, tools, invoke,
    set intent(value: DesktopBrowserClickIntent["kind"]) { intent = value; },
    set approve(value: boolean) { approve = value; },
  };
}

test("desktop browser contracts accept only bounded typed host actions", () => {
  assert.deepEqual(desktopBrowserAction.parse({ action: "fill", ref: "e12", text: "Robinson" }), { action: "fill", ref: "e12", text: "Robinson" });
  assert.throws(() => desktopBrowserAction.parse({ action: "fill", ref: "#password", text: "secret" }));
  assert.throws(() => desktopBrowserAction.parse({ action: "click", token: "not-a-token" }));
  assert.throws(() => desktopBrowserAction.parse({ action: "inspect", extra: true }));
  const parsed = desktopRunSpec.parse({
    thread: { id: "thread", title: "Formulário", messages: [], createdAt: 1, updatedAt: 1 },
    request: "Preencha o formulário", workspacePath: "/tmp/workspace", modelRoles: { executor: "fixture" },
    dockerSandboxEnabled: false, mode: "review", agentRuntime: "standard", assistantMessageId: "answer", contextPages: [],
    browser: { enabled: true, externalAccess: false },
  });
  assert.deepEqual(parsed.browser, { enabled: true, externalAccess: false });
});

test("browser tools expose read-only actions in plan mode and the complete form loop in executable modes", () => {
  assert.deepEqual(fixture("plan").tools.map((tool) => tool.name), ["browser_open", "browser_inspect"]);
  assert.deepEqual(fixture("review").tools.map((tool) => tool.name), [
    "browser_open", "browser_inspect", "browser_fill", "browser_select", "browser_click", "browser_reload", "browser_go_back",
  ]);
  assert.deepEqual(createDesktopBrowserTools({
    configuration: { enabled: false, externalAccess: false }, mode: "execute", signal: new AbortController().signal,
    approve: async () => true, onActivity: () => {},
  }), []);
});

test("form filling returns a reviewed value without leaking it into activity metadata", async () => {
  const f = fixture();
  const result = JSON.parse(await f.invoke("browser_fill", { ref: "e1", text: "Robinson Garcia" })) as DesktopBrowserSnapshot;
  assert.equal(result.elements[0]?.value, "Robinson Garcia");
  assert.deepEqual(f.actions, [{ action: "fill", ref: "e1", text: "Robinson Garcia" }]);
  assert.deepEqual(f.activities, ["Campo preenchido"]);
});

test("submit requires a separate sensitive approval and never clicks after denial", async () => {
  const f = fixture();
  f.approve = false;
  assert.equal(await f.invoke("browser_click", { ref: "e2" }), "Envio do formulário recusado.");
  assert.deepEqual(f.actions.map((action) => action.action), ["describe_click"]);
  assert.equal(f.approvals.length, 1);
  assert.equal(f.approvals[0]?.scope, "browser-submit");
  assert.equal(f.approvals[0]?.risk, "sensitive");
  f.approve = true;
  await f.invoke("browser_click", { ref: "e2" });
  assert.deepEqual(f.actions.slice(1).map((action) => action.action), ["describe_click", "click"]);
});

test("navigation is covered by session consent while ordinary buttons remain approval-gated", async () => {
  const f = fixture();
  f.intent = "navigation";
  await f.invoke("browser_click", { ref: "e3" });
  assert.equal(f.approvals.length, 0);
  f.intent = "button";
  await f.invoke("browser_click", { ref: "e4" });
  assert.equal(f.approvals[0]?.scope, "browser-interaction");
  assert.equal(f.approvals[0]?.risk, "standard");
});

test("the shared service suspends for a typed Mac browser host action and resumes with its inspected page", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "desktop-browser-service-"));
  const registration: Registration = {
    id: "desktop-browser", product: "companion-mac", profile: "fixture", workspace: directory, providers: ["ollama"], hostTools: [],
  };
  const store = new Store(path.join(directory, "state.sqlite"));
  const service = new AgentService(store, directory);
  const executor = new FakeToolCallingModel({ toolCalls: [[{ name: "browser_inspect", args: {}, id: "inspect-page" }], []] });
  const evaluator = new FakeToolCallingModel();
  evaluator.withStructuredOutput = () => ({ invoke: async () => ({
    outcome: "answer", objective: "Inspect the visible form", reason: "Fixture", requiredEvidence: "none", acceptanceCriteria: [],
    verdict: "satisfied",
  }) }) as never;
  t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
  try {
    const session = store.createSession(registration, "Browser host loop");
    const spec = desktopRunSpec.parse({
      thread: { id: "thread", title: "Browser host loop", messages: [], createdAt: 1, updatedAt: 1 },
      request: "Inspecione o formulário aberto", workspacePath: directory, modelRoles: { executor: "fixture", evaluator: "fixture" },
      dockerSandboxEnabled: false, mode: "plan", agentRuntime: "standard", assistantMessageId: "answer", contextPages: [],
      browser: { enabled: true, externalAccess: false },
    });
    const run = await service.dispatch(registration, "desktop.start", { sessionId: session.id, key: "inspect", spec }, "mac") as Run;
    let browserWaits = 0;
    for (let index = 0; index < 400; index++) {
      const waits = await service.dispatch(registration, "host.poll", {}, "mac") as Array<{ id: string; kind: string; payload: unknown }>;
      for (const wait of waits) {
        if (wait.kind === "approval") {
          await service.dispatch(registration, "approvals.respond", { id: wait.id, value: true }, "mac");
          continue;
        }
        const payload = wait.payload as { operation?: string; action?: DesktopBrowserAction };
        assert.equal(payload.operation, "browser");
        assert.deepEqual(payload.action, { action: "inspect" });
        browserWaits += 1;
        await service.dispatch(registration, "host.respond", { id: wait.id, value: snapshot() }, "mac");
      }
      const state = store.run(registration, run.id).state;
      if (["completed", "failed", "awaiting_reconciliation"].includes(state)) break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    const completed = store.run(registration, run.id);
    assert.equal(completed.state, "completed", completed.error);
    assert.equal(browserWaits, 1);
  } finally {
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
});

for (const agentRuntime of ["standard", "deep"] as const) {
  test(`${agentRuntime} continues the pending browser task after control is enabled and verifies the change`, async (t) => {
    const directory = await mkdtemp(path.join(tmpdir(), "desktop-browser-continuation-"));
    const registration: Registration = {
      id: "browser-continuation", product: "companion-mac", profile: "fixture", workspace: directory, providers: ["ollama"], hostTools: [],
    };
    const store = new Store(path.join(directory, "state.sqlite"));
    const service = new AgentService(store, directory);
    const url = "https://example.org/repositories/demo/settings";
    const executor = new FakeToolCallingModel({ toolCalls: [
      [{ name: "browser_open", args: { url }, id: "open-repository" }],
      [{ name: "browser_click", args: { ref: "e2" }, id: "change-visibility" }],
      [{ name: "browser_inspect", args: {}, id: "verify-visibility" }],
      [],
    ] });
    const evaluator = new FakeToolCallingModel();
    const contract = {
      outcome: "execution", objective: "Tornar o repositório demo privado", reason: "Objetivo identificado",
      requiredEvidence: "browser_verified", acceptanceCriteria: ["A página indica visibilidade privada"],
    };
    let sawPendingTask = false;
    let sawVerified = false;
    evaluator.withStructuredOutput = (_schema: unknown, config?: { name?: string }) => ({ invoke: async (messages: Array<{ content: unknown }>) => {
      const input = JSON.stringify(messages.map(message => message.content));
      if (config?.name === "workspace_work_synthesis") return {
        frontId: null, frontTitle: "Navegação de teste", title: "Fluxo no navegador", summary: "Rodada de teste.", records: [],
      };
      if (config?.name === "completion_verdict") {
        sawVerified = input.includes("browser_verified") && input.includes("Visibilidade privada");
        return { verdict: sawVerified ? "satisfied" : "blocked", reason: "Resultado observado" };
      }
      if (config?.name === "uncertainty_review") return { ...contract, decision: "reclassify", missingContext: "" };
      if (input.includes("já permiti")) {
        sawPendingTask = input.includes("pendingTask") && input.includes("browser_control");
        return { ...contract, outcome: "uncertain" };
      }
      return contract;
    } }) as never;
    t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
    const session = store.createSession(registration, "Browser continuation");
    const start = (key: string, request: string, enabled: boolean, messages: unknown[]) =>
      service.dispatch(registration, "desktop.start", { sessionId: session.id, key, spec: {
        thread: { id: "thread", title: "Browser continuation", messages, createdAt: 1, updatedAt: 1 },
        request, workspacePath: directory, modelRoles: { executor: "fixture" }, dockerSandboxEnabled: false,
        mode: "review", agentRuntime, assistantMessageId: key, contextPages: [],
        browser: { enabled, externalAccess: enabled },
      } }, "mac") as Promise<Run>;
    const waitUntilTerminal = async (run: Run, poll = async () => {}) => {
      for (let i = 0; i < 500; i++) {
        await poll();
        const current = store.run(registration, run.id);
        if (["completed", "failed", "awaiting_reconciliation"].includes(current.state)) return current;
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      assert.fail("Browser task did not settle");
    };
    try {
      const request = "Torne o repositório demo privado.";
      const blocked = await waitUntilTerminal(await start("blocked", request, false, []));
      const { message } = blocked.result as { message: { outcome: string; browserBlocker: { capability: string } } };
      assert.equal(message.outcome, "blocked");
      assert.equal(message.browserBlocker.capability, "browser_control");
      const actions: string[] = [];
      let privacy = "Visibilidade pública";
      let approved = false;
      const result = await waitUntilTerminal(await start("resumed", "já permiti o controle do agente", true, [
        { id: "request", role: "user", text: request, createdAt: 1 }, message,
      ]), async () => {
        const waits = await service.dispatch(registration, "host.poll", {}, "mac") as Array<{ id: string; kind: string; payload: { action?: DesktopBrowserAction } }>;
        for (const wait of waits) {
          if (wait.kind === "approval") {
            assert.equal((wait.payload as { scope?: string }).scope, "browser-submit");
            approved = true;
            await service.dispatch(registration, "approvals.respond", { id: wait.id, value: true }, "mac");
            continue;
          }
          const action = wait.payload.action!;
          actions.push(action.action);
          if (action.action === "click") {
            assert.ok(approved);
            privacy = "Visibilidade privada";
          }
          const value = action.action === "describe_click"
            ? { token: "8dc8c4c1-c76e-4f13-b693-d67400703030", kind: "submit", label: "Alterar visibilidade", pageUrl: url }
            : snapshot({ url, visibleText: privacy });
          await service.dispatch(registration, "host.respond", { id: wait.id, value }, "mac");
        }
      });
      assert.equal(result.state, "completed", JSON.stringify(result.result));
      assert.equal((result.result as { message: { outcome: string } }).message.outcome, "verified");
      assert.ok(sawPendingTask);
      assert.ok(sawVerified);
      assert.deepEqual(actions, ["open", "describe_click", "click", "inspect"]);
    } finally {
      await service.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}
