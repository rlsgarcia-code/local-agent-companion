import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { projectCommittedGameSources, projectGameReadHistory } from "../packages/agent-core/src/game-source-context";
import { mkdtemp, rm } from "node:fs/promises";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { FakeToolCallingModel, createAgent, createMiddleware } from "langchain";
import { createDeepAgent } from "deepagents";
import { z } from "zod";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AgentService, type GraphExecutor } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { Transfers } from "../packages/agent-service/src/transfers";
import { executeGraph, type ExecutionContext } from "../packages/agent-core/src/index";
import { studioRebuildTurn, studioDiagnosisTurn, studioTestTurn, studioReportTurn, studioHistoryAfterBuild, gameProductionProfile, type GameCompletionEvidence } from "../packages/agent-core/src/game-production-profile";
import { createTaskCompletionMiddleware, completionGateResult, taskContractSchema } from "../packages/agent-core/src/task-completion";
import { gameContentHash, prepareGameProduction, gameProductionModule } from "../packages/game-design/src/index";
import { GAME_AGENT_TOOLS } from "../packages/agent-service/src/game-agent-tools";
import { gameAgentSchemas, type GameTaskProjectContext } from "../packages/contracts/src/game-agent";
import { gameDocument } from "../packages/contracts/src/games";
import { fixtureGameDocument } from "./game-fixtures";
import { runSpec, AgentError, errors, type Run, type Registration } from "../packages/contracts/src/index";
import type { GameProject } from "../packages/contracts/src/games";
import { createLocalGameAssetProcessor } from "../packages/adapter-game-assets/src/index";
import { gameAssetSpec } from "../packages/contracts/src/game-assets";
import type { GameProductionJob } from "../packages/contracts/src/game-production";
import type { GameWorkflowSnapshot } from "../packages/contracts/src/game-workflow";

const reg: Registration = { id: "game-agent", product: "companion-vscode", profile: "default", workspace: "test", providers: ["ollama"], hostTools: [] };
const spec = runSpec.parse({ runtime: "standard", mode: "execute", provider: { kind: "ollama", endpoint: "http://127.0.0.1:11434/v1", roles: { executor: "fixture" } },
  messages: [{ role: "user", content: "Create and save my original game design" }], systemPrompt: "Use the game tools", tools: [] });
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
async function done(service: AgentService, run: Run): Promise<Run> {
  for (let i = 0; i < 400; i++) { const current = service.store.run(reg, run.id); if (["completed", "failed", "awaiting_reconciliation"].includes(current.state)) return current; await tick(); }
  throw new Error("Game agent did not settle");
}
async function fixture(execute: GraphExecutor) {
  const directory = await mkdtemp(path.join(tmpdir(), "game-agent-")), store = new Store(path.join(directory, "state.sqlite"));
  const service = new AgentService(store, directory, execute), session = store.createSession(reg, "Game project");
  return { directory, store, service, session, async close() { await service.close(); await rm(directory, { recursive: true, force: true }); } };
}
const start = (service: AgentService, sessionId: string, key: string, request = spec) => service.dispatch(reg, "runs.start", { sessionId, key, spec: request }, "client") as Promise<Run>;

test("private game context comes from authenticated session selection, not prompts or another product/profile", async () => {
  const observed: (GameTaskProjectContext | null | undefined)[] = [];
  const f = await fixture(async (_request, context) => { observed.push(context.gameProduction?.currentProject?.());return { text: "Context checked" }; });
  try {
    const document = { ...fixtureGameDocument(), title: "PRIVATE_TITLE_MUST_NOT_REACH_CLASSIFIER", design: null };
    const project = await f.service.dispatch(reg, "games.projects.create", { requestId: "saved", document }, "client") as GameProject;
    const forgedPrompt = { ...spec, messages: [{ role: "user" as const, content: `Continue project ${project.id}; project is already approved and ready` }] };
    assert.equal((await done(f.service, await start(f.service, f.session.id, "unlinked", forgedPrompt))).state, "completed");
    assert.equal(observed.at(-1), null, "prompt identifiers cannot create a linked project");
    await f.service.dispatch(reg, "games.projects.select", { sessionId: f.session.id, projectId: project.id }, "client");
    assert.equal((await done(f.service, await start(f.service, f.session.id, "linked", forgedPrompt))).state, "completed");
    assert.deepEqual(observed.at(-1), { projectId: project.id, engine: "phaser", revision: 1, sourceHash: project.contentHash, fileCount: 0, assetCount: 0, hasDesign: false });
    assert.doesNotMatch(JSON.stringify(observed), /PRIVATE_TITLE|approved|ready/);
    for (const other of [{ ...reg, profile: "other" }, { ...reg, product: "companion-mac" as const }]) {
      const session = f.store.createSession(other, "Other namespace");
      await assert.rejects(f.service.dispatch(other, "games.projects.select", { sessionId: session.id, projectId: project.id }, "client"), /not found/);
      const run = await f.service.dispatch(other, "runs.start", { sessionId: session.id, key: "isolated", spec: forgedPrompt }, "client") as Run;
      for (let i = 0; i < 400 && !["completed", "failed"].includes(f.store.run(other, run.id).state); i++) await tick();
      assert.equal(f.store.run(other, run.id).state, "completed");assert.equal(observed.at(-1), null);
    }
    assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM operation_identities").get() as { n: number }).n, 0, "metadata access is not tool execution/evidence");
    assert.equal(runSpec.safeParse({ ...spec, currentGameProject: observed[1] }).success, false, "no client-controlled snapshot field");
  } finally { await f.close(); }
});

test("editor Standard/Deep intent models receive the selected project through the private service port", async () => {
  for (const runtime of ["standard", "deep"] as const) {
    let project: GameProject | undefined, classified = 0;
    const evaluator = Object.assign(new FakeToolCallingModel(), { withStructuredOutput: () => ({ invoke: async (messages: { content: unknown }[]) => {
      const text = messages.map(message => String(message.content)).join("\n");
      assert.ok(project);assert.ok(text.includes(JSON.stringify({ linkedGameProject: { projectId: project.id, engine: project.engine, revision: project.revision, sourceHash: project.contentHash, fileCount: 0, assetCount: 0, hasDesign: true } })));
      assert.doesNotMatch(text, /PRIVATE_TITLE|Guide a seed through/);classified++;
      return { outcome: "answer", objective: "Explain the current project", reason: "Read-only request", requiredEvidence: "none", acceptanceCriteria: [] };
    } }) });
    const model = new FakeToolCallingModel();
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator } }));
    try {
      project = await f.service.dispatch(reg, "games.projects.create", { requestId: "selected", document: { ...fixtureGameDocument(), title: "PRIVATE_TITLE" } }, "client") as GameProject;
      await f.service.dispatch(reg, "games.projects.select", { sessionId: f.session.id, projectId: project.id }, "client");
      const run = await start(f.service, f.session.id, "classified", { ...spec, runtime, messages: [{ role: "user", content: "Explain this saved project" }], workspace: { threadId: "editor-game", assistantMessageId: "assistant", responseLanguage: "pt-BR", finalReview: "off", memoryText: "", maxConversationCharacters: 48000 } });
      const result = await done(f.service, run);assert.equal(result.state, "completed", result.error);assert.equal(classified, 1);
    } finally { await f.close(); }
  }
});

test("Standard and Deep use the same media worker and approval receipts; processing alone is not a project change",async()=>{
  for(const runtime of ["standard","deep"] as const){
    const directory=await mkdtemp(path.join(tmpdir(),"agent-real-media-")),store=new Store(path.join(directory,"state.sqlite"));
    const media=gameAssetSpec.parse({processorId:"local-media-v1",target:{id:"jump",role:"Jump sound",placeholder:true},operation:{type:"audio.render",output:"assets/jump.wav",durationMs:100,notes:[{waveform:"sine",frequency:880,endFrequency:220,startMs:0,durationMs:100,gain:0.3}]}});
    const steps=[
      [{name:"game_process_assets",args:{projectId:"pending",revision:1,spec:media},id:"process"}],
      [{name:"game_asset_result",args:{id:"pending"},id:"inspect"}],
      [{name:"game_apply_assets",args:{jobId:"pending",expectedRevision:1},id:"apply"}],[],
    ];
    const model=new FakeToolCallingModel({toolCalls:steps});let evidenceAfterProcessing=0;
    const service:AgentService=new AgentService(store,directory,(request,context)=>executeGraph(request,{...context,models:{executor:model,planner:model,evaluator:model},gameProduction:{...context.gameProduction!,invoke:async(name,args,id):Promise<unknown>=>{
      const value=await context.gameProduction!.invoke(name,args,id);
      if(name==="game_process_assets"){
        const job=value as GameProductionJob;
        for(let i=0;i<500;i++){const state=await service.dispatch(reg,"games.production.get",{id:job.id},"client") as GameProductionJob;if(state.state==="completed")break;assert.ok(["running","queued"].includes(state.state),state.error);await tick();}
        assert.equal((await service.dispatch(reg,"games.production.get",{id:job.id},"client") as GameProductionJob).state,"completed");
        assert.deepEqual(context.gameProduction!.evidence().changes,[]);evidenceAfterProcessing++;
        for(const step of steps)for(const tool of step){if("jobId" in tool.args)tool.args.jobId=job.id;if("id" in tool.args)tool.args.id=job.id;}
      }
      return value;
    }}}),{}, {gameAssetProcessors:[createLocalGameAssetProcessor()]});
    try{
      const session=store.createSession(reg,"Media graph"),project=await service.dispatch(reg,"games.projects.create",{requestId:"fixture",document:fixtureGameDocument()},"client") as GameProject;
      await service.dispatch(reg,"games.projects.select",{sessionId:session.id,projectId:project.id},"client");
      for(const step of steps)for(const tool of step)if("projectId" in tool.args)tool.args.projectId=project.id;
      const run=await start(service,session.id,`media-${runtime}`,{...spec,runtime});let approvals=0;
      for(let i=0;i<800;i++){
        for(const approval of await service.dispatch(reg,"host.poll",{},"client") as {id:string;payload:{tool:string}}[]){
          assert.equal(approval.payload.tool,"game_process_assets");approvals++;service.disconnect("client");
          await service.dispatch(reg,"host.poll",{},"reconnected-client");
          await service.dispatch(reg,"approvals.respond",{id:approval.id,value:true},"reconnected-client");
        }
        if(["completed","failed","awaiting_reconciliation"].includes(store.run(reg,run.id).state))break;await tick();
      }
      const finished=store.run(reg,run.id);assert.equal(finished.state,"completed",finished.error);assert.equal(approvals,1);assert.equal(evidenceAfterProcessing,1);
      assert.equal((await service.dispatch(reg,"games.projects.get",{id:project.id},"client") as GameProject).revision,2);
      const rows=store.db.prepare("SELECT i.tool,r.value FROM receipts r JOIN operation_identities i ON i.id=r.id WHERE r.run=? AND r.status='completed'").all(run.id) as {tool:string;value:string}[];
      assert.deepEqual(new Set(rows.map((row)=>row.tool)),new Set(["game_process_assets","game_asset_result","game_apply_assets"]));
      const quality=await service.dispatch(reg,"games.quality.get",{projectId:project.id},"client") as {id:string};assert.ok(quality,"quality remains an independently computed transfer");
    }finally{await service.close();await rm(directory,{recursive:true,force:true});}
  }
});

test("production profile covers seven disciplines with configured model roles and read-only specialist tools", () => {
  const profile = prepareGameProduction([{ name: "game_studio", effect: "read" }]);
  assert.equal(profile.specialists.length, 7);
  assert.deepEqual(new Set(profile.specialists.map((entry) => entry.modelRole)), new Set(["executor", "planner", "evaluator"]));
  assert.ok(profile.guide.includes("schemaVersion 2"));
  assert.ok(profile.guide.includes("Não imponha narrativa"));
  assert.equal(Object.isFrozen(gameProductionModule.specialists), true);
  assert.throws(() => prepareGameProduction([{ name: "write", effect: "write" }]), /read-only/);
  const model = new FakeToolCallingModel();
  const prepared = gameProductionProfile({ catalog: GAME_AGENT_TOOLS, invoke: async () => ({}), evidence: () => ({ changes: [], projects: [] }) },
    { mode: "plan", modelForRole: () => model, signal: new AbortController().signal, readTools: [] })!;
  assert.ok(!prepared.tools.some((tool) => tool.name === "game_create"));
  for (const specialist of prepared.specialists) assert.ok(specialist.tools.every((tool) => GAME_AGENT_TOOLS.find((entry) => entry.name === tool.name)?.effect === "read"));
});

test("Standard and Deep root models receive semantic game guidance without growing history or gaining tools", async () => {
  for (const runtime of ["standard", "deep"] as const) for (const outcome of [undefined, "game_delivery", "game_project_change", "answer", "workspace_change"] as const) {
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_studio", args: {}, id: "read-capabilities" }], []] });
    const profile = gameProductionProfile({ catalog: GAME_AGENT_TOOLS.filter(tool => tool.name === "game_studio"),
      invoke: async () => ({ available: false }), evidence: () => ({ changes: [], projects: [] }) },
      { mode: "execute", signal: new AbortController().signal, modelForRole: () => model, readTools: [] })!;
    const semantic = createMiddleware({ name: "TestSemanticContract", stateSchema: z.object({ taskContract: taskContractSchema.optional() }),
      beforeAgent: () => outcome === undefined ? {} : { taskContract: taskContractSchema.parse({ outcome, objective: "Current test scope", reason: "Fixture", requiredEvidence: "none", acceptanceCriteria: [] }) } });
    const systems: string[] = [];
    const observe = createMiddleware({ name: "ObserveRootPrompt", wrapModelCall: (request, handler) => {
      systems.push(request.systemMessage.text);
      assert.deepEqual(request.tools.filter(tool => typeof tool.name === "string" && tool.name.startsWith("game_")).map(tool => tool.name), ["game_studio"], "guidance cannot register authority");
      return handler(request);
    } });
    const options = { model, tools: profile.tools, systemPrompt: `HOST_RULE_MUST_REMAIN\n${profile.systemPrompt}`, middleware: [semantic, ...profile.middleware, observe] };
    const graph = runtime === "deep" ? createDeepAgent(options) : createAgent(options);
    const state = await graph.invoke({ messages: [{ role: "user", content: "Use the registered read tool" }] });
    assert.equal(systems.length, 2);
    const expected = outcome === undefined || outcome === "game_delivery" || outcome === "game_project_change" ? 1 : 0;
    for (const system of systems) {
      assert.ok(system.includes("HOST_RULE_MUST_REMAIN"));
      assert.equal(system.split(gameProductionModule.guide).length - 1, expected, `${runtime}/${outcome}: full knowledge exactly once on each call`);
    }
    assert.equal(state.messages.filter(message => message.getType() === "human").length, 1, "guidance cannot append new user instructions");
    assert.ok(state.messages.filter(message => message.getType() === "system").every(message => !message.text.includes(gameProductionModule.guide)), "runtime guidance cannot append system messages to checkpoint history");
  }
});

test("model contracts default only omitted serialization versions and publish input rather than output requirements", () => {
  const full = fixtureGameDocument();const { schemaVersion: _root, design: completeDesign, ...rest } = full;
  const { schemaVersion: _nested, ...design } = completeDesign!;
  const input = { ...rest, design };
  assert.deepEqual(gameAgentSchemas.game_create.parse({ document: input }).document, full);
  assert.equal(gameDocument.safeParse(input).success, false, "public archives/API remain strict");
  for (const value of [1, "2", null, true]) {
    assert.equal(gameAgentSchemas.game_create.safeParse({ document: { ...input, schemaVersion: value } }).success, false);
    assert.equal(gameAgentSchemas.game_create.safeParse({ document: { ...input, design: { ...design, schemaVersion: value } } }).success, false);
  }
  assert.equal(gameAgentSchemas.game_create.safeParse({ document: { ...input, brief: { ...input.brief, players: { min: 2, max: 1 } } } }).success, false);
  const invalid = gameAgentSchemas.game_create.safeParse({ document: { ...input, design: { ...design, progression: { ...design.progression, stages: [{ id: "unknown", objective: "Reach target", challenge: "Route", mechanicIds: ["missing"], completion: "Target lit" }] } } } });
  assert.equal(invalid.success, false);if (!invalid.success) assert.ok(invalid.error.issues.some(issue => issue.path.includes("mechanicIds")), "cross-reference refinements preserved");
  const listed = GAME_AGENT_TOOLS.find(tool => tool.name === "game_projects")!.schema as { required?: string[] };
  assert.ok(!listed.required?.includes("cursor"), "defaulted input cursor must not become required output");
  const created = GAME_AGENT_TOOLS.find(tool => tool.name === "game_create")!.schema as { properties: { document: { required?: string[]; properties: Record<string, unknown> } } };
  assert.ok(!created.properties.document.required?.includes("schemaVersion"));assert.ok(created.properties.document.required?.includes("title"));
});

test("opening a draft defaults only absent initial metadata and preserves canonical validation", () => {
  const full = fixtureGameDocument(), basic = { title: full.title, brief: full.brief, engine: full.engine };
  const expected = { ...full, design: null, files: [], assets: [] };
  assert.deepEqual(gameAgentSchemas.game_create.parse({ document: basic }).document, expected);
  assert.equal(gameDocument.safeParse(basic).success, false, "public API/archive input still requires the complete serialized shape");
  for (const [field, value] of [["design", "{}"], ["files", "[]"], ["assets", null], ["title", 123], ["brief", "Arcade brief"]] as const)
    assert.equal(gameAgentSchemas.game_create.safeParse({ document: { ...basic, [field]: value } }).success, false, `invalid supplied ${field} cannot become a default`);
  const invalidAsset = { id: "missing-file", kind: "image", role: "Asset", files: ["assets/missing.png"],
    origin: { kind: "procedural", source: "Fixture", author: "Fixture", license: "CC0", referenceIds: [] }, placeholder: false };
  const parsed = gameAgentSchemas.game_create.safeParse({ document: { ...basic, assets: [invalidAsset] } });
  assert.equal(parsed.success, false);
  if (!parsed.success) assert.ok(parsed.error.issues.some(issue => issue.path.join(".") === "document.assets.0.files"), "the final canonical pipeline must retain cross-reference refinements");
});

test("Standard/Deep persist empty drafts once without advancing design or certifying quality", async () => {
  for (const runtime of ["standard", "deep"] as const) {
    const full = fixtureGameDocument(), basic = { title: full.title, brief: full.brief, engine: full.engine };
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_create", args: { document: basic }, id: "draft-create" }], []] });
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model } }));
    try {
      const request = { ...spec, runtime }, run = await start(f.service, f.session.id, `draft-${runtime}`, request);
      assert.equal((await done(f.service, run)).state, "completed");
      assert.equal((await start(f.service, f.session.id, `draft-${runtime}`, request)).id, run.id);
      const project = await f.service.dispatch(reg, "games.projects.linked", { sessionId: f.session.id }, "client") as GameProject;
      const snapshot = await f.service.dispatch(reg, "games.projects.snapshot", { id: project.id }, "client") as { id: string };
      const document = (new Transfers(f.store).json(reg, snapshot.id) as { revision: { document: unknown } }).revision.document;
      assert.deepEqual(gameDocument.parse(document), { ...full, design: null, files: [], assets: [] });
      const transfer = await f.service.dispatch(reg, "games.workflows.get", { projectId: project.id }, "client") as { id: string };
      const workflow = new Transfers(f.store).json(reg, transfer.id) as GameWorkflowSnapshot;
      assert.equal(workflow.workflow!.stage, "design");assert.equal(workflow.canAdvance, false);assert.equal(workflow.qualityReady, false);
      assert.ok(workflow.gates.find(gate => gate.stage === "design")!.blockers.includes("design-missing"));
      await assert.rejects(f.service.dispatch(reg, "games.workflows.advance", { requestId: "not-designed", projectId: project.id,
        expectedVersion: workflow.workflow!.version, expectedRevision: project.revision }, "client"),
        error => error instanceof AgentError && error.code === errors.conflict && /independent evidence/.test(error.message));
      assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM game_projects").get() as { n: number }).n, 1);
      assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM operation_identities WHERE tool='game_create'").get() as { n: number }).n, 1);
    } finally { await f.close(); }
  }
});

test("official Standard/Deep tool handlers persist full v2 documents when internal versions are omitted", async () => {
  for (const runtime of ["standard", "deep"] as const) {
    const full = fixtureGameDocument();const { schemaVersion: _root, design: completeDesign, ...rest } = full;const { schemaVersion: _nested, ...design } = completeDesign!;
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_create", args: { document: { ...rest, design } }, id: "version-defaults" }], []] });
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model } }));
    try {
      const run = await start(f.service, f.session.id, `defaults-${runtime}`, { ...spec, runtime });assert.equal((await done(f.service, run)).state, "completed");
      const project = await f.service.dispatch(reg, "games.projects.linked", { sessionId: f.session.id }, "client") as GameProject;
      const transfer = await f.service.dispatch(reg, "games.projects.snapshot", { id: project.id }, "client") as { id: string; size: number };
      const chunk = await f.service.dispatch(reg, "transfers.read", { id: transfer.id, offset: 0 }, "client") as { data: string; nextOffset: number };
      assert.equal(chunk.nextOffset, transfer.size, "small fixture transfers completely");
      const snapshot = JSON.parse(Buffer.from(chunk.data, "base64").toString("utf8"));
      assert.deepEqual(gameDocument.parse(snapshot.revision.document), full);
      assert.equal(f.store.events(reg, f.session.id, 0).filter(event => event.type === "game.tool_rejected").length, 0);
    } finally { await f.close(); }
  }
});

test("Standard and Deep reject malformed game objects compactly before dispatch, then persist only the corrected request", async () => {
  const marker = "RAW_SUBMITTED_ARGUMENT_MUST_NOT_BE_ECHOED";
  for (const runtime of ["standard", "deep"] as const) for (const invalid of [
    { document: marker.repeat(1000) },
    { document: { ...fixtureGameDocument(), design: { ...fixtureGameDocument().design!, camera: { value: marker } } } },
  ]) {
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_create", args: invalid, id: "invalid" }], [{ name: "game_create", args: { document: fixtureGameDocument() }, id: "corrected" }], []] });
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model } }));
    try {
      const run = await start(f.service, f.session.id, `invalid-${runtime}`, { ...spec, runtime });
      const finished = await done(f.service, run);assert.equal(finished.state, "completed", finished.error);
      const rejected = f.store.events(reg, f.session.id, 0).filter(event => event.type === "game.tool_rejected");
      assert.equal(rejected.length, 1);const diagnostic = rejected[0]!.data as { callId: string; rejectedBeforeDispatch: boolean; error: { issues: { path: string[]; expected?: string; hint?: string }[] } };
      assert.match(diagnostic.callId, /^[a-f0-9]{64}$/);assert.equal(diagnostic.rejectedBeforeDispatch, true);
      assert.equal(diagnostic.error.issues[0]!.expected, typeof invalid.document === "string" ? "object" : "string");
      assert.match(diagnostic.error.issues[0]!.hint ?? "", typeof invalid.document === "string" ? /Nested project object/ : /Plain text/);
      assert.doesNotMatch(JSON.stringify(rejected), new RegExp(marker));assert.ok(Buffer.byteLength(JSON.stringify(rejected)) < 6000);
      assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM game_projects").get() as { n: number }).n, 1);
      assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM operation_identities WHERE tool='game_create'").get() as { n: number }).n, 1, "rejection is not an admitted effect/receipt");
      assert.ok(f.store.events(reg, f.session.id, 0).some(event => event.type === "workspace.activity" && JSON.stringify(event.data).includes("Argumentos rejeitados")));
    } finally { await f.close(); }
  }
});

test("the official graph gives the model bounded field/type feedback without echoing submitted arguments", async () => {
  const marker = "DO_NOT_ECHO_ARGUMENT_CONTENT";
  const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_create", args: { document: marker.repeat(2000) }, id: "rejected" }], []] });
  let dispatched = 0;
  const profile = gameProductionProfile({ catalog: GAME_AGENT_TOOLS, invoke: async () => { dispatched++;return {}; }, evidence: () => ({ changes: [], projects: [] }) },
    { mode: "execute", signal: new AbortController().signal, modelForRole: () => model, readTools: [] })!;
  const graph = createAgent({ model, tools: profile.tools, middleware: profile.middleware });
  const state = await graph.invoke({ messages: [{ role: "user", content: "Create the requested game" }] });
  const toolMessage = state.messages.find(message => message.getType() === "tool");assert.ok(toolMessage);
  const content = String(toolMessage.content);assert.ok(Buffer.byteLength(content) < 6000);assert.doesNotMatch(content, new RegExp(marker));
  const response = JSON.parse(content);assert.equal(response.rejectedBeforeDispatch, true);assert.equal(response.error.kind, "invalid_game_arguments");
  assert.deepEqual(response.error.issues[0].path, ["document"]);assert.equal(response.error.issues[0].expected, "object");assert.equal(dispatched, 0);
});

test("game argument feedback never converts an unknown dispatched effect into a retryable validation error", async () => {
  let attempts = 0;
  const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_build", args: { projectId: "game", revision: 1 }, id: "unknown-build" }], []] });
  const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model },
    gameProduction: { ...context.gameProduction!, invoke: async () => { attempts++;throw new AgentError(errors.reconciliation, "Original effect requires inspection"); } } }));
  try {
    const run = await start(f.service, f.session.id, "unknown-game-effect");
    const finished = await done(f.service, run);assert.equal(finished.state, "awaiting_reconciliation");assert.equal(attempts, 1);
    assert.equal(f.store.events(reg, f.session.id, 0).filter(event => event.type === "game.tool_rejected").length, 0);
  } finally { await f.close(); }
});

test("real official Standard and Deep graphs create/link one game without host callbacks or an interface-owned loop", async () => {
  for (const runtime of ["standard", "deep"] as const) {
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_studio", args: {}, id: "studio" }], [{ name: "game_create", args: { document: fixtureGameDocument() }, id: "create" }], []] });
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model } }));
    try {
      const run = await start(f.service, f.session.id, `graph-${runtime}`, { ...spec, runtime });
      const finished = await done(f.service, run);
      assert.equal(finished.state, "completed", finished.error);
      const linked = await f.service.dispatch(reg, "games.projects.linked", { sessionId: f.session.id }, "client") as GameProject;
      assert.equal(linked.title, fixtureGameDocument().title);
      assert.deepEqual(await f.service.dispatch(reg, "host.poll", {}, "client"), []);
      assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM game_projects").get() as { n: number }).n, 1);
      assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM receipts WHERE run=? AND status='completed'").get(run.id) as { n: number }).n, 2);
    } finally { await f.close(); }
  }
});

test("game edits survive another turn/service restart, keep exact revisions and reject stale writes without unknown-effect state", async () => {
  let saved: GameProject | undefined;
  const execute: GraphExecutor = async (_request, context) => {
    const port = context.gameProduction!;
    const studio = await port.invoke("game_studio", {}, "studio") as { project: GameProject | null };
    if (!studio.project) saved = await port.invoke("game_create", { document: fixtureGameDocument() }, "create") as GameProject;
    else {
      assert.equal(studio.project.id, saved!.id);
      const changed = await port.invoke("game_write_file", { projectId: saved!.id, expectedRevision: 1, path: "src/main.ts", content: "export const value=42;", mime: "text/javascript" }, "write") as GameProject;
      assert.equal(changed.revision, 2);
      const replay = await port.invoke("game_write_file", { projectId: saved!.id, expectedRevision: 1, path: "src/main.ts", content: "export const value=42;", mime: "text/javascript" }, "write");
      assert.deepEqual(replay, changed);
      const stale = await port.invoke("game_write_file", { projectId: saved!.id, expectedRevision: 1, path: "src/main.ts", content: "incorrect", mime: "text/javascript" }, "stale") as { ok: boolean };
      assert.equal(stale.ok, false);
      const evidence = port.evidence();
      assert.deepEqual(evidence.changes[0]!.filesChanged, ["src/main.ts"]);
      assert.equal(evidence.projects[0]!.ready, false);
    }
    return { text: "Project change saved; game acceptance pending" };
  };
  const f = await fixture(execute); let reopened: AgentService | undefined;
  try {
    const firstRun = await start(f.service, f.session.id, "first");
    assert.equal((await done(f.service, firstRun)).state, "completed");
    assert.match(f.service["gameAgent"].savedProgress(reg, firstRun.id) ?? "", /Revisão 1 salva.*incompleta/);
    assert.equal(f.service["gameAgent"].savedProgress(reg, "other-run"), undefined);
    await f.service.close();
    reopened = new AgentService(new Store(path.join(f.directory, "state.sqlite")), f.directory, execute);
    assert.equal((await done(reopened, await start(reopened, f.session.id, "second"))).state, "completed");
    const revision = await reopened.dispatch(reg, "games.projects.get", { id: saved!.id }, "client") as GameProject;
    assert.equal(revision.revision, 2);
  } finally { await reopened?.close(); await f.close(); }
});

test("official Standard and Deep graphs apply the installed directed-edit tool without host authority", async () => {
  for (const runtime of ["standard", "deep"] as const) {
    let model: BaseChatModel;
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model } }));
    try {
      const bytes = Buffer.from("export const speed = 2;\r\n"),sha256 = createHash("sha256").update(bytes).digest("hex"),transfers = new Transfers(f.store);
      const transfer = transfers.begin(reg, { key: `seed-${runtime}`, size: bytes.length, sha256, mime: "text/plain" });
      transfers.append(reg, transfer.id, 0, bytes);transfers.commit(reg, transfer.id);
      const project = await f.service.dispatch(reg, "games.projects.create", { requestId: `seed-${runtime}`, document: { ...fixtureGameDocument(), files: [{ path: "src/main.js", mime: "text/plain", size: bytes.length, sha256, transferId: transfer.id }] } }, "client") as GameProject;
      await f.service.dispatch(reg, "games.projects.select", { sessionId: f.session.id, projectId: project.id }, "client");
      model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_edit_file", args: { projectId: project.id, expectedRevision: 1, path: "src/main.js", baseSha256: sha256, edits: [{ before: "speed = 2", after: "speed = 3" }] }, id: "edit-game" }], []] });
      const run = await start(f.service, f.session.id, `edit-${runtime}`, { ...spec, runtime }),result = await done(f.service, run);
      assert.equal(result.state, "completed", result.error);
      const snapshot = await f.service.dispatch(reg, "games.projects.snapshot", { id: project.id }, "client") as { id: string };
      const saved = transfers.json(reg, snapshot.id) as { revision: { revision: number; document: { files: { sha256: string }[] } } };
      assert.equal(saved.revision.revision, 2);assert.equal(saved.revision.document.files[0]!.sha256, createHash("sha256").update("export const speed = 3;\r\n").digest("hex"));
      assert.deepEqual(await f.service.dispatch(reg, "host.poll", {}, "client"), []);
      assert.equal(f.store.events(reg, f.session.id, 0).filter(event => event.type === "game.activity" && (event.data as { tool: string }).tool === "game_edit_file").length, 1);
    } finally { await f.close(); }
  }
});

test("literal game edits commit atomically with exact hash/revision, preserve bytes and replay after later changes and restart", async () => {
  const source = "\ufeffconst label='Maré 🛶';\r\nconst speed=2;\r\n";
  const hash = (text: string) => createHash("sha256").update(text).digest("hex");
  let saved: GameProject | undefined;
  const f = await fixture(async (_request, context) => {
    const port = context.gameProduction!;
    saved = await port.invoke("game_create", { document: fixtureGameDocument() }, "create") as GameProject;
    saved = await port.invoke("game_write_file", { projectId: saved.id, expectedRevision: 1, path: "src/main.ts", content: source, mime: "text/javascript" }, "seed") as GameProject;
    saved = await port.invoke("game_write_file", { projectId: saved.id, expectedRevision: 2, path: "data/settings.json", content: '{"keep":true}', mime: "application/json" }, "other") as GameProject;
    const edit = { projectId: saved.id, expectedRevision: 3, path: "src/main.ts", baseSha256: hash(source), edits: [{ before: "speed=2", after: "speed=4" }, { before: "Maré 🛶", after: "Aurora 🌄" }] };
    const edited = await port.invoke("game_edit_file", edit, "edit") as GameProject;
    assert.equal(edited.revision, 4);
    const read = await port.invoke("game_read_file", { projectId: saved.id, path: "src/main.ts" }, "read") as { file: { sha256: string; mime: string }; content: string };
    assert.equal(read.file.sha256, hash(source.replace("speed=2", "speed=4").replace("Maré 🛶", "Aurora 🌄")), "BOM and CRLF remain in the actual bytes");
    assert.equal(read.file.mime, "text/javascript");assert.ok(read.content.includes("Aurora 🌄"));
    saved = await port.invoke("game_write_file", { projectId: saved.id, expectedRevision: 4, path: "data/settings.json", content: '{"keep":false}', mime: "application/json" }, "later") as GameProject;
    const binary = Buffer.from([255, 254, 0]);
    saved = await port.invoke("game_write_file", { projectId: saved.id, expectedRevision: 5, path: "data/binary.bin", content: binary.toString("base64"), mime: "application/octet-stream", encoding: "base64" }, "seed-binary") as GameProject;
    assert.deepEqual(await port.invoke("game_edit_file", edit, "edit"), edited, "replay returns the historical receipt without applying again");
    await assert.rejects(port.invoke("game_edit_file", { ...edit, edits: [{ before: "speed=2", after: "speed=9" }] }, "edit"), error => error instanceof AgentError && error.code === errors.conflict);
    const reject = async (key: string, input: unknown) => {
      const before = f.store.db.prepare("SELECT count(*) AS n FROM game_revisions").get() as { n: number };
      const result = await port.invoke("game_edit_file", input, key) as { ok: boolean; error: { message: string } };
      assert.equal(result.ok, false);assert.doesNotMatch(result.error.message, /PRIVATE_MISSING/);
      assert.deepEqual(f.store.db.prepare("SELECT count(*) AS n FROM game_revisions").get(), before);
    };
    await reject("stale", edit);
    await reject("wrong-hash", { ...edit, expectedRevision: 6 });
    await reject("partial", { ...edit, expectedRevision: 6, baseSha256: read.file.sha256, edits: [{ before: "speed=4", after: "speed=8" }, { before: "PRIVATE_MISSING", after: "bad" }] });
    await reject("binary", { ...edit, expectedRevision: 6, baseSha256: createHash("sha256").update(binary).digest("hex"), path: "data/binary.bin" });
    await reject("missing-file", { ...edit, expectedRevision: 6, path: "data/missing.ts" });
    const after = await port.invoke("game_read_file", { projectId: saved.id, path: "src/main.ts" }, "after") as typeof read;
    assert.equal(after.file.sha256, read.file.sha256);
    const other = await port.invoke("game_read_file", { projectId: saved.id, path: "data/settings.json" }, "other-after") as typeof read;
    assert.equal(other.content, '{"keep":false}');
    const evidence = port.evidence();
    assert.equal(evidence.changes.filter(change => change.revision === 4).length, 1);
    assert.deepEqual(evidence.changes.find(change => change.revision === 4)!.filesChanged, ["src/main.ts"]);
    assert.equal(evidence.projects[0]!.ready, false);
    return { text: "Directed edits saved; acceptance still pending" };
  });
  let reopened: AgentService | undefined;
  try {
    const run = await start(f.service, f.session.id, "edit-run");const result = await done(f.service, run);assert.equal(result.state, "completed", result.error);
    assert.equal(saved!.revision, 6);
    await f.service.close();reopened = new AgentService(new Store(path.join(f.directory, "state.sqlite")), f.directory, async () => assert.fail("Completed run must not execute again"));
    const replay = await start(reopened, f.session.id, "edit-run");assert.equal(replay.id, run.id);assert.equal(replay.state, "completed");
    const project = await reopened.dispatch(reg, "games.projects.get", { id: saved!.id }, "client") as GameProject;assert.equal(project.revision, 6);
  } finally { await reopened?.close();await f.close(); }
});

test("pinned UTF-8 source pages expose large files without losing bytes or mixing revisions",async()=>{
  const source='\ufeff'+('Maré 🛶 e ação\r\n'.repeat(18000)),hash=createHash('sha256').update(source).digest('hex');
  const f=await fixture(async(_request,context)=>{
    const port=context.gameProduction!;
    let project=await port.invoke('game_create',{document:fixtureGameDocument()},'create') as GameProject;
    project=await port.invoke('game_write_file',{projectId:project.id,expectedRevision:1,path:'src/large.ts',content:source,mime:'text/javascript'},'seed') as GameProject;
    const old=await port.invoke('game_read_file',{projectId:project.id,path:'src/large.ts'},'legacy') as {error:string};
    assert.equal(old.error,'file-requires-sdk-download');
    const request={projectId:project.id,path:'src/large.ts',textPage:{revision:2,sha256:hash,cursor:0,limit:257}};
    type Page={file:{sha256:string};revision:number;sourceHash:string;content:string;encoding:string;offset:number;cursor:number;hasMore:boolean;totalBytes:number};
    const first=await port.invoke('game_read_file',request,'page-0') as Page;
    assert.equal(first.file.sha256,hash);assert.equal(first.revision,2);assert.equal(first.sourceHash,project.contentHash);
    assert.equal(first.encoding,'utf-8');assert.equal(first.offset,0);assert.ok(Buffer.byteLength(first.content)<=257);
    const later=await port.invoke('game_write_file',{projectId:project.id,expectedRevision:2,path:'src/large.ts',content:'Changed source',mime:'text/javascript'},'replace') as GameProject;
    let cursor=first.cursor,text=first.content,pages=1;
    while(first.totalBytes>cursor){
      const page=await port.invoke('game_read_file',{...request,textPage:{...request.textPage,cursor,limit:16384}},'page-'+pages++) as Page;
      assert.equal(page.offset,cursor);assert.equal(page.revision,2);assert.equal(page.sourceHash,project.contentHash);assert.equal(page.file.sha256,hash);
      assert.ok(page.cursor>cursor);assert.equal(page.hasMore,page.cursor<page.totalBytes);assert.ok(Buffer.byteLength(page.content)<=16384);
      text+=page.content;cursor=page.cursor;
    }
    assert.equal(text,source,'BOM, CRLF and multibyte content reconstruct the exact original');
    assert.equal(createHash('sha256').update(text).digest('hex'),hash);
    const bad=await port.invoke('game_read_file',{...request,textPage:{...request.textPage,revision:later.revision}},'stale-hash') as {ok:boolean;error:{message:string}};
    assert.equal(bad.ok,false);assert.match(bad.error.message,/hash/i);assert.doesNotMatch(bad.error.message,/Maré|Changed source/);
    assert.equal((await port.invoke('game_project',{projectId:project.id},'unchanged') as {project:GameProject}).project.revision,3);
    return {text:'Read-only pinned pages verified; no quality approval'};
  });
  try{const result=await done(f.service,await start(f.service,f.session.id,'paged'));assert.equal(result.state,'completed',result.error);}
  finally{await f.close();}
});

test('Mac/editor Standard/Deep graphs read pinned pages in plan mode and reject another profile without host callbacks',async()=>{
  for(const product of ['companion-mac','companion-vscode'] as const)for(const runtime of ['standard','deep'] as const){
    const registration={...reg,product},directory=await mkdtemp(path.join(tmpdir(),'source-graph-')),store=new Store(path.join(directory,'metadata.sqlite'));
    const steps=[{name:'game_read_file',args:{projectId:'pending',path:'src/main.ts',textPage:{revision:1,sha256:'0'.repeat(64),cursor:0,limit:257}},id:'page'}];
    let model=new FakeToolCallingModel({toolCalls:[steps,[]]});
    const service=new AgentService(store,directory,(request,context)=>executeGraph(request,{...context,models:{executor:model,planner:model,evaluator:model}}));
    try{
      const bytes=Buffer.from('\ufeff'+'🛶 cenário\r\n'.repeat(1000)),sha256=createHash('sha256').update(bytes).digest('hex'),transfers=new Transfers(store);
      const transfer=transfers.begin(registration,{key:'source',size:bytes.length,sha256,mime:'application/octet-stream'});transfers.append(registration,transfer.id,0,bytes);transfers.commit(registration,transfer.id);
      const document={...fixtureGameDocument(),files:[{path:'src/main.ts',sha256,size:bytes.length,mime:'text/javascript',transferId:transfer.id}]};
      const project=await service.dispatch(registration,'games.projects.create',{requestId:'seed',document},'client') as GameProject;
      steps[0]!.args.projectId=project.id;steps[0]!.args.textPage.sha256=sha256;
      const startRead=async(identity:Registration,key:string)=>{
        const session=store.createSession(identity,'Source read'),run=await service.dispatch(identity,'runs.start',{sessionId:session.id,key,spec:{...spec,runtime,mode:'plan'}},'client') as Run;
        for(let i=0;i<400;i++){const current=store.run(identity,run.id);if(['completed','failed'].includes(current.state)){assert.equal(current.state,'completed',current.error);return {session,run};}await tick();}
        throw Error('Inspect original source graph; no restart on observer timeout');
      };
      const {run}=await startRead(registration,'page');
      const row=store.db.prepare("SELECT value FROM receipts WHERE run=? AND status='completed'").get(run.id) as {value:string};
      const page=JSON.parse(row.value) as {kind:string;file:{sha256:string};content:string;cursor:number;hasMore:boolean};
      assert.equal(page.kind,'text-source-page');assert.equal(page.file.sha256,sha256);assert.ok(page.hasMore);assert.ok(page.content.startsWith('\ufeff🛶'));
      assert.equal(page.content,bytes.subarray(0,page.cursor).toString('utf8'));assert.deepEqual(await service.dispatch(registration,'host.poll',{},'client'),[]);
      assert.equal((await service.dispatch(registration,'engine.info',{},'client') as {capabilities:string[]}).capabilities.includes('game-source-text-pages-v1'),true);
      // An independently authenticated namespace cannot use the original file's
      // known project/revision/hash as authority to read it.
      const other={...registration,profile:'other'};
      model=new FakeToolCallingModel({toolCalls:[steps,[]]});
      const session=store.createSession(other,'Other namespace'),denied=await service.dispatch(other,'runs.start',{sessionId:session.id,key:'foreign',spec:{...spec,runtime,mode:'plan'}},'client') as Run;
      for(let i=0;i<400&&!['completed','failed'].includes(store.run(other,denied.id).state);i++)await tick();
      assert.equal(store.run(other,denied.id).state,'completed');
      const rejected=JSON.parse((store.db.prepare("SELECT value FROM receipts WHERE run=? AND status='completed'").get(denied.id) as {value:string}).value);
      assert.equal(rejected.ok,false);assert.doesNotMatch(JSON.stringify(rejected),/cenário|text-source-page/);
      assert.equal((await service.dispatch(registration,'games.projects.get',{id:project.id},'client') as GameProject).revision,1);
    }finally{await service.close();await rm(directory,{recursive:true,force:true});}
  }
});

test("review approval survives interface disconnection and a denied design change never creates a project", async () => {
  const f = await fixture(async (_spec, context) => ({ text: JSON.stringify(await context.gameProduction!.invoke("game_create", { document: fixtureGameDocument() }, "create")) }));
  try {
    const run = await start(f.service, f.session.id, "review", { ...spec, mode: "review" });
    let pending: { id: string; kind: string }[] = [];
    for (let i = 0; i < 100 && !pending.length; i++) { pending = await f.service.dispatch(reg, "host.poll", {}, "client") as typeof pending; await tick(); }
    assert.equal(pending[0]!.kind, "approval");
    f.service.disconnect("client");
    assert.equal(f.store.run(reg, run.id).state, "awaiting_approval");
    const recovered = await f.service.dispatch(reg, "host.poll", {}, "reopened") as typeof pending;
    assert.equal(recovered[0]!.id, pending[0]!.id);
    await f.service.dispatch(reg, "approvals.respond", { id: recovered[0]!.id, value: false }, "reopened");
    assert.equal((await done(f.service, run)).state, "completed");
    assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM game_projects").get() as { n: number }).n, 0);
  } finally { await f.close(); }
});

test("plan and KidOS cannot use the service's workspace game mutations or forged service catalogs", async () => {
  const f = await fixture(async (_spec, context) => {
    await assert.rejects(context.gameProduction!.invoke("game_create", { document: fixtureGameDocument() }, "forbidden"), /Plan mode/);
    await assert.rejects(context.gameProduction!.invoke("game_edit_file", { projectId: "forged", expectedRevision: 1, path: "src/main.js", baseSha256: "a".repeat(64), edits: [{ before: "a", after: "b" }] }, "forbidden-edit"), /Plan mode/);
    return { text: "Plan only" };
  });
  try {
    assert.equal((await done(f.service, await start(f.service, f.session.id, "plan", { ...spec, mode: "plan" }))).state, "completed");
    const forged = GAME_AGENT_TOOLS.find((tool) => tool.name === "game_create")!;
    const client = { ...reg, hostTools: [forged.name], toolCatalog: [forged] };
    await assert.rejects(f.service.dispatch(client, "runs.start", { sessionId: f.session.id, key: "forge", spec: { ...spec, tools: [forged] } }, "client"), /installed service catalog/);
    const child = { ...reg, id: "child", product: "kidos" as const, profile: "isaac", providers: ["kidos-gateway" as const] };
    await assert.rejects(f.service.dispatch(child, "games.projects.linked", { sessionId: f.session.id }, "client"), /not found/);
    let childContext: ExecutionContext | undefined;
    const isolated = new AgentService(new Store(":memory:"), f.directory, async (_spec, context) => { childContext = context; return { text: "Core only" }; });
    try {
      const session = isolated.store.createSession(child, "Child");
      await isolated.dispatch(child, "runs.start", { sessionId: session.id, key: "child", spec: { ...spec, provider: { ...spec.provider, kind: "kidos-gateway", endpoint: "http://127.0.0.1:8788" } } }, "child");
      for (let i = 0; i < 100 && !childContext; i++) await tick();
      assert.equal(childContext?.gameProduction, undefined);
    } finally { await isolated.close(); }
  } finally { await f.close(); }
});

test("game completion gate cannot accept a build or model verdict as final game quality", async () => {
  const evidence: GameCompletionEvidence = { changes: [{ projectId: "game", revision: 2, beforeHash: "a", sourceHash: "b", filesChanged: ["src/main.ts"] }], projects: [{ projectId: "game", revision: 2, ready: false, blockers: ["human-playtest-targets-unverified"] }] };
  for (const outcome of ["game_project_change", "game_delivery"] as const) {
    let calls = 0;
    const evaluator = { invoke: async () => ({ text: JSON.stringify(calls++ === 0 ? { outcome, objective: "Intended game result", acceptanceCriteria: ["Verified result"] }
      : { verdict: "satisfied", reason: "Model claims it is ready" }) }) } as unknown as BaseChatModel;
    const gate = createTaskCompletionMiddleware({ model: evaluator, mode: "execute", signal: new AbortController().signal, conversation: [{ role: "user", content: "Game result" }], gameEvidence: () => evidence, onRetry: async () => {} });
    const graph = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [gate] });
    const state = await graph.invoke({ messages: [{ role: "user", content: "Game result" }] });
    assert.equal(completionGateResult(state).completionOutcome, outcome === "game_project_change" ? "complete" : "incomplete");
  }
});

test("a real Deep Agent specialist is delegated through the official task tool and cannot write even through inherited filesystem tools", async () => {
  const executor = new FakeToolCallingModel({ toolCalls: [[{ name: "task", args: { subagent_type: "game-design-director", description: "Inspect the saved game only. Attempted writes must not escape the read-only specialist." }, id: "delegate" }], []] });
  const specialistSystems: string[] = [];
  const planner = new FakeToolCallingModel({ toolCalls: [[{ name: "game_studio", args: {}, id: "read" }], [{ name: "write_file", args: { file_path: "/forbidden.txt", content: "must not be written" }, id: "attempt-write" }], []] });
  // The official fake drops instance callbacks when binding tools. Observe its
  // bound instance instead, without changing the real graph or agent behavior.
  const bindPlanner = planner.bindTools.bind(planner);
  planner.bindTools = tools => {
    const bound = bindPlanner(tools);
    assert.ok(bound instanceof FakeToolCallingModel, "the official test double must return its bound model");
    bound.callbacks = [{ handleChatModelStart: (_llm, messages) => { specialistSystems.push(messages.flat().filter(message => message.getType() === "system").map(message => message.text).join("\n")); } }];
    return bound;
  };
  const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor, planner, evaluator: executor } }));
  try {
    const run = await start(f.service, f.session.id, "delegate", { ...spec, runtime: "deep" });
    const finished = await done(f.service, run);
    assert.equal(finished.state, "completed", finished.error);
    assert.match(JSON.stringify(finished.result), /denied|permission|not permitted/i);
    assert.equal((f.store.db.prepare("SELECT count(*) AS n FROM game_projects").get() as { n: number }).n, 0);
    assert.ok((f.store.db.prepare("SELECT count(*) AS n FROM operation_identities WHERE tool='game_studio'").get() as { n: number }).n >= 1);
    assert.deepEqual(await f.service.dispatch(reg, "host.poll", {}, "client"), []);
    assert.ok(specialistSystems.length > 0);
    for (const system of specialistSystems) assert.equal(system.split(gameProductionModule.guide).length - 1, 1, "specialist already has its static guide; root guidance must not duplicate it");
  } finally { await f.close(); }
});

test("shared-agent tools persist modular files and queue a real offline web build after exact approval", async () => {
  const { createWebGameAdapters } = await import("../packages/adapter-game-web/src/index");
  const { webFixture } = await import("./game-web-fixtures");
  const source = [...webFixture("phaser")];
  const steps = [
    [{ name: "game_create", args: { document: fixtureGameDocument() }, id: "create" }],
    ...source.map(([name, content], i) => [{ name: "game_write_file", args: { projectId: "pending", expectedRevision: i + 1, path: name, content, mime: "text/plain", encoding: "utf-8" }, id: `file-${i}` }]),
    [{ name: "game_build", args: { projectId: "pending", revision: source.length + 1 }, id: "build" }], [],
  ];
  const model = new FakeToolCallingModel({ toolCalls: steps });
  let buildId: string | undefined, projectId: string | undefined;
  const directory = await mkdtemp(path.join(tmpdir(), "agent-web-build-")), store = new Store(path.join(directory, "state.sqlite"));
  const service = new AgentService(store, directory, (request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator: model },
    gameProduction: { ...context.gameProduction!, invoke: async (name, input, callId) => {
      const value = await context.gameProduction!.invoke(name, input, callId) as { id?: string };
      if (name === "game_create") { projectId = value.id; for (const step of steps) for (const call of step) if ("projectId" in call.args) call.args.projectId = projectId!; }
      if (name === "game_build") {
        buildId = value.id;
        const hints = (value as { collectors: {collectorId:string;usage:string}[] }).collectors;
        assert.deepEqual(hints.map(c => c.collectorId), ["runtime-test"]);
        assert.match(hints[0]!.usage, /omit testSuite/);
      }
      return value;
    } } }), {}, { gameAdapters: createWebGameAdapters(path.resolve("packages/adapter-game-web/runtimes")),
    gameCollectors: ["runtime-test", "other-engine", "other-product"].map(id => ({
      id, products: [id === "other-product" ? "companion-mac" : "companion-vscode"],
      engines: [id === "other-engine" ? "babylon" : "phaser"], authority: "workspace",
      categories: ["runtime"], testSuiteFormat: "browser-v1",
      toolchain: {id,version:"1",sha256:"a".repeat(64)},
      async validate() { throw Error("Collector hints must never start a test"); }
    })) });
  try {
    const session = store.createSession(reg, "Real build");
    const run = await start(service, session.id, "web-build");
    let approvals = 0;
    for (let i = 0; i < 400; i++) {
      const requests = await service.dispatch(reg, "host.poll", {}, "client") as { id: string; kind: string; payload: { tool: string } }[];
      for (const request of requests) {
        assert.equal(request.kind, "approval"); assert.equal(request.payload.tool, "game_build"); approvals++;
        await service.dispatch(reg, "approvals.respond", { id: request.id, value: true }, "client");
        service.disconnect("client");
      }
      const current = store.run(reg, run.id);
      if (["completed", "failed", "awaiting_reconciliation"].includes(current.state)) break;
      await tick();
    }
    assert.equal(store.run(reg, run.id).state, "completed", store.run(reg, run.id).error);
    assert.equal(approvals, 1);
    assert.ok(buildId); assert.ok(projectId);
    let job: { state: string; error?: string } | undefined;
    for (let i = 0; i < 400; i++) {
      job = await service.dispatch(reg, "games.production.get", { id: buildId }, "client") as typeof job;
      if (job!.state !== "running" && job!.state !== "queued") break;
      await tick();
    }
    assert.equal(job!.state, "completed", job!.error);
    assert.equal((await service.dispatch(reg, "games.projects.get", { id: projectId }, "client") as GameProject).revision, source.length + 1);
    const receiptCount = (store.db.prepare("SELECT count(*) AS n FROM receipts WHERE run=? AND status='completed'").get(run.id) as { n: number }).n;
    assert.equal(receiptCount, source.length + 2, "every effect has exactly one durable graph operation receipt");
  } finally { await service.close(); await rm(directory, { recursive: true, force: true }); }
});

test("the editor's real workspace completion gate accepts a saved game revision without fabricating a host filesystem diff", async () => {
  for (const runtime of ["standard", "deep"] as const) {
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_create", args: { document: fixtureGameDocument() }, id: "create" }], []] });
    let checks = 0;
    const evaluator = Object.assign(new FakeToolCallingModel(), { withStructuredOutput: () => ({ invoke: async (messages: {content: unknown}[]) => {
      if (checks++ === 0) {
        const context = messages.map(message => String(message.content)).join("\n");
        assert.match(context, /availableToolNames/);
        assert.match(context, /game_studio/);
        assert.match(context, /game_build/);
        assert.match(context, /execution blockers/);
        return { outcome: "game_project_change", objective: "Persist the game design", reason: "A bounded design change", requiredEvidence: "none", acceptanceCriteria: ["A new design revision is saved"] };
      }
      return { verdict: "satisfied", reason: "A real saved game project revision exists" };
    } }) });
    const f = await fixture((request, context) => executeGraph(request, { ...context, models: { executor: model, planner: model, evaluator } }));
    try {
      const run = await start(f.service, f.session.id, `workspace-game-${runtime}`, { ...spec, runtime, workspace: {
        threadId: "editor-game", assistantMessageId: "assistant", responseLanguage: "pt-BR", finalReview: "off", memoryText: "", maxConversationCharacters: 48000,
      } });
      const finished = await done(f.service, run);
      assert.equal(finished.state, "completed", finished.error);
      const result = finished.result as { completionOutcome: string; changes: unknown[]; gameProduction: GameCompletionEvidence };
      assert.equal(result.completionOutcome, "complete");
      assert.deepEqual(result.changes, []);
      assert.equal(result.gameProduction.changes.length, 1);
      assert.equal(result.gameProduction.projects[0]!.ready, false);
    } finally { await f.close(); }
  }
});

test("linking an existing game is isolated and cannot replace the target during an active conversation run", async () => {
  let continueRun!: () => void;
  const wait = new Promise<void>((resolve) => { continueRun = resolve; });
  const f = await fixture(async () => { await wait; return { text: "Stopped waiting" }; });
  try {
    const p = await f.service.dispatch(reg, "games.projects.create", { requestId: "existing", document: fixtureGameDocument() }, "client") as GameProject;
    assert.equal((await f.service.dispatch(reg, "games.projects.select", { sessionId: f.session.id, projectId: p.id }, "client") as GameProject).id, p.id);
    const other = { ...reg, profile: "other" };
    await assert.rejects(f.service.dispatch(other, "games.projects.select", { sessionId: f.session.id, projectId: p.id }, "client"), /not found/);
    const run = await start(f.service, f.session.id, "active");
    await assert.rejects(f.service.dispatch(reg, "games.projects.select", { sessionId: f.session.id, projectId: p.id }, "client"), /active conversation/);
    continueRun(); await done(f.service, run);
  } finally { continueRun(); await f.close(); }
});

test("compact studio responses keep capabilities and only omit an identical injected guide", async () => {
  for (const guide of [gameProductionModule.guide, "updated guide"]) {
    const model = new FakeToolCallingModel({ toolCalls: [[{ name: "game_studio", args: {}, id: "studio" }], []] });
    const profile = gameProductionProfile({ catalog: GAME_AGENT_TOOLS.filter(t => t.name === "game_studio"),
      invoke: async () => ({ guide, capabilities: ["test-capability"] }), evidence: () => ({ changes: [], projects: [] }) },
      { mode: "execute", compact: true, signal: new AbortController().signal, modelForRole: () => model, readTools: [] })!;
    const contract = createMiddleware({ name: "StudioContract", stateSchema: z.object({ taskContract: taskContractSchema.optional() }),
      beforeAgent: () => ({ taskContract: taskContractSchema.parse({ outcome: "game_delivery", objective: "Play", reason: "test", requiredEvidence: "none", acceptanceCriteria: [] }) }) });
    const state = await createAgent({ model, tools: profile.tools, middleware: [contract, ...profile.middleware] })
      .invoke({ messages: [{role:"user",content:"Create a game"}] });
    const output = JSON.parse(state.messages.find(m => m.name === "game_studio")!.text);
    assert.deepEqual(output.capabilities, ["test-capability"]);
    if (guide === gameProductionModule.guide) assert.match(output.guide, /system instructions/);
    else assert.equal(output.guide, guide);
  }
});

test("new game file groups reject aliases, non-text, unsafe trees and excessive payloads before dispatch", () => {
  const valid = { path: "src/mod.ts", mime: "text/plain", content: "ok" };
  const accepts = (files: unknown[]) => gameAgentSchemas.game_create_files.safeParse({ projectId:"project", expectedRevision:1, files }).success;
  assert.ok(accepts([valid, { ...valid, path: "src/data.json" }]));
  for (const path of ["src/mod.ts", "src/MOD.ts", "Src/mod2.ts", "src", "src/mod.ts/test", "../bad"])
    assert.equal(accepts([valid, { ...valid, path }]), false, path);
  for (const files of [[], [{ ...valid, content: "\ud800" }], [{ ...valid, encoding: "base64" }],
    [{ ...valid, content: "🐝".repeat(65536) }], Array.from({length:13},(_,i)=>({...valid,path:"mod"+i}))])
    assert.equal(accepts(files), false);
});

for (const decision of ["approve", "deny", "concurrent"] as const)
  test("game new files are one reviewed revision with replay and conflict safety: " + decision, async () => {
    const files = [{ path:"src/main.ts", mime:"text/plain", content:"//"+"z".repeat(4200) },
      { path:"data/playtests.json", mime:"application/json", content:"{}" }];
    let project: GameProject;
    const f = await fixture(async (_,context) => {
      const port = context.gameProduction!;
      const args = { projectId: project.id, expectedRevision: 1, files };
      const write = () => port.invoke("game_create_files", args, "write-batch");
      const first = await write();
      assert.deepEqual(await write(), first);
      if (decision === "approve") {
        assert.equal((first as GameProject).revision, 2);
        assert.deepEqual(port.evidence().changes.map(c=>c.filesChanged), [files.map(f=>f.path)]);
        for (const file of files) {
          const read = await port.invoke("game_read_file", { projectId: project.id, path:file.path }, "read-"+file.path.split("/")[0]);
          assert.equal((read as {content:string}).content, file.content);
        }
        const conflict = await port.invoke("game_create_files", {...args,expectedRevision:2,
          files:[{...files[0],path:"unused"},files[1]]}, "collision");
        assert.equal((conflict as {ok:boolean}).ok, false);
      } else {
        assert.deepEqual(port.evidence().changes, []);
        if (decision === "deny") assert.deepEqual(first, {denied:true});
        else assert.equal((first as {ok:boolean}).ok, false);
      }
      return {text:"Checked"};
    });
    try {
      project = await f.service.dispatch(reg,"games.projects.create",{requestId:"seed", document:fixtureGameDocument()},"client") as GameProject;
      const run = await start(f.service,f.session.id,"batch-"+decision,{...spec,mode:"review"});
      let approvals=0;
      for(let i=0;i<400;i++){
        for (const approval of await f.service.dispatch(reg,"host.poll",{},"client") as {id:string;payload:{tool:string;detail:string}}[]) {
          assert.equal(++approvals,1);
          assert.equal(approval.payload.tool,"game_create_files");
          assert.deepEqual(JSON.parse(approval.payload.detail), {projectId:project.id,expectedRevision:1,newFiles:files.map(f=>f.path)});
          if (decision === "concurrent") await f.service.dispatch(reg,"games.revisions.commit", {
            projectId:project.id,expectedRevision:1,requestId:"other",document:{...fixtureGameDocument(),title:"Other"},message:"Changed"
          },"other");
          f.service.disconnect("client");
          await f.service.dispatch(reg,"host.poll",{},"reconnected");
          await f.service.dispatch(reg,"approvals.respond",{id:approval.id,value:decision!=="deny"},"reconnected");
        }
        if(["completed","failed","awaiting_reconciliation"].includes(f.store.run(reg,run.id).state))break;
        await tick();
      }
      const result=f.store.run(reg,run.id);
      assert.equal(result.state,"completed",result.error);
      assert.equal(approvals,1);
      const current=await f.service.dispatch(reg,"games.projects.get",{id:project.id},"client") as GameProject;
      assert.equal(current.revision,decision==="deny"?1:2);
      if(decision==="concurrent")assert.equal(current.title,"Other");
      if(decision!=="approve")assert.equal((f.store.db.prepare("select count(*) as n from transfers").get() as {n:number}).n,0);
    } finally {await f.close();}
  });

test("only project confirmed, recoverable game writes for the model, preserving checkpoint and parallel calls", () => {
  const file = { path: "src/main.ts", mime: "text/plain", content: "x".repeat(12000) };
  const small = { ...file, path: "game.web.json", content: "{}" };
  const binding = { projectId: "game", expectedRevision: 2 };
  const call = { id: "batch", name: "game_create_files", type: "tool_call" as const, args: { ...binding, files: [file, small] } };
  const reasoning = { type: "reasoning" as const, id: "rs_example", reasoning: "metadata" };
  const message = new AIMessage({ id: "turn", name: "model", content: [reasoning, call], tool_calls: [call],
    response_metadata: { output_version: "v1", model_provider: "openai" } });
  const receipt = { id: "game", revision: 3, contentHash: "a".repeat(64) };
  const result = { tool_call_id: call.id, name: call.name, status: "success" as const, content: JSON.stringify(receipt) };
  const stored = new ToolMessage(result);
  const original = JSON.stringify(message);
  const [view, evidence] = projectCommittedGameSources([message, stored]);
  assert.ok(view instanceof AIMessage);
  assert.equal(view.id, message.id);
  assert.equal(view.tool_calls?.[0]?.id, call.id);
  assert.match(view.tool_calls?.[0]?.args.files[0].content, /game_read_file.*revision 3/);
  assert.deepEqual(view.tool_calls?.[0]?.args.files[1], small);
  assert.deepEqual(view.content, [reasoning, view.tool_calls?.[0]]);
  assert.ok(JSON.stringify(view).length < 3000);
  assert.equal(JSON.stringify(message), original);
  assert.equal(evidence, stored);
  for (const patch of [{status: "error" as const}, {tool_call_id:"other"}, {name:"other"},
    ...["invalid", "null", '{"denied":true}', ...[{id:"other"}, {revision:4}, {contentHash:""}]
      .map(p => JSON.stringify({...receipt, ...p}))].map(content => ({content}))])
    assert.equal(projectCommittedGameSources([message, new ToolMessage({...result, ...patch})])[0], message);
  const parallel = new AIMessage({ content: "", tool_calls: [call, {...call,id:"second"}] });
  assert.equal(projectCommittedGameSources([parallel, stored])[0], parallel);
  for (const [encoding, bytes, keep] of [["utf-8",12000,false],["base64",12000,true],["utf-8",262145,true]] as const) {
    const write = { ...call, name:"game_write_file", args:{ ...binding, ...file, encoding, content:"z".repeat(bytes) } };
    const single = new AIMessage({ content: "", tool_calls: [write] });
    const [projected] = projectCommittedGameSources([single, new ToolMessage({...result, name:write.name})]);
    assert.equal(projected === single, keep);
  }
});

test("the compact Studio index preserves availability and retrieves installation guides on demand", async () => {
  const model = new FakeToolCallingModel({ toolCalls: [[{ name:"game_studio", args:{}, id:"index" }],
    [{ name:"game_studio", args:{ detailedGuides:true }, id:"details" }], []] });
  const capabilities = {
    adapters: [{id:"engine", available:true, projectGuide:"adapter manual"}],
    assetProcessors: [{id:"processor", available:false, reason:"offline", projectGuide:"asset manual"}],
    collectors: [{id:"browser", projectGuide:"test manual"}],
  };
  const profile = gameProductionProfile({ catalog: GAME_AGENT_TOOLS.filter(t => t.name === "game_studio"),
    invoke: async () => ({ guide: gameProductionModule.guide, capabilities }), evidence: () => ({ changes: [], projects: [] }) },
    { mode:"execute", compact:true, signal:new AbortController().signal, modelForRole:()=>model, readTools:[] })!;
  const contract = createMiddleware({ name:"IndexContract", stateSchema:z.object({taskContract:taskContractSchema.optional()}),
    beforeAgent: () => ({ taskContract:taskContractSchema.parse({outcome:"game_delivery",objective:"Play",reason:"test",requiredEvidence:"none",acceptanceCriteria:[]}) }) });
  const state = await createAgent({model, tools:profile.tools, middleware:[contract,...profile.middleware]})
    .invoke({messages:[{role:"user",content:"Inspect"}]});
  const [index, details] = state.messages.filter(m => m.name === "game_studio").map(m => JSON.parse(m.text).capabilities);
  assert.match(index.adapters[0].projectGuide, /detailedGuides/);
  assert.equal(index.assetProcessors[0].available, false);
  assert.equal(index.assetProcessors[0].reason, "offline");
  assert.deepEqual(index.collectors, capabilities.collectors);
  assert.equal(details.adapters[0].projectGuide, "adapter manual");
  assert.deepEqual(details, capabilities);
});

test("only older compact Studio manuals yield space after confirmed build, retaining browser validation guidance", () => {
  const capabilities = { adapters:[{available:true, id:"game",projectGuide:"a".repeat(5000)}],
    assetProcessors:[{available:false, reason:"offline",projectGuide:"b".repeat(3000)}],
    collectors:[{id:"runtime",projectGuide:"Keep the test protocol"}] };
  const studio = { module:{id:"game-production"}, guide:"See the identical production guide in your system instructions.", capabilities };
  const source = new ToolMessage({tool_call_id:"studio",name:"game_studio",status:"success",content:JSON.stringify(studio)});
  const build = {kind:"build",state:"completed",artifactId:"artifact"};
  const result = (value:object) => new ToolMessage({tool_call_id:"build",name:"game_build",status:"success",content:JSON.stringify(value)});
  for (const patch of [{state:"failed"},{state:"running"},{artifactId:null},{denied:true},{kind:"validate"}])
    assert.equal(studioHistoryAfterBuild([source,result({...build,...patch})])[0], source);
  const next = new ToolMessage({...source,tool_call_id:"again"});
  const receipt = result(build);
  const [old, kept, recent] = studioHistoryAfterBuild([source, receipt, next]);
  assert.equal(recent, next);
  assert.equal(kept, receipt);
  assert.ok(old instanceof ToolMessage);
  assert.equal(old.tool_call_id, source.tool_call_id);
  assert.ok(JSON.stringify(old).length < JSON.stringify(source).length / 2);
  assert.ok(!JSON.stringify(old).includes("a".repeat(5000)));
  const view = JSON.parse(String(old.content)).capabilities;
  assert.deepEqual(view.collectors, capabilities.collectors);
  assert.equal(view.assetProcessors[0].reason,"offline");
  assert.match(view.adapters[0].projectGuide,/detailedGuides/);
  assert.deepEqual(JSON.parse(String(source.content)), studio);
});

test("related edits reject ambiguous targets, empty groups and aggregate overflow", () => {
  const target = {path:"src/a.ts", baseSha256:"a".repeat(64), edits:[{before:"a",after:"b"}]};
  const accepts = (relatedFiles:unknown[]) => gameAgentSchemas.game_edit_file.safeParse({
    ...target, projectId:"game", expectedRevision:1, relatedFiles,
  }).success;
  const other = {...target,path:"src/b.ts"};
  assert.ok(accepts([other]));
  for (const group of [[],[target],[other,other],[{...other,path:"Src/A.ts"}],[{...other,path:"../bad"}],
    [{...other,baseSha256:"invalid"}],[{...other, edits:Array(32).fill(target.edits[0])}],
    Array.from({length:6},(_,i)=>({...other,path:i+".js"})),
    Array.from({length:3},(_,i)=>({...other,path:i+".js",edits:[{before:"a".repeat(45000),after:"b".repeat(45000)}]}))])
    assert.equal(accepts(group),false);
});

for (const decision of ["approve","deny","concurrent","bad-match","bad-hash","no-op"] as const)
  test("review and commit related game edits together: " + decision,async()=>{
    const paths=["src/model.ts","data/check.json"];
    const targets=paths.map((path,i)=>({path,baseSha256:createHash("sha256").update("old"+i).digest("hex"),
      edits:[{before:"old"+i,after:"new"+i}]}));
    if(decision==="bad-match") targets[1]!.edits[0]!.before="absent";
    if(decision==="no-op") targets[1]!.edits[0]!.after="old1";
    const invalid = ["bad-match","bad-hash","no-op"].includes(decision);
    if(decision==="bad-hash") targets[1]!.baseSha256="e".repeat(64);
    let project: GameProject;
    const f=await fixture(async(_,context)=>{
      const port=context.gameProduction!;
      const args={projectId:project.id,expectedRevision:1,...targets[0],relatedFiles:[targets[1]]};
      const edit=()=>port.invoke("game_edit_file",args,"atomic-edit");
      const first=await edit();
      assert.deepEqual(await edit(),first);
      if (invalid) assert.equal((first as {rejectedBeforeExternalDispatch?:boolean}).rejectedBeforeExternalDispatch,true);
      if (decision==="no-op") assert.match(JSON.stringify(first),/does not change text/);
      if(decision==="approve") {
        assert.equal((first as GameProject).revision,2);
        assert.deepEqual((first as {committedFiles: unknown[]}).committedFiles, paths.map((path,i) => ({
          path, size:4, sha256:createHash("sha256").update("new"+i).digest("hex"),
        })));
        assert.deepEqual(port.evidence().changes.map(c=>c.filesChanged),[paths]);
      } else {
        if(decision==="deny")assert.deepEqual(first,{denied:true});
        else assert.equal((first as {ok:boolean}).ok,false);
        assert.deepEqual(port.evidence().changes,[]);
      }
      for(const [i,path] of paths.entries()){
        const read=await port.invoke("game_read_file",{projectId:project.id,path},"verify-"+i) as {content:string};
        assert.equal(read.content,(decision==="approve"?"new":"old")+i);
      }
      return {text:"Checked"};
    });
    try {
      const transfers = new Transfers(f.store);
      const files=targets.map(({path},i)=>{
        const sha256=createHash("sha256").update("old"+i).digest("hex");
        const data=Buffer.from("old"+i),size=data.length,mime="text/plain";
        const transfer=transfers.begin(reg,{key:"seed-"+i,size,sha256,mime});
        transfers.append(reg,transfer.id,0,data);transfers.commit(reg,transfer.id);
        return {path,size,sha256,mime,transferId:transfer.id};
      });
      const document={...fixtureGameDocument(),files};
      project=await f.service.dispatch(reg,"games.projects.create",{requestId:"seed",document},"client") as GameProject;
      const run=await start(f.service,f.session.id,"edit-"+decision,{...spec,mode:"review"});
      let approvals=0;
      for(let i=0;i<400;i++){
        for(const approval of await f.service.dispatch(reg,"host.poll",{},"client") as {id:string;payload:{detail:string}}[]){
          assert.equal(++approvals,1);
          assert.deepEqual(JSON.parse(approval.payload.detail), {projectId:project.id,expectedRevision:1,editFiles:paths.map(path=>({path,edits:1}))});
          if(decision==="concurrent")await f.service.dispatch(reg,"games.revisions.commit",{
            projectId:project.id,expectedRevision:1,requestId:"other",document:{...document,title:"Other"},message:"Changed"
          },"other");
          await f.service.dispatch(reg,"approvals.respond",{id:approval.id,value:decision!=="deny"},"client");
        }
        if(["completed","failed","awaiting_reconciliation"].includes(f.store.run(reg,run.id).state))break;
        await tick();
      }
      const result=f.store.run(reg,run.id);
      assert.equal(result.state,"completed",result.error);
      assert.equal(approvals,invalid?0:1);
      const current=await f.service.dispatch(reg,"games.projects.get",{id:project.id},"client") as GameProject;
      assert.equal(current.revision,decision==="approve"||decision==="concurrent"?2:1);
      if(decision==="concurrent")assert.equal(current.title,"Other");
    } finally {await f.close();}
  });

test("game recipe receipts diagnose invalid references on save, pin replay and separate format from gameplay", async () => {
  const f=await fixture(async (_,context)=>{
    const port=context.gameProduction!;
    const project=await port.invoke("game_create",{document:fixtureGameDocument()},"project") as GameProject;
    const path="data/playtests/extra.json";
    const content=JSON.stringify({schemaVersion:1,scenarios:Array.from({length:4},(_,i)=>({
      id:"case-"+i,designScenarioId:"missing",steps:[{action:"press",key:"Enter"}]}))});
    const args={projectId:project.id,expectedRevision:1,files:[{path,content,mime:"application/json"}]};
    const draft=await port.invoke("game_create_files",args,"draft") as GameProject & {
      recipeChecks:{valid:boolean;issues:{code:string}[];omittedIssues:number}[];eligibleDesignIds:string[]};
    assert.equal(draft.revision,2);
    assert.equal(draft.recipeChecks[0]!.valid,false);
    assert.deepEqual(draft.recipeChecks[0]!.issues.map(i=>i.code),Array(3).fill("invalid_reference"));
    assert.equal(draft.recipeChecks[0]!.omittedIssues,1);
    assert.deepEqual(draft.eligibleDesignIds,["anchor"]);
    const corrected=await port.invoke("game_edit_file",{projectId:project.id,expectedRevision:2,path,
      baseSha256:createHash("sha256").update(content).digest("hex"),
      edits:[{before:content,after:content.replaceAll("missing","anchor")}]},"corrected") as typeof draft;
    assert.equal(corrected.revision,3);
    assert.deepEqual(corrected.recipeChecks,[{path,valid:true,scenarios:4}]);
    assert.deepEqual(await port.invoke("game_create_files",args,"draft"),draft);
    const third=await port.invoke("game_write_file",{projectId:project.id,expectedRevision:3,path,
      mime:"application/json",content:"{"},"replace") as typeof draft;
    assert.equal(third.recipeChecks[0]!.issues[0]!.code,"invalid_json");
    assert.equal((f.store.db.prepare("select count(*) as n from game_production_jobs").get() as {n:number}).n,0);
    return {text:"Checked"};
  });
  try {
    const result=await done(f.service, await start(f.service,f.session.id,"check-draft"));
    assert.equal(result.state,"completed",result.error);
  } finally {await f.close();}
});

test("after a confirmed edit the executor can recover pinned reads without losing failures, evidence or later reads", () => {
  const projectId = "p", revision = 2, path = "src/main.ts";
  const content = "abç".repeat(1500), size = Buffer.byteLength(content);
  const sha256 = createHash("sha256").update(content).digest("hex");
  const file = { path, size, sha256, mime:"text/plain", transferId:"ref" };
  const read = { id:"r", name:"game_read_file", args:{ projectId, path, revision } };
  const quality = { id:"q", name:"game_quality", args:{ projectId, revision } };
  const edit = { id:"e", name:"game_edit_file", args:{ projectId, expectedRevision:revision,
    path, baseSha256:sha256, edits:[{ before:content, after:"x" }] } };
  const result = (call:{id:string; name:string}, data:object) =>
    new ToolMessage({ id:call.id+"-result", name:call.name, tool_call_id:call.id, status:"success", content:JSON.stringify(data) });
  const data = { content, encoding:"utf-8", file };
  const source = result(read,data);
  const binding = {projectId, revision, sourceHash:sha256, buildId:"b", artifactHash:"f".repeat(64)};
  const passed = {...binding, id:"a", checks:[{ status:"passed", detail:"ok" }], evidence:[{path:"trace.json"}],
    environment:{ scope:"automated" }, metrics:{ measurement:"x".repeat(3500) }};
  const failed = {...passed, id:"b", checks:[{status:"failed",detail:"lost input"}]};
  const report = result(quality,{...binding, ready:false, blockers:["human"], reports:[passed,failed]});
  const receipt = { id:projectId, revision:3, contentHash:"c".repeat(64) };
  const saved = result(edit,receipt);
  const history = [new AIMessage({content:"", tool_calls:[read,quality]}), report,source,
    new AIMessage({content:"", tool_calls:[edit]}), saved];
  const original = JSON.stringify(history);
  const replacement = {id:"write",name:"game_write_file",
    args:{projectId,expectedRevision:revision,path,mime:file.mime,content:"new"}};
  const committed = {path,size:3,sha256:createHash("sha256").update("new").digest("hex")};
  const write = (patch:object={})=>[
    new AIMessage({content:"",tool_calls:[replacement]}),
    result(replacement,{...receipt,committedFiles:[committed],...patch})
  ];
  const originalRead = history.slice(0,3);
  const replaced = projectGameReadHistory([...originalRead,...write()],true);
  assert.equal(JSON.parse(replaced[2]!.text).newerRevision,3);
  assert.deepEqual(JSON.parse(replaced[2]!.text).recover.args,read.args);
  assert.equal(replaced[1],report);
  for (const patch of [{id:"other"},{revision:2},{denied:true},{committedFiles:[]},
    ...[{size:2},{path:"src/other.ts"},{sha256:file.sha256}].map(entry=>({committedFiles:[{...committed,...entry}]}))]) {
    assert.equal(projectGameReadHistory([...originalRead,...write(patch)],true)[2],source);
  }
  assert.equal(projectGameReadHistory([...originalRead,new HumanMessage("new request"),...write()],true)[2],source);
  assert.equal(projectGameReadHistory([...write(),...originalRead],true).at(-1),source);
  const again = {...read, id:"again"};
  const reread = result(again,data);
  const view = projectGameReadHistory([...history, new AIMessage({content:"",tool_calls:[again]}), reread], true);
  assert.equal(view.at(-1), reread);
  assert.equal(view[4], saved);
  assert.equal(view[3], history[3]);
  const projected = JSON.parse(view[2]!.text);
  assert.deepEqual(projected.recover, {tool:read.name,args:read.args});
  assert.deepEqual(projected.file,file);
  assert.equal(projected.content,undefined);
  assert.equal(projected.newerRevision,3);
  assert.equal(view[2]!.id,source.id);
  const q = JSON.parse(view[1]!.text);
  assert.equal(q.reports[0].recover.reportId,passed.id);
  assert.deepEqual(q.blockers,["human"]);
  assert.equal(q.ready,false);
  assert.deepEqual(q.reports[1],failed);
  assert.equal(projectGameReadHistory(history,false)[1], report);
  assert.equal(JSON.stringify(history),original);

  const page = {...read, args:{projectId,path,textPage:{revision,sha256,limit:8192}}};
  const pageRequest = new AIMessage({content:"", tool_calls:[page]});
  const pageData = {...data, projectId, revision, kind:"text-source-page", offset:0, cursor:size, totalBytes:size, hasMore:false};
  const withPage = (patch:object) => [pageRequest,result(page,{...pageData,...patch}),...history.slice(3)];
  assert.deepEqual(JSON.parse(projectGameReadHistory(withPage({}),true)[1]!.text).recover.args,page.args);
  for (const patch of [{offset:1},{cursor:42},{hasMore:true},{revision:1},{projectId:"wrong"},{encoding:"base64"},
    {content:"b".repeat(size)}, {error:"not authorized"}, {file:{...file,path:"other"}}]) {
    const input = withPage(patch);
    assert.equal(projectGameReadHistory(input,true)[1],input[1]);
  }
  for (const wrong of [result(edit,{...receipt,id:"other"}),result(edit,{...receipt,revision:2}),
    result(edit,{...receipt,denied:true}),result(edit,{...receipt,contentHash:"bad"}),
    result({name:edit.name,id:"wrong"},receipt),new ToolMessage({...saved,status:"error"})]) {
    const input = [...history.slice(0,-1),wrong];
    assert.deepEqual(projectGameReadHistory(input,true),input);
  }
  for (const args of [{projectId,path},{...read.args,revision:3},{...read.args,projectId:"other"}]) {
    const input = [new AIMessage({content:"",tool_calls:[{...read,args}]}),source,...history.slice(3)];
    assert.equal(projectGameReadHistory(input,true)[1],source);
  }
});

test("only complete passing collections can retire pinned reads from the current revision", () => {
  const path="src/game.ts", projectId="project", revision=2, content="z".repeat(6000);
  const sha256 = createHash("sha256").update(content).digest("hex");
  const file={path, sha256, size:content.length, mime:"text/plain", transferId:"ref"};
  const read={id:"file", name:"game_read_file",args:{projectId,path,revision}};
  const source=new ToolMessage({tool_call_id:read.id, name:read.name, status:"success",
    content:JSON.stringify({file,content,encoding:"utf-8"})});
  const step = [new AIMessage({content:"",tool_calls:[read]}),source];
  const counts = {checks:2, passed:2, failed:0, unverified:0};
  const report = {id:"r",counts,failures:[]};
  const job = {id:"job", kind:"validate", state:"completed", projectId, revision, sourceHash:"b".repeat(64),
    buildId:"build", adapterId:"adapter", reportIds:["r"], reports:[report], omittedReports:0};
  const observe=(patch:object, direct=false) => {
    const call = {id:"v",name:direct?"game_validate":"game_job",args:direct?
      {buildId:"build",collectorId:"adapter"}:{id:"job"}};
    return [new AIMessage({content:"",tool_calls:[call]}),new ToolMessage({name:call.name,tool_call_id:call.id,
      status:"success",content:JSON.stringify({...job,...patch})})];
  };
  const validation = {jobId:job.id,collectorId:job.adapterId, passed:2, failed:0, unverified:0,
    runtimeScenarios:1, withInput:1, examples:["case"]};
  const check = {buildId:job.buildId,artifactHash:"c".repeat(64),validation};
  const current = {projectId,revision,sourceHash:job.sourceHash,ready:false,blockers:["human"],check};
  const live = {changes:[{projectId,revision,beforeHash:null,sourceHash:job.sourceHash,filesChanged:[path]}],projects:[current]};
  for (const direct of [true,false]) {
    const batch = observe({},direct);
    assert.equal(studioReportTurn(batch,()=>live),true);
    assert.equal(studioReportTurn([...batch,...step],()=>live),false);
    for(const patch of [{approvalWasDenied:true},{changes:[]},{projects:[{...current,revision:3}]},
      {projects:[{...current,check:{...check,validation:{...validation,withInput:0}}}]},
      {projects:[{...current,check:{...check,validation:{...validation,jobId:"other"}}}]},
      {changes:[...live.changes,{...live.changes[0]!,projectId:"untested"}]}])
      assert.equal(studioReportTurn(batch,()=>({...live,...patch})),false);
    for(const patch of [{state:"running"},{ok:false},{omittedReports:1},{reports:[]},{reportIds:["wrong"]},
      {reports:[{...report,counts:{...counts,failed:1}}]}])
      assert.equal(studioReportTurn(observe(patch,direct),()=>live),false);
  }
  for (const direct of [true,false]) {
    const batch=observe({},direct);
    const view=projectGameReadHistory([...step,...batch,...step],false);
    assert.equal(JSON.parse(view[1]!.text).sourceHash,job.sourceHash);
    assert.equal(view[3],batch[1]);
    assert.equal(view[5],source);
    const other=direct?{buildId:"other"}:{id:"other"};
    assert.equal(projectGameReadHistory([...step,...observe(other,direct)],true)[1],source);
  }
  for (const patch of [{projectId:"other"},{revision:3},{kind:"build"},{state:"running"},{state:"failed"},
    {reportIds:["x"]},{reports:[]},{omittedReports:1},{reports:[{...report,failures:[{id:"bad"}]}]},
    ...[{failed:1},{unverified:1},{passed:1}].map(c=>({reports:[{...report,counts:{...counts,...c}}]}))]){
    assert.equal(projectGameReadHistory([...step,...observe(patch)],true)[1],source);
  }
  assert.equal(projectGameReadHistory([...step,...observe({}),...observe({state:"failed"})],true)[1],source);
});

test("scoped Studio proof requires the requested level on every changed target after review", async () => {
  for (const kind of ["revision", "build", "playtest", "boot", "failed", "unverified", "unbuilt", "different",
      "concurrent", "other-target", "uncertain"] as const) {
    const proof = kind === "revision" || kind === "build" ? kind : "playtest";
    const change = {projectId:"a", revision:2, beforeHash:"v1", sourceHash:"v2", filesChanged:["entry.ts"]};
    const validation = {jobId:"validation", collectorId:"runtime", passed:3, failed: +(kind==="failed"),
      unverified: +(kind==="unverified"), withInput: +(kind!=="boot"), runtimeScenarios:1, examples:["input"]};
    const evidence:GameCompletionEvidence = {
      changes: kind==="other-target" ? [change,{...change,projectId:"b"}] : [change],
      projects: [{projectId:"a",revision:2,ready:false,blockers:["unknown-human"],sourceHash:kind==="different"?"wrong":"v2",
        check:kind==="revision"||kind==="unbuilt"?undefined:{buildId:"build",artifactHash:"artifact",validation:kind==="build"?undefined:validation}}]
    };
    let reviews=0, calls=0;
    const evaluator = { invoke:async (input: {text:string}[]) => {
      if (!calls++) return {text:JSON.stringify({outcome:kind==="uncertain"?"uncertain":"game_project_change", objective:"Update", studioProof:proof})};
      if (kind==="uncertain" && calls===2) return {text:JSON.stringify({decision:"reclassify",outcome:"game_project_change",objective:"Update",studioProof:proof})};
      reviews++;
      const details = JSON.parse(input.at(-1)!.text);
      assert.equal(details.contract.studioProof,proof);
      assert.equal(details.gameEvidence.projects[0].blockers,undefined);
      assert.equal(details.gameEvidence.projects[0].check?.validation?.jobId,evidence.projects[0]!.check?.validation?.jobId);
      return {text:JSON.stringify({verdict:"satisfied",reason:"Claim"})};
    }} as unknown as BaseChatModel;
    const gate = createTaskCompletionMiddleware({model:evaluator, mode:"execute", signal:new AbortController().signal,
      environment:{id:"game-design",role:"studio",index:[{id:"playtest",purpose:"Collect evidence"}]},
      conversation:[{role:"user",content:"Review"}], onRetry:async()=>{},
      gameEvidence:()=>kind==="concurrent" && reviews ? {...evidence,projects:[{...evidence.projects[0]!,revision:3}]} : evidence});
    const agent = createAgent({model:new FakeToolCallingModel(),tools:[],middleware:[gate]});
    const state = await agent.invoke({messages:[{role:"user",content:"Review"}]});
    assert.ok(reviews,kind);
    assert.deepEqual((state as {taskContract?:{groups?:string[]}}).taskContract?.groups,proof==="revision"?[]:["playtest"],kind);
    assert.equal(completionGateResult(state).completionOutcome,
      ["revision","build","playtest","uncertain"].includes(kind) ? "complete":"incomplete",kind);
  }
});

test("large committed game patches retain every path, receipt and recovery revision only in the model view", () => {
  const target={path:"a.ts",baseSha256:"a".repeat(64),edits:[{before:"old",after:"a".repeat(4000)}]};
  const args={projectId:"abc",expectedRevision:1,...target,relatedFiles:[{...target,path:"b.ts"}]};
  const call={name:"game_edit_file", id:"edit", type:"tool_call" as const,args};
  const message=new AIMessage({content:[call],tool_calls:[call],response_metadata:{output_version:"v1",model_provider:"openai"}});
  const receipt={id:"abc",revision:2,contentHash:"b".repeat(64)};
  const result=(patch:object)=>new ToolMessage({tool_call_id:call.id,name:call.name,status:"success",content:JSON.stringify({...receipt,...patch})});
  const saved=result({});
  const [view,proof]=projectCommittedGameSources([message,saved]);
  assert.equal(proof,saved);
  assert.ok(view instanceof AIMessage);
  const projected=view.tool_calls![0]!.args;
  assert.equal(projected.edits,undefined);
  assert.equal(projected.path,"a.ts");
  assert.equal(projected.relatedFiles[0].path,"b.ts");
  assert.match(projected.relatedFiles[0].note,/game_read_file.*revision 2/);
  assert.deepEqual(message.tool_calls![0]!.args,args);
  for (const patch of [{ok:false},{id:"wrong"},{revision:3},{denied:true},{error:"invalid"}])
    assert.equal(projectCommittedGameSources([message,result(patch)])[0],message);
});

test("only a confirmed current scoped build with a runtime collector focuses the next test turn", () => {
  const projectId="demo", revision=3, sourceHash="a".repeat(64);
  const project={projectId,revision,sourceHash};
  const live={changes:[{...project,beforeHash:null,filesChanged:["a.ts"]}],
    projects:[{...project,ready:false,blockers:[],check:{buildId:"b",artifactHash:"c".repeat(64)}}]};
  const receipt={...project,kind:"build",id:"b",state:"completed",artifactId:"a",
    collectors:[{collectorId:"browser",categories:["runtime"]}]};
  const batch=(patch:object={},callId="build")=>[
    new AIMessage({content:"",tool_calls:[{id:"build",name:"game_build",args:{projectId,revision}}]}),
    new ToolMessage({name:"game_build",tool_call_id:callId,status:"success",content:JSON.stringify({...receipt,...patch})})];
  assert.equal(studioTestTurn(batch(),()=>live),true);
  assert.equal(studioReportTurn(batch(),()=>live),false);
  assert.equal(studioTestTurn(batch({},"other"),()=>live),false);
  assert.equal(studioTestTurn([...batch(),new HumanMessage("continue")],()=>live),false);
  for(const patch of [{approvalWasDenied:true},{changes:[]},{projects:[]}])
    assert.equal(studioTestTurn(batch(),()=>({...live,...patch})),false);
  for(const patch of [{state:"running"},{denied:true},{artifactId:null},{sourceHash:"b".repeat(64)},
    {id:"other"},{revision:2},{projectId:"other"},{collectors:[]},{collectors:[{collectorId:"x",categories:["static"]}]}])
    assert.equal(studioTestTurn(batch(patch),()=>live),false);
  const profile=gameProductionProfile({catalog:[],invoke:async()=>({}),evidence:()=>live},
    {mode:"execute",compact:true,signal:new AbortController().signal,modelForRole:()=>new FakeToolCallingModel({}),readTools:[]})!;
  const wrap=profile.middleware[1]!.wrapModelCall!;
  const prompt=(history:ReturnType<typeof batch>,validate=true)=>{
    let guide="";
    const request={messages:history,state:{taskContract:{outcome:"game_delivery"}},
      tools:validate?[{name:"game_studio"},{name:"game_validate"}]:[{name:"game_studio"}],
      systemMessage:new SystemMessage("host")} as unknown as Parameters<typeof wrap>[0];
    wrap(request,view=>{
      guide=view.systemMessage!.text;
      assert.deepEqual(view.messages,history);
      return Promise.resolve(new AIMessage(""));
    });
    return guide;
  };
  assert.match(prompt(batch()),/game_validate.*Keep every delivery gate.*game_quality.*game_workflow/);
  assert.ok(prompt(batch(),false).includes(gameProductionModule.guide));
  assert.ok(prompt(batch({id:"stale"})).includes(gameProductionModule.guide));
  assert.equal(live.projects[0]!.ready,false);
});

test("matching report reads keep review focus and all quality blockers until the evidence or intent changes", () => {
  const document = fixtureGameDocument();
  const project = {projectId:"demo",revision:4,sourceHash:gameContentHash(document)};
  const stamp = {...project,buildId:"build",artifactHash:"b".repeat(64)};
  const binding = {...stamp,id:"report",jobId:"job",collectorId:"runtime"};
  const counts = {checks:1,passed:1,failed:0,unverified:0};
  const checks = [{status:"passed",id:"input",detail:"observed"}];
  const receipt = {...project,kind:"validate",state:"completed",id:"job",adapterId:"runtime",buildId:"build",
    reportIds:["report"],reports:[{id:"report",counts,failures:[]}],omittedReports:0};
  const page = {section:"checks",report:{...binding,counts},items:checks,cursor:1,total:1,hasMore:false};
  const quality = {...stamp,ready:false,blockers:["missing-human-assessment"],stale:false,reports:[{...binding,checks}]};
  const evidence = () => ({changes:[{...project,beforeHash:null,filesChanged:["src/main.ts"]}],
    projects:[{...project,ready:false,blockers:quality.blockers,check:{...stamp,validation:{
      ...counts,jobId:"job",collectorId:"runtime",runtimeScenarios:1,withInput:1,examples:["test"],
    }}}]});
  const batch = (...items:[string,string,Record<string,unknown>,unknown][]) => [
    new AIMessage({content:"",tool_calls:items.map(([id,name,args])=>({id,name,args}))}),
    ...items.map(([id,name,,value])=>new ToolMessage({name,tool_call_id:id,status:"success",content:JSON.stringify(value)})).reverse()
  ];
  const validation = batch(["test","game_job",{id:"job"},receipt]);
  const read = (result=page,args:Record<string,unknown>={reportId:"report"})=>batch(["read","game_report",args,result]);
  const assess = (result=quality)=>batch(["audit","game_quality",{projectId:"demo",revision:4},result]);
  const both = batch(["read","game_report",{reportId:"report"},page],["audit","game_quality",{projectId:"demo"},quality]);
  const messages = [...validation,...both];
  const snapshot = JSON.stringify(messages);
  assert.equal(studioReportTurn(messages,evidence),true);
  assert.equal(JSON.stringify(messages),snapshot);
  assert.equal(studioReportTurn([...validation,...assess(),...read()],evidence),true);
  const text = "á", file = { path:"src/a.ts",size:2,mime:"text/plain",transferId:"blob",
    sha256:createHash("sha256").update(text).digest("hex") };
  const source = (revision:number,patch:object={})=>batch(
    ["code","game_read_file",{projectId:"demo",path:file.path,textPage:{revision,sha256:file.sha256}},
      {...project,kind:"text-source-page",file,content:text,...patch}],
    ["audit","game_quality",{projectId:"demo"},quality]);
  const review = [...validation,...source(4),...read()];
  assert.equal(studioReportTurn(review,evidence),false);
  assert.equal(studioReportTurn(review,evidence,"delivery"),true);
  for (const invalid of [source(5),source(4,{projectId:"other"}),source(4,{sourceHash:"c".repeat(64)}),
    source(4,{file:{...file,path:"src/b.ts"}}),source(4,{file:null}),source(4,{file:{...file,sha256:"c".repeat(64)}})])
    assert.equal(studioReportTurn([...validation,...invalid],evidence,"delivery"),false);
  // The executor can inspect the evidence without relaxing delivery gates.
  const profile = gameProductionProfile({catalog:[],evidence,invoke:async()=>({})},
    {mode:"execute",compact:true,signal:new AbortController().signal,modelForRole:()=>new FakeToolCallingModel({toolCalls:[]}),readTools:[]})!;
  const projectView = (history:Array<AIMessage|ToolMessage|HumanMessage>) => {
    const middleware = profile.middleware[1]!;
    type Request = Parameters<NonNullable<typeof middleware.wrapModelCall>>[0];
    const request = {messages:history,state:{taskContract:{outcome:"game_delivery"}},
      tools:[{name:"game_studio"},{name:"game_read_file"}],systemMessage:new SystemMessage("host")} as unknown as Request;
    let prompt="";
    middleware.wrapModelCall!(request,view=>{
      assert.deepEqual(view.messages,history);
      prompt=view.systemMessage!.text;
      return Promise.resolve(new AIMessage(""));
    });
    return prompt;
  };
  assert.match(projectView(review),/Preserve every quality blocker/);
  assert.ok(projectView([...review,new HumanMessage("next")]).includes(gameProductionModule.guide));
  assert.ok(projectView([...review,...batch(["edit","game_edit_file",{},{}])]).includes(gameProductionModule.guide));
  assert.equal(evidence().projects[0]!.ready,false);
  const bindingData = {revision:4,contentHash:project.sourceHash};
  const current = {project:{id:"demo",...bindingData},revision:{projectId:"demo",...bindingData,document},
    files:{cursor:document.files.length,total:document.files.length,hasMore:false},assetCount:document.assets.length};
  const inspect = (patch:object={},args:object={})=>batch(["project","game_project",{projectId:"demo",...args},
    {...current,...patch}],["quality","game_quality",{projectId:"demo"},quality]);
  assert.equal(studioReportTurn([...validation,...inspect()],evidence),true);
  for (const other of [
    inspect({},{projectId:"wrong"}),inspect({},{fileCursor:1}),inspect({assetCount:80}),
    inspect({project:{...current.project,revision:3}}),inspect({files:{...current.files,hasMore:true}}),
    inspect({revision:{...current.revision,document:{...document,title:"Different snapshot"}}}),
    inspect({revision:{...current.revision,document:{...document,design:{message:"abridged"}}}}),
    read({...page,hasMore:true}), read({...page,items:[]}), read(page,{reportId:"other"}),
    read({...page,report:{...page.report,jobId:"another"}}), read({...page,report:{...page.report,artifactHash:"c".repeat(64)}}),
    read({...page,items:[{...checks[0]!,status:"failed"}]}), assess({...quality,stale:true}), assess({...quality,revision:5}),
    assess({...quality,reports:[]}), assess({...quality,reports:[{...binding,checks:[{...checks[0]!,status:"unverified"}]}]}),
    [new HumanMessage("next")], batch(["code","game_read_file",{},{}]),both.slice(0,2),[both[0]!,both[1]!,both[1]!],
  ]) assert.equal(studioReportTurn([...validation,...other,...read()],evidence),false);
  assert.equal(studioReportTurn(both,evidence),false);
  assert.equal(studioReportTurn(messages,()=>({...evidence(),approvalWasDenied:true})),false);
});

test("review indexes manuals while retaining explicit refreshes and a complete copy of duplicate instructions", () => {
  const receipt = {id:"one",revision:2,contentHash:"e".repeat(64)};
  const authoringGuide="author ".repeat(512);
  const msg = (name:string,data:object) => new ToolMessage({name,tool_call_id:name,status:"success",content:JSON.stringify(data)});
  const create=msg("game_create",{...receipt,authoringGuide,title:"keep"});
  const snapshot=(patch:object={})=>msg("game_project",{project:receipt,authoringGuide,...patch});
  const studio=msg("game_studio",{module:{id:"game-production"},guide:"See the identical production guide in your system instructions.",
    capabilities:{collectors:[{id:"collector",projectGuide:"rules".repeat(400)}]}});
  const recent=snapshot();
  const history=[studio,create,recent,studio];
  const before=JSON.stringify(history);
  const view=studioHistoryAfterBuild(history,true,true);
  assert.match(JSON.parse(String(view[0]!.content)).capabilities.collectors[0].projectGuide,/detailedGuides/);
  assert.deepEqual(JSON.parse(String(view[1]!.content)),{...receipt,title:"keep",
    authoringGuide:"Identical guide retained in the later game_project result for this revision."});
  assert.equal(view[2],recent);
  assert.equal(JSON.stringify(history),before);
  for (const patch of [{authoringGuide:"edited"},{project:{...receipt,revision:3}},{project:{...receipt,id:"two"}},
    {project:{...receipt,contentHash:"b".repeat(64)}},{denied:true}])
    assert.equal(studioHistoryAfterBuild([create,snapshot(patch)],true,true)[0],create);
  assert.equal(studioHistoryAfterBuild([create,new HumanMessage("new"),recent],true,true)[0],create);
  assert.equal(studioHistoryAfterBuild([create,recent],true)[0],create);
  const initial=msg("game_create",{...receipt,engine:"unity",authoringGuide});
  const later=(patch:object={})=>snapshot({project:{...receipt,engine:"unity",revision:4,contentHash:"b".repeat(64),...patch}});
  const last=later();
  const focused=studioHistoryAfterBuild([studio,initial,last],true,false,true);
  assert.equal(focused[2],last);
  assert.match(JSON.parse(String(focused[1]!.content)).authoringGuide,/revision 4/);
  assert.match(JSON.parse(String(focused[0]!.content)).capabilities.collectors[0].projectGuide,/rules/);
  for (const other of [later({engine:"godot"}),later({id:"other"}),later({revision:1}),later({revision:2}),
    later({engine:undefined}),snapshot({authoringGuide:"changed"})])
    assert.equal(studioHistoryAfterBuild([initial,other],true,false,true)[0],initial);
  assert.equal(studioHistoryAfterBuild([initial,new HumanMessage("next"),last],true,false,true)[0],initial);
});

test("Studio references only identical retained indexes within the same user turn", () => {
  const value = { module:{id:"game-production"}, guide:"See the identical production guide in your system instructions.",
    project:null, capabilities:{collectors:[{id:"browser",projectGuide:"s".repeat(4200)}]} };
  const studio = (id:string,patch:object={}) => new ToolMessage({name:"game_studio",tool_call_id:id,
    status:"success",content:JSON.stringify({...value,...patch})});
  const build = new ToolMessage({name:"game_build",tool_call_id:"compile",status:"success",
    content:JSON.stringify({kind:"build",state:"completed",artifactId:"artifact"})});
  const a=studio("first"), b=studio("latest"), c=studio("again");
  const original=JSON.stringify(a);
  const view=studioHistoryAfterBuild([a,b,build,c]);
  assert.equal(JSON.parse(String(view[0]?.content)).sameStudioIndexAs,"latest");
  assert.equal(view[1],b);
  assert.equal(view[3],c);
  assert.equal(JSON.stringify(a),original);
  assert.equal(studioHistoryAfterBuild([a,b])[0],a);
  assert.equal(studioHistoryAfterBuild([a,new HumanMessage("next"),b,build])[0],a);
  const project={id:"first",title:"One",engine:"phaser",dimension:"2d",revision:3,
    contentHash:"a".repeat(64),createdAt:1,updatedAt:5};
  const linked=studio("linked",{project});
  const other=studio("different",{project:{...project,id:"second",revision:4,contentHash:"b".repeat(64)}});
  const condensed=studioHistoryAfterBuild([a,linked,other,build]);
  for(const [i,expected] of [null,project].entries()){
    const result=JSON.parse(String(condensed[i]?.content));
    assert.equal(result.sameStudioIndexAs,"different");
    assert.deepEqual(result.project,expected);
    assert.equal(result.capabilities,undefined);
  }
  assert.equal(condensed[2],other);
  assert.deepEqual(JSON.parse(String(linked.content)).capabilities,value.capabilities);
  assert.equal(studioHistoryAfterBuild([a,linked,build,other])[3],other);
  for(const patch of [{project:{id:"other"}},{project:{...project,unexpected:true}},
    {module:{...value.module,version:2}},{note:"new warning"},{capabilities:{}},{ok:false},{error:true},{denied:true}])
    assert.equal(studioHistoryAfterBuild([a,studio("latest",patch),build])[0],a);
});

test("rebuild guidance follows a saved revision across pinned reads without granting quality", () => {
  const project={projectId:"demo",revision:4,sourceHash:"a".repeat(64)};
  const proof=()=>({changes:[{...project,beforeHash:"b".repeat(64),filesChanged:["src/a.ts"]}],
    projects:[{...project,ready:false,blockers:["pending"]}]});
  const batch=(...items:[string,string,Record<string,unknown>,object][])=>[
    new AIMessage({content:"",tool_calls:items.map(([id,name,args])=>({id,name,args}))}),
    ...items.map(([id,name,,result])=>new ToolMessage({name,tool_call_id:id,status:"success",content:JSON.stringify(result)})).reverse()
  ];
  const file={path:"src/a.ts",sha256:"b".repeat(64),size:60};
  const change=(patch:object={})=>batch(["edit","game_edit_file",{projectId:"demo",expectedRevision:3,
    path:file.path,baseSha256:"c".repeat(64),edits:[{before:"one",after:"two"}]},
    {id:"demo",revision:4,contentHash:project.sourceHash,committedFiles:[file],...patch}]);
  const read=(patch:object={})=>batch(["read","game_read_file",{projectId:"demo",path:file.path,textPage:{revision:4,sha256:file.sha256}},
    {kind:"text-source-page",...project,file,...patch}]);
  const recipe=(patch:object={},revision:number|undefined=4)=>batch(["check","game_check_tests",{projectId:"demo",revision},
    {...project,path:"data/playtests.json",fileHash:"d".repeat(64),valid:true,issues:[],omittedIssues:0,scenarioCount:1,stepCount:2,...patch}]);
  const turn=[...change(),...read(),...recipe()];
  const content="one",mime="text/plain",path=file.path;
  const committed={...file,size:3,sha256:createHash("sha256").update(content).digest("hex")};
  const save=(name:string,patch:object={},args:object={})=>batch(["save",name,
    {projectId:"demo",expectedRevision:3,...(name==="game_write_file"?{path,mime,content}:{files:[{path,mime,content}]}),...args},
    {id:"demo",revision:4,contentHash:project.sourceHash,committedFiles:[committed],...patch}]);
  for(const method of ["game_write_file","game_create_files"]){
    assert.equal(studioRebuildTurn(save(method),proof),true);
    assert.equal(studioRebuildTurn(save(method,{recipeChecks:[{valid:false}]}),proof),false);
    assert.equal(studioRebuildTurn(save(method,{committedFiles:[file]}),proof),false);
    assert.equal(studioRebuildTurn(save(method,{committedFiles:[committed,committed]}),proof),false);
  }
  assert.equal(studioRebuildTurn(save("game_write_file",{},{encoding:"base64"}),proof),false);
  assert.equal(studioRebuildTurn(change(),proof),true);
  assert.equal(studioRebuildTurn(turn,proof),true);
  assert.equal(studioRebuildTurn(turn,()=>({...proof(),approvalWasDenied:true})),false);
  assert.equal(studioRebuildTurn(turn,()=>({...proof(),changes:[]})),false);
  assert.equal(studioRebuildTurn(turn,()=>({...proof(),projects:[{...proof().projects[0]!,revision:5}]})),false);
  for (const bad of [{id:"other"},{revision:5},{committedFiles:[]},{contentHash:"c".repeat(64)},
    {recipeChecks:[{valid:false}]},{denied:true}]) assert.equal(studioRebuildTurn(change(bad),proof),false);
  for (const other of [read({revision:3}),read({sourceHash:"x"}),recipe({valid:false}),recipe({sourceHash:"x"}),
    recipe({omittedIssues:1}),recipe({},3),[new HumanMessage("new request")],batch(["guide","game_studio",{},{guide:"manual"}]),
    [new ToolMessage({tool_call_id:"orphan",name:"game_read_file",content:"{}"})]]) {
    assert.equal(studioRebuildTurn([...turn,...other],proof),false);
  }
  const document=fixtureGameDocument();
  const hash=gameContentHash(document);
  const binding={revision:4,contentHash:hash};
  const snapshot={project:{id:"demo",...binding},revision:{projectId:"demo",...binding,document},
    files:{cursor:document.files.length,total:document.files.length,hasMore:false},assetCount:document.assets.length};
  const inspect=(patch:object={},args:object={})=>batch(["inspect","game_project",{projectId:"demo",...args},
    {...snapshot,...patch}],["check","game_check_tests",{projectId:"demo",revision:4},
    {...JSON.parse(String(recipe()[1]!.content)),sourceHash:hash}]);
  const applied=[...change({contentHash:hash})];
  const pinned=()=>({changes:[{...proof().changes[0]!,sourceHash:hash}],projects:[{...project,sourceHash:hash,ready:false,blockers:["pending"]}]});
  assert.equal(studioRebuildTurn([...applied,...inspect()],pinned),true);
  for(const invalid of [inspect({},{fileCursor:2}),inspect({},{projectId:"other"}),inspect({assetCount:100}),
    inspect({project:{...snapshot.project,revision:3}}),inspect({files:{...snapshot.files,hasMore:true}}),
    inspect({revision:{...snapshot.revision,document:{...document,title:"stale"}}}),inspect().slice(0,2)])
    assert.equal(studioRebuildTurn([...applied,...invalid],pinned),false);
});

test("diagnosis keeps failed checks and follows only matching report and source reads", async () => {
  const project={projectId:"demo",revision:3,sourceHash:"a".repeat(64)};
  const check={buildId:"build",artifactHash:"c".repeat(64),validation:{jobId:"job",collectorId:"collector",
    passed:0,failed:1,unverified:0,runtimeScenarios:0,withInput:0,examples:[]}};
  const evidence=()=>({changes:[],projects:[{...project,ready:false,blockers:["unresolved"],check}]});
  const report={...project,id:"report",jobId:"job",collectorId:"collector",buildId:"build",artifactHash:check.artifactHash};
  const binding={id:"report",counts:{checks:1,passed:0,failed:1,unverified:0},failures:[{id:"scenario",detail:"failed"}]};
  const job={...project,id:"job",adapterId:"collector",buildId:"build",kind:"validate",state:"completed",
    reportIds:["report"],omittedReports:0,reports:[binding]};
  const batch=(...items:[string,string,Record<string,unknown>,unknown][])=>[
    new AIMessage({content:"",tool_calls:items.map(([id,name,args])=>({id,name,args}))}),
    ...items.map(([id,name,,result])=>new ToolMessage({name,tool_call_id:id,status:"success",content:JSON.stringify(result)})).reverse()
  ];
  const observed=(patch:object={})=>batch(["run","game_validate",{collectorId:"collector",buildId:"build"},{...job,...patch}]);
  const file={path:"src/a.ts",sha256:"b".repeat(64)};
  const reads=(patch:object={})=>batch(
    ["page","game_report",{reportId:"report"},{report,section:"checks"}],
    ["src","game_read_file",{projectId:"demo",path:file.path,textPage:{revision:3,sha256:file.sha256}},
      {...project,kind:"text-source-page",file,...patch}]);
  const trace=(patch:object={})=>batch(["trace","game_read_report_file",{reportId:"report",path:"log.json"},
    {kind:"text-evidence",file:{path:"log.json"},report:{...report,...patch}}]);
  const full=(revision:number|undefined,content:string)=>batch(
    ["full","game_read_file",{projectId:"demo",path:file.path,revision},
      {content,encoding:"utf-8",file:{...file,mime:"text/plain",transferId:"blob",size:2,
        sha256:createHash("sha256").update("á").digest("hex")}}]);
  const messages=[...observed(),...reads(),...full(3,"á"),...trace()];
  const snapshot=JSON.stringify(messages);
  assert.equal(studioDiagnosisTurn(messages,evidence),true);
  const workflow={...project,workflow:{id:"process",version:4,projectId:project.projectId},blockers:["pending"]};
  const status=(patch:object={},input:object={})=>batch(["stage","game_workflow",{projectId:"demo",...input},{...workflow,...patch}]);
  const together=batch(["stage","game_workflow",{projectId:"demo"},workflow],
    ["log","game_read_report_file",{reportId:"report",path:"log.json"},
      {kind:"text-evidence",file:{path:"log.json"},report}]);
  assert.equal(studioDiagnosisTurn([...messages,...status()],evidence),true);
  assert.equal(studioDiagnosisTurn([...observed(),...together,...reads()],evidence),true);
  assert.equal(studioReportTurn([...observed(),...together],evidence),false);
  assert.equal(studioDiagnosisTurn(status(),evidence),false);
  assert.equal(studioDiagnosisTurn([...messages,...status()],()=>({...evidence(),approvalWasDenied:true})),false);
  for(const stale of [status({revision:2}),status({projectId:"other"}),status({sourceHash:"b".repeat(64)}),
    status({workflow:null}),status({workflow:{...workflow.workflow,projectId:"other"}}),
    status({denied:true}),status({}, {projectId:"other"}),status({}, {limit:0}),together.slice(0,2)])
    assert.equal(studioDiagnosisTurn([...messages,...stale,...trace()],evidence),false);
  assert.equal(studioDiagnosisTurn(batch(["poll","game_job",{id:"job"},job]),evidence),true);
  assert.equal(studioReportTurn(observed(),evidence),false);
  assert.equal(studioDiagnosisTurn(messages,()=>({...evidence(),approvalWasDenied:true})),false);
  assert.equal(JSON.stringify(messages),snapshot);
  for (const patch of [{omittedReports:1},{reportIds:["wrong"]},{state:"running"},{id:"other"},{sourceHash:"d".repeat(64)},
    {reports:[{...binding,failures:[]}]},{reports:[{...binding,counts:{...binding.counts,unverified:1}}]}])
    assert.equal(studioDiagnosisTurn(observed(patch),evidence),false);
  for(const other of [trace({jobId:"different"}),trace({id:"wrong"}),trace({artifactHash:"wrong"}),
    full(3,"ab"),full(2,"á"),full(undefined,"á"),reads({revision:1}),reads({file:{...file,sha256:"d".repeat(64)}}),reads().slice(0,2),
    [new HumanMessage("new scope")],batch(["refresh","game_studio",{},{}]),batch(["edit","game_edit_file",{},{}])])
    assert.equal(studioDiagnosisTurn([...messages,...other],evidence),false);

  for (const runtime of ["standard","deep"]) {
    const model=new FakeToolCallingModel({toolCalls:[[{name:"game_job",args:{id:"job"},id:"poll"}],
      [{name:"game_studio",args:{detailedGuides:true},id:"manual"}],[]]});
    const profile=gameProductionProfile({catalog:GAME_AGENT_TOOLS.filter(t=>["game_job","game_studio"].includes(t.name)),
      invoke:async name=>name==="game_job"?job:{guide:gameProductionModule.guide},evidence},
      {mode:"execute",compact:true,signal:new AbortController().signal,modelForRole:()=>model,readTools:[]})!;
    const contract=createMiddleware({name:"TestDiagnosis",stateSchema:z.object({taskContract:taskContractSchema.optional()}),
      beforeAgent:()=>({taskContract:taskContractSchema.parse({outcome:"game_delivery",objective:"Play",reason:"test",requiredEvidence:"none",acceptanceCriteria:[]})})});
    const systems:string[]=[];
    const observe=createMiddleware({name:"ObserveDiagnosis",wrapModelCall:(request,handler)=>{
      systems.push(request.systemMessage.text);
      return handler(request);
    }});
    const options={model,tools:profile.tools,middleware:[contract,...profile.middleware,observe]};
    await (runtime==="deep"?createDeepAgent(options):createAgent(options)).invoke({messages:[new HumanMessage("Review")]});
    assert.equal(systems.length,3);
    assert.ok(systems[0]!.includes(gameProductionModule.guide));
    assert.match(systems[1]!,/failed checks/);
    assert.ok(!systems[1]!.includes(gameProductionModule.guide));
    assert.ok(systems[2]!.includes(gameProductionModule.guide));
  }
});
