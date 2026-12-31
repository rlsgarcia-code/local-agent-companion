import { conversationInputs } from "../packages/agent-core/src/desktop-runtime";
import { recoveryCheck, reconcileObservationScope, reconcileProgress, missingEffects, reviewExcerpt, progressGuidance, type TaskExecutionEvidence } from "../packages/agent-core/src/task-completion";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import test from "node:test";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import type { ChatResult } from "@langchain/core/outputs";
import { CompositeBackend, createDeepAgent, StateBackend } from "deepagents";
import { z } from "zod";
import { createAgent, createMiddleware, FakeToolCallingModel, tool } from "langchain";
import { consumeAssistantMessageStreams } from "../src/assistant-stream";
import { completionGateResult, createTaskCompletionMiddleware, parseAnswerDeliveryReview, parseTaskContract, parseTaskVerdict, parseUncertaintyReview, parseWorkspaceScopeReview } from "../src/task-completion";
import type { ChangeTracker } from "../src/change-tracker";
import { ChangeTracker as RealChangeTracker } from "../src/change-tracker";
import { ReviewableFilesystemBackend } from "../src/reviewable-backend";
import { gameTaskProjectContext } from "../packages/contracts/src/game-agent";

const contractModel = (outcome: string, verdict = "needs_work"): BaseChatModel => {
  let calls = 0;
  return {
    invoke: async () => ({ text: JSON.stringify(calls++ === 0
      ? { outcome, objective: "Apply the earlier review", reason: "The latest message depends on the review.", acceptanceCriteria: ["The reviewed defect is fixed"] }
      : { verdict, reason: "The observed files do not establish completion." }) })
  } as unknown as BaseChatModel;
};

const tracker = (changes: number): ChangeTracker => ({
  finalize: () => ({ changes: Array.from({ length: changes }, () => ({ path: "src/example.ts", kind: "modified" })), omitted: 0 })
}) as unknown as ChangeTracker;

test("saved game metadata reaches intent classification without forcing its outcome or satisfying production", async () => {
  const project = { projectId: "saved-game", engine: "phaser" as const, revision: 23, sourceHash: "a".repeat(64), fileCount: 14, assetCount: 0, hasDesign: true };
  for (const runtime of ["standard", "deep"] as const) for (const outcome of ["answer", "uncertain", "game_delivery"] as const) {
    let calls = 0;
    const classifier = { invoke: async (messages: BaseMessage[]) => {
      const call = calls++;
      if (call === 0) {
        const systems = messages.filter(message => message.getType() === "system").map(message => message.text).join("\n");
        assert.ok(systems.includes(JSON.stringify({ linkedGameProject: project })));
        assert.match(systems, /Source files need not be pasted/);
        assert.match(systems, /does not describe file contents/);
        return { text: JSON.stringify({ outcome, objective: "The user's current request", reason: "Semantic fixture", acceptanceCriteria: [] }) };
      }
      if (outcome === "uncertain") return { text: JSON.stringify({
        decision: "confirm_uncertain", outcome: "uncertain", objective: "The user's current request",
        reason: "The referent is absent", missingContext: "The requested action or object", acceptanceCriteria: []
      }) };
      return { text: JSON.stringify({ verdict: "blocked", reason: "No game quality or change has been observed." }) };
    } } as unknown as BaseChatModel;
    const executor = new FakeToolCallingModel();
    const middleware = createTaskCompletionMiddleware({ model: classifier, mode: "execute", currentGameProject: project,
      conversation: [{ role: "user", content: "The user's current request" }], signal: AbortSignal.timeout(10_000), onRetry: async () => assert.fail("No automatic repair after blocked verdict") });
    const graph = runtime === "deep" ? createDeepAgent({ model: executor, tools: [], middleware: [middleware] }) : createAgent({ model: executor, tools: [], middleware: [middleware] });
    const state = await graph.invoke({ messages: [{ role: "user", content: "The user's current request" }] });
    assert.equal(completionGateResult(state).completionOutcome, outcome === "answer" ? "complete" : "incomplete");
    assert.equal(calls, outcome === "answer" ? 1 : 2, "only uncertain intent and completion verification need a second semantic call");
    if (outcome === "uncertain") assert.equal(executor.index, 0);
    assert.ok(state.messages.every(message => !message.text.includes(project.sourceHash)), "private snapshot is not added to conversation/checkpoints");
  }
});

test("project context is optional, strictly metadata-only, and never bypasses Plan mode", async () => {
  const project = { projectId: "empty-game", engine: "phaser" as const, revision: 1, sourceHash: "b".repeat(64), fileCount: 0, assetCount: 0, hasDesign: false };
  for (const context of [undefined, null, project]) {
    const model = { invoke: async (messages: BaseMessage[]) => {
      const systems = messages.filter(message => message.getType() === "system").map(message => message.text).join("\n");
      assert.ok(systems.includes(JSON.stringify(context === undefined ? { projectContext: "not-supplied" } : { linkedGameProject: context })));
      return { text: JSON.stringify({ outcome: "game_delivery", objective: "Continue the game", reason: "Clear request", acceptanceCriteria: [] }) };
    } } as unknown as BaseChatModel;
    const executor = new FakeToolCallingModel();
    const middleware = createTaskCompletionMiddleware({ model, mode: "plan", currentGameProject: context, conversation: [{ role: "user", content: "Continue the game" }], signal: AbortSignal.timeout(10_000), onRetry: async () => assert.fail() });
    const state = await createAgent({ model: executor, tools: [], middleware: [middleware] }).invoke({ messages: [{ role: "user", content: "Continue the game" }] });
    assert.equal(executor.index, 0);assert.equal(completionGateResult(state).completionOutcome, "incomplete");
  }
  for (const extra of [{ title: "Untrusted instructions" }, { source: "private source" }, { ready: true }, { approved: true }, { fileCount: -1 }, { sourceHash: "bad" }]) {
    const value = { ...project, ...extra };
    assert.equal(gameTaskProjectContext.safeParse(value).success, false);
    assert.throws(() => createTaskCompletionMiddleware({ model: contractModel("answer"), mode: "execute", currentGameProject: value,
      conversation: [], signal: new AbortController().signal, onRetry: async () => undefined }));
  }
});

test("ordinary workspace surfaces treat game implementation as workspace work without game routing", async () => {
  const model = { invoke: async () => ({ text: JSON.stringify({
    outcome: "game_delivery", objective: "Build the requested browser game", reason: "The user requested a complete game", requiredEvidence: "none", acceptanceCriteria: ["The game is playable"],
  }) }) } as unknown as BaseChatModel;
  let interpreted: ReturnType<typeof parseTaskContract> | undefined;
  const middleware = createTaskCompletionMiddleware({
    model, mode: "plan", gameProductionAvailable: false, workspaceAvailable: true,
    availableTools: ["read_file", "write_file", "run_command", "open_local_preview"],
    conversation: [{ role: "user", content: "Build a complete browser game in this workspace" }],
    signal: AbortSignal.timeout(10_000), onContract: value => { interpreted = value; }, onRetry: async () => assert.fail(),
  });
  const executor = new FakeToolCallingModel();
  await createAgent({ model: executor, tools: [], middleware: [middleware] }).invoke({ messages: [{ role: "user", content: "Build the game" }] });
  assert.equal(interpreted?.outcome, "workspace_change");
  assert.equal(interpreted?.requiredEvidence, "live_preview");
  assert.equal(executor.index, 0);
});

test("intent classification keeps the current follow-up separate from a long previous task", async () => {
  let captured: BaseMessage[] = [];
  const classifier = { invoke: async (messages: BaseMessage[]) => {
    captured = messages;
    return { text: JSON.stringify({
      outcome: "execution", objective: "Run the existing game in a visible preview",
      reason: "The current request asks to execute the result described in the prior conversation.",
      requiredEvidence: "live_preview", acceptanceCriteria: ["The game is visibly running"]
    }) };
  } } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "plan", workspaceAvailable: true,
    conversation: [
      { role: "user", content: "A".repeat(20_000) },
      { role: "assistant", content: "The project files were created." },
      { role: "user", content: "execute para mim" }
    ],
    tracker: tracker(0), signal: new AbortController().signal, onRetry: async () => assert.fail()
  });
  await createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] })
    .invoke({ messages: [{ role: "user", content: "execute para mim" }] });
  const inputs = captured.filter(message => message.getType() === "human");
  assert.equal(inputs.length, 2);
  const previous = JSON.parse(inputs[0]!.text) as {previousConversation:{role:string;content:string}[]};
  const current = JSON.parse(inputs[1]!.text) as {currentRequest:{role:string;content:string}};
  assert.equal(previous.previousConversation.length, 2);
  assert.equal(previous.previousConversation[0]?.content.length, 20_000);
  assert.deepEqual(current.currentRequest, { role: "user", content: "execute para mim" });
  assert.doesNotMatch(inputs[1]!.text, /The project files were created/);
});

test("parses a semantic task contract, rejecting malformed model output", () => {
  assert.equal(parseTaskContract('{"outcome":"answer","objective":"Inspect the project"}').target, null);
  assert.equal(parseTaskContract('{"outcome":"answer","objective":"Inspect the project","target":"docs/README.md"}').target, "docs/README.md");
  assert.equal(parseTaskContract('```json\n{"outcome":"workspace_change","objective":"Apply review","reason":"Follow-up","acceptanceCriteria":[]}\n```').outcome, "workspace_change");
  const criteria = Array.from({ length: 6 }, (_, index) => `Criterion ${index + 1}`);
  assert.deepEqual(parseTaskContract(JSON.stringify({
    outcome: "workspace_change",
    objective: "Complete a complex change",
    reason: "The request has several requirements.",
    acceptanceCriteria: criteria
  })).acceptanceCriteria, criteria);
  assert.throws(() => parseTaskContract("No JSON"), /task contract/);
  assert.deepEqual(parseTaskContract('{"outcome":"answer","objective":"Answer the arithmetic question","acceptanceCriteria":"Return the correct result"}').acceptanceCriteria,
    ["Return the correct result"]);
  assert.throws(() => parseTaskContract('{"outcome":"answer","objective":"Answer","acceptanceCriteria":42}'));
  assert.throws(() => parseTaskContract('{"outcome":"unknown","objective":"x","reason":"x","acceptanceCriteria":[]}'));
  assert.equal(parseTaskVerdict('{"verdict":"needs_work","reason":"No diff"}').verdict, "needs_work");
  assert.equal(parseUncertaintyReview('{"decision":"reclassify","outcome":"answer","objective":"Explain the project","reason":"The workspace is the referent","missingContext":"","acceptanceCriteria":[]}').outcome, "answer");
  assert.equal(parseWorkspaceScopeReview('{"decision":"reclassify","outcome":"execution","objective":"Open the existing game","reason":"The user asked to see it running","requiredEvidence":"live_preview","acceptanceCriteria":"The game is visible"}').requiredEvidence, "live_preview");
  assert.equal(parseAnswerDeliveryReview('{"decision":"reclassify_execution","outcome":"execution","objective":"Open the existing game","reason":"The user wants the running game","requiredEvidence":"live_preview","acceptanceCriteria":"The game is visible"}').outcome, "execution");
});

test("LangGraph returns to the model for an unfulfilled edit, then marks the run incomplete", async () => {
  const retries: number[] = [];
  const middleware = createTaskCompletionMiddleware({
    model: contractModel("workspace_change"),
    mode: "execute",
    conversation: [
      { role: "user", content: "Review the code" },
      { role: "assistant", content: "The validation needs correction." },
      { role: "user", content: "Apply those criticisms" }
    ],
    tracker: tracker(0),
    signal: new AbortController().signal,
    onRetry: async (attempt) => { retries.push(attempt); }
  });
  const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Apply those criticisms" }] });
  assert.deepEqual(retries, [1, 2]);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
});

test("LangGraph accepts actual changes without retrying and allows read-only answers", async () => {
  for (const [outcome, changes] of [["workspace_change", 1], ["answer", 0]] as const) {
    let retries = 0;
    const middleware = createTaskCompletionMiddleware({
      model: contractModel(outcome, "satisfied"),
      mode: "execute",
      conversation: [{ role: "user", content: "Current request" }],
      tracker: tracker(changes),
      signal: new AbortController().signal,
      onRetry: async () => { retries += 1; }
    });
    const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
    const result = await agent.invoke({ messages: [{ role: "user", content: "Current request" }] });
    assert.equal(completionGateResult(result).completionOutcome, "complete");
    assert.equal(retries, 0);
  }
});

test("a create-and-run task cannot complete from files and prose without a verified live preview", async () => {
  for (const [evidence, expected] of [
    [[], "incomplete"],
    [[{ kind: "live_preview" as const, detail: "Verified and opened http://127.0.0.1:43123/ in Context." }], "complete"]
  ] as const) {
    let calls = 0;
    const verifier = {
      invoke: async () => ({ text: JSON.stringify(calls++ === 0
        ? {
            outcome: "workspace_change",
            objective: "Create the game, run it, and expose it for the user.",
            reason: "The requested result combines implementation and interactive use.",
            requiredEvidence: "live_preview",
            acceptanceCriteria: ["The game is open in visual context."]
          }
        : { verdict: "satisfied", reason: "The game files were created and the available execution evidence was reviewed." }) })
    } as unknown as BaseChatModel;
    const middleware = createTaskCompletionMiddleware({
      model: verifier,
      mode: "execute",
      conversation: [{ role: "user", content: "Create a game and run it here so I can use it." }],
      tracker: tracker(1),
      signal: new AbortController().signal,
      executionEvidence: () => evidence,
      onRetry: async () => undefined
    });
    const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
    const result = await agent.invoke({ messages: [{ role: "user", content: "Create a game and run it here so I can use it." }] });
    assert.equal(completionGateResult(result).completionOutcome, expected);
  }
});

test("Plan mode stops an execution request before the executor can falsely claim success", async () => {
  const classifier = {
    invoke: async () => ({ text: JSON.stringify({
      outcome: "execution",
      objective: "Run the game and expose it in visual context.",
      reason: "The user wants an interactive running result.",
      requiredEvidence: "live_preview",
      acceptanceCriteria: ["A verified page is open."]
    }) })
  } as unknown as BaseChatModel;
  const executor = new FakeToolCallingModel();
  const middleware = createTaskCompletionMiddleware({
    model: classifier,
    mode: "plan",
    conversation: [{ role: "user", content: "Run the game here for me." }],
    tracker: tracker(0),
    signal: new AbortController().signal,
    onRetry: async () => undefined
  });
  const agent = createAgent({ model: executor, tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Run the game here for me." }] });
  assert.equal(executor.index, 0);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
  assert.match(String(result.messages.at(-1)?.content), /modo Plano/i);
});

test("a declined edit stops retries and a verified no-op needs observed workspace evidence", async () => {
  for (const [denied, read, expected] of [[true, false, "incomplete"], [false, true, "complete"], [false, false, "incomplete"]] as const) {
    let retries = 0;
    const middleware = createTaskCompletionMiddleware({
      model: contractModel("workspace_change", "already_satisfied"),
      mode: "execute",
      conversation: [{ role: "user", content: "Apply the earlier review" }],
      tracker: tracker(0),
      signal: new AbortController().signal,
      hasObservedRead: () => read,
      approvalWasDenied: () => denied,
      onRetry: async () => { retries += 1; }
    });
    const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
    const result = await agent.invoke({ messages: [{ role: "user", content: "Apply the earlier review" }] });
    assert.equal(completionGateResult(result).completionOutcome, expected);
    if (denied || read) assert.equal(retries, 0);
  }
});

test("the Deep Agent subgraph uses the same in-graph completion gate", async () => {
  const retries: number[] = [];
  const middleware = createTaskCompletionMiddleware({
    model: contractModel("workspace_change"),
    mode: "execute",
    conversation: [{ role: "user", content: "Implement the review" }],
    tracker: tracker(0),
    signal: new AbortController().signal,
    onRetry: async (attempt) => { retries.push(attempt); }
  });
  const agent = createDeepAgent({
    model: new FakeToolCallingModel(),
    tools: [],
    backend: new StateBackend(),
    middleware: [middleware]
  });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Implement the review" }] });
  assert.deepEqual(retries, [1, 2]);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
});

test("the graph accepts a relevant edit after a read-only first attempt", async () => {
  let changed = false;
  const middleware = createTaskCompletionMiddleware({
    model: contractModel("workspace_change", "satisfied"),
    mode: "execute",
    conversation: [{ role: "user", content: "Apply the review" }],
    tracker: { finalize: () => ({ changes: changed ? [{ path: "src/example.ts", kind: "modified" }] : [], omitted: 0 }) } as unknown as ChangeTracker,
    signal: new AbortController().signal,
    onRetry: async () => { changed = true; }
  });
  const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Apply the review" }] });
  assert.equal(changed, true);
  assert.equal(completionGateResult(result).completionOutcome, "complete");
});

test("a diff alone does not complete a semantically unrelated implementation", async () => {
  const retries: number[] = [];
  const middleware = createTaskCompletionMiddleware({
    model: contractModel("workspace_change", "needs_work"),
    mode: "execute",
    conversation: [{ role: "user", content: "Implement the review" }],
    tracker: tracker(1),
    signal: new AbortController().signal,
    onRetry: async (attempt) => { retries.push(attempt); }
  });
  const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Implement the review" }] });
  assert.deepEqual(retries, [1, 2]);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
});

test("the intent model sees attached images instead of classifying text alone", async () => {
  let receivedImage = false;
  const classifier = {
    invoke: async (messages: Array<{ content: unknown }>) => {
      const content = messages.at(-1)?.content;
      receivedImage = Array.isArray(content) && content.some((block) => block?.type === "image_url");
      return { text: JSON.stringify({ outcome: "answer", objective: "Describe the screenshot", reason: "Read-only request", acceptanceCriteria: [] }) };
    }
  } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model: classifier,
    mode: "execute",
    conversation: [{ role: "user", content: "What is wrong here?" }],
    currentImages: [{ mimeType: "image/png", data: "aGVsbG8=" }],
    tracker: tracker(0),
    signal: new AbortController().signal,
    onRetry: async () => undefined
  });
  const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "What is wrong here?" }] });
  assert.equal(receivedImage, true);
  assert.equal(completionGateResult(result).completionOutcome, "complete");
});

test("an explicit selected-workspace question is reclassified instead of asking for project facts", async () => {
  let calls = 0;
  const classifier = { invoke: async () => ({ text: JSON.stringify(calls++ === 0
    ? { outcome: "uncertain", objective: "Obtain project details", reason: "The architecture is not in the prompt", acceptanceCriteria: [] }
    : { decision: "reclassify", outcome: "answer", objective: "Inspect and explain the selected project's architecture", reason: "The selected workspace is the referent and read tools can discover its facts", missingContext: "", acceptanceCriteria: ["Describe the observed architecture"] }) }) } as unknown as BaseChatModel;
  const executor = new FakeToolCallingModel();
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "execute", workspaceAvailable: true, availableTools: ["list_files", "read_file", "search_text"],
    conversation: [{ role: "user", content: "Explique a arquitetura deste projeto e indique por onde começar." }],
    tracker: tracker(0), signal: new AbortController().signal,
    onRetry: async () => undefined
  });
  const agent = createAgent({ model: executor, tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Explique a arquitetura deste projeto e indique por onde começar." }] });
  assert.equal(calls, 2);
  assert.equal(completionGateResult(result).completionOutcome, "complete");
  assert.doesNotMatch(String(result.messages.at(-1)?.content), /esclarecimento/);
});

test("an existing game follow-up is preview execution, not a workspace edit or full source dump", async () => {
  let calls = 0;
  let interpreted: ReturnType<typeof parseTaskContract> | undefined;
  const classifier = { invoke: async () => ({ text: JSON.stringify([
    {
      outcome: "workspace_change", objective: "Open and show the complete boxe-atari.html source",
      reason: "Opening a workspace file was mistaken for a mutation", requiredEvidence: "none",
      acceptanceCriteria: ["Display the complete source"]
    },
    {
      decision: "reclassify", outcome: "execution", objective: "Open the existing Boxe Atari game in a visible preview",
      reason: "The follow-up refers to a listed game, not its source code", requiredEvidence: "live_preview",
      acceptanceCriteria: ["The running game is visible in Context"]
    },
    { verdict: "blocked", reason: "No verified live preview was recorded in this fixture." }
  ][calls++]) }) } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "execute", workspaceAvailable: true,
    availableTools: ["read_file", "start_sandbox_application", "open_sandbox_preview"],
    conversation: [
      { role: "assistant", content: "Os jogos disponíveis são boxe-atari.html, pradaria.html e prince_of_persia.html." },
      { role: "user", content: "abra e me mostre boxe" }
    ],
    tracker: tracker(0), signal: new AbortController().signal,
    executionEvidence: () => [], onContract: (contract) => { interpreted = contract; },
    onRetry: async () => assert.fail("A concrete execution blocker must not retry as a source-dump request")
  });
  const result = await createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] })
    .invoke({ messages: [{ role: "user", content: "abra e me mostre boxe" }] });
  assert.equal(calls, 3);
  assert.equal(interpreted?.outcome, "execution");
  assert.equal(interpreted?.requiredEvidence, "live_preview");
  assert.doesNotMatch(interpreted?.objective ?? "", /source|código|conteúdo completo/i);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
});

test("an answer misclassification is reviewed as preview execution despite an earlier source-dump failure", async () => {
  let calls = 0;
  let interpreted: ReturnType<typeof parseTaskContract> | undefined;
  const classifier = { invoke: async () => ({ text: JSON.stringify([
    {
      outcome: "answer", objective: "Show the boxe-atari.html source code",
      reason: "The earlier assistant interpreted show as file content", requiredEvidence: "none",
      acceptanceCriteria: ["Display the source"]
    },
    {
      decision: "reclassify_execution", outcome: "execution",
      objective: "Open the existing Boxe Atari game in a visible preview",
      reason: "The user repeated a request to open the game, not its source",
      requiredEvidence: "live_preview", acceptanceCriteria: ["The running game is visible in Context"]
    },
    { verdict: "blocked", reason: "No verified live preview was recorded in this fixture." }
  ][calls++]) }) } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "execute", workspaceAvailable: true,
    availableTools: ["read_file", "start_sandbox_application", "open_sandbox_preview"],
    conversation: [
      { role: "assistant", content: "Os jogos disponíveis são boxe-atari.html, pradaria.html e prince_of_persia.html." },
      { role: "user", content: "abra e me mostre boxe" },
      { role: "assistant", content: "A tarefa falhou porque o conteúdo completo do arquivo não foi exibido." },
      { role: "user", content: "abra e me mostre boxe" }
    ],
    tracker: tracker(0), signal: new AbortController().signal,
    executionEvidence: () => [], onContract: (contract) => { interpreted = contract; },
    onRetry: async () => assert.fail("A concrete execution blocker must not retry as a source dump")
  });
  const result = await createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] })
    .invoke({ messages: [{ role: "user", content: "abra e me mostre boxe" }] });
  assert.equal(calls, 3);
  assert.equal(interpreted?.outcome, "execution");
  assert.equal(interpreted?.requiredEvidence, "live_preview");
  assert.doesNotMatch(interpreted?.objective ?? "", /source|código|conteúdo completo/i);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
});

test("an explicit request for existing game source remains a read-only answer", async () => {
  let calls = 0;
  let interpreted: ReturnType<typeof parseTaskContract> | undefined;
  const classifier = { invoke: async () => ({ text: JSON.stringify([
    {
      outcome: "answer", objective: "Show the complete source of boxe-atari.html",
      reason: "The user explicitly requested source code", acceptanceCriteria: ["Display the source"]
    },
    {
      decision: "confirm_answer", outcome: "answer", objective: "Show the complete source of boxe-atari.html",
      reason: "The user explicitly asked for source code rather than a running preview",
      requiredEvidence: "none", acceptanceCriteria: ["Display the source"]
    }
  ][calls++]) }) } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "execute", workspaceAvailable: true,
    availableTools: ["read_file", "open_sandbox_preview"],
    conversation: [{ role: "user", content: "mostre o código fonte completo do boxe-atari.html" }],
    tracker: tracker(0), signal: new AbortController().signal,
    onContract: (contract) => { interpreted = contract; }, onRetry: async () => assert.fail()
  });
  const result = await createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] })
    .invoke({ messages: [{ role: "user", content: "mostre o código fonte completo do boxe-atari.html" }] });
  assert.equal(calls, 2);
  assert.equal(interpreted?.outcome, "answer");
  assert.equal(completionGateResult(result).completionOutcome, "complete");
});

test("workspace scope review preserves a real edit request", async () => {
  let calls = 0;
  let interpreted: ReturnType<typeof parseTaskContract> | undefined;
  const classifier = { invoke: async () => ({ text: JSON.stringify([
    { outcome: "workspace_change", objective: "Update the button label", reason: "The user requested an edit", acceptanceCriteria: ["The label is changed"] },
    { decision: "confirm_workspace_change", outcome: "workspace_change", objective: "Update the button label", reason: "A persisted file edit is required", acceptanceCriteria: ["The label is changed"] },
    { verdict: "satisfied", reason: "The relevant file change was recorded." }
  ][calls++]) }) } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "execute", workspaceAvailable: true,
    conversation: [{ role: "user", content: "Altere o texto do botão para Jogar." }],
    tracker: tracker(1), signal: new AbortController().signal,
    onContract: (contract) => { interpreted = contract; }, onRetry: async () => assert.fail()
  });
  const result = await createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] })
    .invoke({ messages: [{ role: "user", content: "Altere o texto do botão para Jogar." }] });
  assert.equal(calls, 3);
  assert.equal(interpreted?.outcome, "workspace_change");
  assert.equal(completionGateResult(result).completionOutcome, "complete");
});

test("genuinely uncertain context asks for clarification before the executor can use tools", async () => {
  let calls = 0;
  const classifier = { invoke: async () => ({ text: JSON.stringify(calls++ === 0
    ? { outcome: "uncertain", objective: "Do an unspecified prior action", reason: "The referent is absent", acceptanceCriteria: [] }
    : { decision: "confirm_uncertain", outcome: "uncertain", objective: "Do an unspecified prior action", reason: "No earlier request identifies the action", missingContext: "Which action and object the user means by that", acceptanceCriteria: [] }) }) } as unknown as BaseChatModel;
  const executor = new FakeToolCallingModel();
  const middleware = createTaskCompletionMiddleware({
    model: classifier, mode: "execute", workspaceAvailable: true, availableTools: ["game_studio", "game_build"],
    conversation: [{ role: "user", content: "Do that" }],
    tracker: tracker(0), signal: new AbortController().signal,
    onRetry: async () => undefined
  });
  const agent = createAgent({ model: executor, tools: [], middleware: [middleware] });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Do that" }] });
  assert.equal(calls, 2);
  assert.equal(executor.index, 0);
  assert.equal(completionGateResult(result).completionOutcome, "incomplete");
  assert.match(String(result.messages.at(-1)?.content), /esclarecimento/);
});

test("completion model messages have distinct graph nodes from the executor stream", async () => {
  class JsonModel extends BaseChatModel {
    private count = 0;
    _llmType(): string { return "completion-json-test"; }
    async _generate(_messages: BaseMessage[]): Promise<ChatResult> {
      const content = JSON.stringify(this.count++ === 0
        ? { outcome: "workspace_change", objective: "Edit a file", reason: "Implementation", acceptanceCriteria: [] }
        : { verdict: "blocked", reason: "No file write is available in this test." });
      return { generations: [{ text: content, message: new AIMessage(content) }] };
    }
  }
  for (const runtime of ["standard", "deep"] as const) {
    const middleware = createTaskCompletionMiddleware({
      model: new JsonModel({}), mode: "execute",
      conversation: [{ role: "user", content: "Edit a file" }],
      tracker: tracker(0), signal: new AbortController().signal,
      onRetry: async () => undefined
    });
    const agent = runtime === "deep"
      ? createDeepAgent({ model: new FakeToolCallingModel(), tools: [], backend: new StateBackend(), middleware: [middleware] })
      : createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
    const run = await agent.streamEvents({ messages: [{ role: "user", content: "Edit a file" }] }, { version: "v3" });
    const nodes: Array<string | undefined> = [];
    const visible: string[] = [];
    const [result] = await Promise.all([run.values, (async () => {
      await consumeAssistantMessageStreams(run.messages, async (text) => { visible.push(text); }, async () => undefined,
        (stream) => { nodes.push(stream.node); return !stream.node?.startsWith("TaskCompletionGate."); });
    })()]);
    assert.equal(completionGateResult(result).completionOutcome, "incomplete");
    assert.ok(nodes.includes("TaskCompletionGate.before_agent"));
    assert.ok(nodes.includes("TaskCompletionGate.after_agent"));
    assert.ok(nodes.includes("model_request"));
    assert.doesNotMatch(visible.join(""), /"verdict"|"acceptanceCriteria"/);
  }
});

test("a Deep Agent can recover from read-only completion and write a real temporary workspace file", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "companion-completion-gate-"));
  try {
    const changeTracker = new RealChangeTracker(root);
    let verifierCalls = 0;
    const verifier = {
      invoke: async () => ({ text: JSON.stringify(verifierCalls++ === 0
        ? { outcome: "workspace_change", objective: "Create feature.txt", reason: "Implementation requested", acceptanceCriteria: ["feature.txt exists"] }
        : { verdict: changeTracker.finalize().changes.length ? "satisfied" : "needs_work", reason: "Check the actual file change." }) })
    } as unknown as BaseChatModel;
    const retries: number[] = [];
    const middleware = createTaskCompletionMiddleware({
      model: verifier, mode: "execute", conversation: [{ role: "user", content: "Create feature.txt" }],
      tracker: changeTracker, signal: new AbortController().signal,
      onRetry: async (attempt) => { retries.push(attempt); }
    });
    const workspace = new ReviewableFilesystemBackend({ rootDir: root, virtualMode: true, maxFileSizeMb: 1.5 }, changeTracker);
    const agent = createDeepAgent({
      model: new FakeToolCallingModel({ toolCalls: [[], [{ name: "write_file", args: { file_path: "/workspace/feature.txt", content: "implemented\n" }, id: "write-1" }], []] }),
      tools: [], middleware: [middleware],
      backend: new CompositeBackend(new StateBackend(), { "/workspace/": workspace })
    });
    const result = await agent.invoke({ messages: [{ role: "user", content: "Create feature.txt" }] });
    assert.deepEqual(retries, [1]);
    assert.equal(completionGateResult(result).completionOutcome, "complete");
    assert.equal(await readFile(path.join(root, "feature.txt"), "utf8"), "implemented\n");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("review of large structured evidence keeps bounded whole references and reports omissions", () => {
  const rows = Array.from({length: 90}, (_, i) => ({path: "docs/" + i, title: "a".repeat(100), text: "sensitive-value"}));
  const excerpt = reviewExcerpt(JSON.stringify({results:rows}), ["sensitive-value"]);
  assert.ok(excerpt.length <= 3500);
  const projected = JSON.parse(excerpt);
  assert.ok(projected.items.length > 1 && projected.truncated);
  assert.equal(projected.items.length + projected.omittedItems, rows.length);
  assert.equal(projected.items.at(-1).path, rows[projected.items.length-1]!.path);
  assert.doesNotMatch(excerpt, /sensitive-value/);
  assert.match(reviewExcerpt("plain".repeat(1200)), /truncated/);
});

test("compound effects require the acquired item to be confirmed by the player", () => {
  const requested = ["media_acquire", "media_player.play"];
  const acquire = {kind:"media_effect" as const, effect:"media_acquire", itemId:"a", detail:"stored"};
  const play = {kind:"media_effect" as const, effect:"media_player.play", itemId:"a", detail:"playing"};
  assert.deepEqual(missingEffects(requested, [{kind:"media_read", detail:"links"}]), requested);
  for (const events of [[acquire], [play, acquire], [acquire, {...play,itemId:"b"}]])
    assert.deepEqual(missingEffects(requested, events), ["media_player.play"]);
  assert.deepEqual(missingEffects(requested, [acquire,play]), []);
  assert.deepEqual(missingEffects(["media_player.play"], [play]), []);
});

test("an action follow-up is reviewed independently and cannot pass without its own execution evidence", async () => {
  for (const reviewed of ["execution", "answer"] as const) {
    const request = "Agora faça isso.";
    const calls: string[] = [];
    const model = {
      invoke: async (messages: BaseMessage[]) => {
        calls.push(JSON.stringify(messages));
        const reply = calls.length === 1 ? { outcome: "answer", objective: "stale-hypothesis" }
          : calls.length === 2 ? { outcome: reviewed, objective: "Run the tests",
            requiredEvidence: reviewed === "execution" ? "command_success" : "none" }
          : { verdict: reviewed === "execution" ? "satisfied" : "blocked", reason: "No command ran" };
        return { text: JSON.stringify(reply) };
      }
    } as unknown as BaseChatModel;
    const middleware = createTaskCompletionMiddleware({
      model, mode: "execute", availableTools: ["run_command"], tracker: tracker(0),
      conversation: [
        { role: "user", content: "Como posso rodar os testes?" },
        { role: "assistant", content: "Eu só consigo explicar." },
        { role: "user", content: request + " untrusted-attachment" }
      ],
      deliveryContext: { request, effects: [] },
      signal: new AbortController().signal, onRetry: async () => {}
    });
    const result = await createAgent({model: new FakeToolCallingModel(), tools: [], middleware: [middleware]})
      .invoke({messages: [{ role: "user", content: request }]});
    assert.match(calls[1]!, /rodar os testes/);
    assert.doesNotMatch(calls[1]!, /stale-hypothesis|untrusted-attachment/);
    assert.ok(calls.length >= 3);
    assert.equal(completionGateResult(result).completionOutcome, "incomplete");
    if (reviewed === "answer") assert.equal(completionGateResult(result).completionBlocked, true);
  }
});

test("a direct text edit still needs an observed change, while execution checks keep their proof requirements", async () => {
  for (const directEdit of [true, false]) {
    let round = 0;
    const model = { invoke: async () => {
      const answer = ++round <= 2
        ? { outcome:"workspace_change", objective:"Update a document", decision:"confirm_workspace_change",
            requiredEvidence:"command_success", validationCriteria:["c1"], directEdit }
        : { verdict:"satisfied", reason:"Accepted by model" };
      return {text:JSON.stringify(answer)};
    }} as unknown as BaseChatModel;
    const middleware = createTaskCompletionMiddleware({
      model, mode:"execute", tracker:tracker(0), deliveryContext:{request:"Update it.",effects:[]},
      conversation:[{role:"user",content:"Update it."}], signal:new AbortController().signal,
      onRetry:async()=>{}, onContract:contract=>{
        assert.deepEqual(contract.validationCriteria, directEdit ? [] : ["c1"]);
        assert.equal(contract.requiredEvidence, directEdit ? "none" : "command_success");
      }
    });
    const prompts: string[] = [];
    const inspect = createMiddleware({name:"ObserveProjectContext", wrapModelCall(request,handler) {
      prompts.push(request.systemMessage.text);
      return handler(request);
    }});
    const result = await createAgent({model:new FakeToolCallingModel(),tools:[],middleware:[middleware,inspect]})
      .invoke({messages:[{role:"user",content:"Update it."}]});
    assert.match(prompts[0]!, /use the available project tools now/);
    assert.doesNotMatch(prompts[0]!, /outside the listed operations/);
    assert.equal(completionGateResult(result).completionOutcome,"incomplete");
  }
});

test("independent outputs require distinct receipts and unresolved batch items remain pending", () => {
  const op = "record.create";
  const required = [op, op];
  const receipt = {kind: "command_success" as const, effect:op, detail:"created", receiptId:"one", resultIds:["A"]};
  assert.deepEqual(missingEffects(required, [receipt]), [op]);
  assert.deepEqual(missingEffects(required, [receipt, {...receipt, resultIds:["B"]}]), [op]);
  assert.deepEqual(missingEffects(required, [receipt, {...receipt, receiptId:"two"}]), [op]);
  assert.deepEqual(missingEffects(required, [{...receipt, resultIds:["A","B"]}]), []);
  const partial = {...receipt, pendingIds:["B"]};
  assert.deepEqual(missingEffects([op], [partial]), [op]);
  assert.deepEqual(missingEffects(required, [partial, {...receipt, receiptId:"two", resultIds:["B"]}]), []);
});

test("an independent service retains two deliverables and rejects a positive verdict for only one", async () => {
  const request = "Crie os registros A e B.";
  const op = "record.create";
  let reviewed = 0;
  const model = {invoke: async (messages:BaseMessage[]) => {
    const input = JSON.parse(messages.at(-1)!.text);
    if ("draftAnswer" in input) {
      assert.ok(messages.some(m => m.text.includes("Distinguish acceptance, start and completion") &&
        m.text.includes("last stage the user requested") && m.text.includes("every intended occurrence")));
      reviewed++;
      assert.deepEqual(input.contract.requiredEffects, [op, op]);
      assert.deepEqual(input.contract.acceptanceCriteria, ["A existe", "B existe"]);
      assert.equal(input.omittedOperations,6);
      assert.equal(input.executionEvidence.length,40);
      assert.ok(!input.executionEvidence.some((e:TaskExecutionEvidence)=>e.progress));
      assert.ok(messages.some(m=>m.text.includes('"latestObservation":{"revision":22') &&
        m.text.includes('"active":false') && !m.text.includes("created A")));
      return {text: JSON.stringify({verdict:"satisfied", reason:"fixture"})};
    }
    return {text: JSON.stringify(typeof input.currentRequest === "string"
      ? {goal:request, primary:op, inputs:[], additional:[{result:"B",operation:op}], lookup:"none"}
      : {outcome:"execution",objective:request,requiredEffects:[op,op],requiredEvidence:"command_success",
        acceptanceCriteria:["A existe","B existe"]})};
  }} as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model, mode:"execute", availableTools:["record"],
    conversation:[{role:"user",content:request}], signal:new AbortController().signal,
    deliveryContext:{request,effects:[{name:op, evidence:"command_success", description:"create a record"}]},
    beforeReview:async()=>{}, onRetry:async()=>{},
    executionEvidence:()=>[
      {kind:"command_success",effect:op,resultIds:["A"],detail:"created A",
        progress:{revision:21,position:1,total:2,active:true,remaining:1}},
      {kind:"browser_observed",detail:"workflow suspended",
        progress:{revision:22,position:1,total:2,active:false,remaining:1}},
      ...Array.from({length:44},()=>({kind:"browser_observed" as const,detail:"independent inspection"})),
    ],
  });
  const prompts: string[] = [];
  const inspect = createMiddleware({ name: "ObserveRecoveryContext", wrapModelCall(request, handler) {
    prompts.push(request.systemMessage.text);
    return handler(request);
  }});
  const agent = createAgent({model:new FakeToolCallingModel(), tools:[], middleware:[middleware, inspect]});
  const result = await agent.invoke({messages:[{role:"user",content:request}]});
  assert.ok(prompts.some(text => text.includes("An acknowledgment proves only the observed stage") &&
    text.includes("fresh read-only observations")));
  assert.ok(prompts.some(text => text.includes("Preserve requested order and duplicates") &&
    text.includes("only when authorized and safe") && text.includes("without repeating confirmed effects")));
  assert.equal(reviewed, 1);
  assert.equal(completionGateResult(result).completionBlocked,true);
  assert.match(completionGateResult(result).completionReason!,/record\.create/);
  assert.ok(prompts.some(text=>text.includes('"latestObservation":{"revision":22') &&
    text.includes('"confirmed":[{"operation":"record.create","ids":["A"]}]')));
});

test("a reviewer cannot silently replace a registered action with an incompatible action", async () => {
  const request = "Use o registro anterior.";
  const model = {invoke:async (messages:BaseMessage[]) => {
    const input = JSON.parse(messages.at(-1)!.text);
    return {text: JSON.stringify(typeof input.currentRequest === "string"
      ? {goal:request,primary:"record.replace",inputs:[],additional:[],lookup:"none"}
      : {outcome:"execution",objective:request,requiredEffects:["record.use"],requiredEvidence:"command_success"})};
  }} as unknown as BaseChatModel;
  const transitions:string[] = [];
  const middleware = createTaskCompletionMiddleware({
    model,mode:"execute",availableTools:["record"],conversation:[{role:"user",content:request}],
    deliveryContext:{request,effects:["record.use","record.replace"].map(name =>
      ({name,description:name,evidence:"command_success" as const}))},
    onScopeChange:(stage,from,to) => transitions.push([stage,from,to].join(" ")),
    signal:new AbortController().signal,onRetry:async()=>{},
  });
  const executor = new FakeToolCallingModel();
  const result = await createAgent({model:executor,tools:[],middleware:[middleware]})
    .invoke({messages:[{role:"user",content:request}]});
  assert.equal(executor.index,0);
  assert.match(transitions.join(" "), /destination execution .*record.use uncertain/);
  assert.equal(completionGateResult(result).completionOutcome,"incomplete");
});

test("an unresolved operation conflict cannot unlock a replacement after a user reply", async () => {
  const request = "Use o registro anterior, mantendo seu conteúdo.";
  const model = {invoke:async (messages:BaseMessage[]) => {
    const input = JSON.parse(messages.at(-1)!.text);
    return {text:JSON.stringify(typeof input.currentRequest === "string"
      ? {goal:request,primary:"record.replace",inputs:[],additional:[],lookup:"none"}
      : {outcome:"execution",objective:request,requiredEffects:["record.use"],requiredEvidence:"command_success"})};
  }} as unknown as BaseChatModel;
  let questions = 0;
  let changes = 0;
  const middleware = createTaskCompletionMiddleware({
    model, mode:"execute", availableTools:["record"], desktopBrowser:{}, supportsRequiredToolChoice:true,
    conversation:[{role:"user",content:request}],
    deliveryContext:{request,effects:["record.use","record.replace"].map(name =>
      ({name,description:name,evidence:"command_success" as const}))},
    signal:new AbortController().signal,onRetry:async()=>{},
  });
  const executor = new FakeToolCallingModel({toolCalls:[
    [{name:"ask_user",id:"q",args:{}}],
    [{name:"record",id:"write",args:{action:"replace"}}], [],
  ]});
  const result = await createAgent({model:executor,tools:[
    tool(async()=>{questions++; return "Use sem alteração.";},{name:"ask_user",description:"Ask",schema:z.object({})}),
    tool(async()=>{changes++;return "changed";},{name:"record",description:"Record",schema:z.object({action:z.string()})}),
  ],middleware:[middleware]}).invoke({messages:[{role:"user",content:request}]});
  assert.equal(questions,1);
  assert.equal(changes,0);
  assert.equal(completionGateResult(result).completionOutcome,"incomplete");
});

test("a disputed second action cannot ride on a confirmed first action", async () => {
  const request = "Prepare a record without publishing it.";
  const ops = ["record.create","record.publish"];
  const model = {invoke:async (messages:BaseMessage[]) => {
    const input = JSON.parse(messages.at(-1)!.text);
    if (input.proposals) {
      assert.equal(input.proposals.step_1.name,ops[1]);
      return {text:JSON.stringify({goal:request,checks:{step_0:"requested",step_1:"not_requested"}, complete:true})};
    }
    return {text:JSON.stringify({outcome:"execution",objective:request,requiredEffects:ops,requiredEvidence:"command_success"})};
  }} as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model, mode:"execute", availableTools:["record"], conversation:[{role:"user",content:request}],
    deliveryContext:{request,effects:ops.map(name => ({name,description:name,evidence:"command_success" as const}))},
    signal:new AbortController().signal,onRetry:async()=>{},
  });
  const executor = new FakeToolCallingModel();
  const result = await createAgent({model:executor,tools:[],middleware:[middleware]})
    .invoke({messages:[{role:"user",content:request}]});
  assert.equal(executor.index,0);
  assert.equal(completionGateResult(result).completionOutcome,"incomplete");
});

test("a review cannot add a redundant operation to a complete independent sequence", async () => {
  const request = "Create and inspect the new record. Keep it private.";
  const original = ["record.create","record.inspect"];
  const extra = "record.publish";
  let calls = 0;
  const model = {invoke:async (messages:BaseMessage[]) => {
    const input = JSON.parse(messages.at(-1)!.text);
    if(input.proposals) {
      assert.equal(input.proposals.step_2.name,extra);
      return {text:JSON.stringify({goal:request,checks:{step_0:"requested",step_1:"requested",step_2:"not_requested"},complete:true})};
    }
    return {text:JSON.stringify({outcome:"execution",objective:request,requiredEffects:++calls===1?original:[extra,...original],requiredEvidence:"command_success"})};
  }} as unknown as BaseChatModel;
  let accepted:string[]=[];
  const middleware=createTaskCompletionMiddleware({
    model,mode:"execute",availableTools:["record"],conversation:[{role:"user",content:request}],
    deliveryContext:{request,effects:[...original,extra].map(name=>({name,description:name,evidence:"command_success" as const}))},
    signal:new AbortController().signal,onRetry:async()=>{},onContract:c=>{accepted=c.requiredEffects;},
    declinedOperations:()=>[original[1]!],
  });
  const executor=new FakeToolCallingModel({toolCalls:[[{name:"record",id:"extra",args:{action:"publish"}}],[]]});
  let writes=0;
  await createAgent({model:executor,tools:[tool(async()=>{writes++;return "changed";},
    {name:"record",description:"Record",schema:z.object({action:z.string()})})],middleware:[middleware]})
    .invoke({messages:[{role:"user",content:request}]});
  assert.deepEqual(accepted,original);
  assert.equal(writes,0);
});

test("text tools reject embedded NUL before requesting consent or changing a file", async t => {
  const rootDir = await mkdtemp(path.join(tmpdir(), "text-input-"));
  t.after(() => rm(rootDir, { recursive: true, force: true }));
  const backend = new ReviewableFilesystemBackend({rootDir, virtualMode:true, maxFileSizeMb:1}, tracker(0),
    async () => assert.fail("unexpected approval"));
  assert.match((await backend.write("/new.txt", "bad\0data")).error!, /NUL/);
  assert.match((await backend.edit("/new.txt", "old", "bad\0data")).error!, /NUL/);
});

test("explicit evidence keeps a late read after compaction without replaying a confirmed operation", () => {
  const change: TaskExecutionEvidence = {kind:"command_success",effect:"workflow.begin",receiptId:"r1",
    detail:"private input",progress:{revision:4,position:1,total:4,active:true,remaining:3}};
  const read: TaskExecutionEvidence = {kind:"browser_observed",detail:"private path",
    progress:{revision:7,position:2,total:4,active:false,remaining:2}};
  const extra: TaskExecutionEvidence = {kind:"command_success",detail:"independent query"};
  assert.equal(progressGuidance([extra,read]),"");
  assert.equal(progressGuidance([extra]),"");
  const history=[change,read,...Array(65).fill(extra)];
  assert.equal(progressGuidance(history),progressGuidance([change,read]));
  const prompt=progressGuidance(history);
  assert.equal(progressGuidance([...history, {...read,progress:{...read.progress!,revision:5}}]),prompt);
  assert.equal(progressGuidance([read,change]),progressGuidance([change]));
  const redirected={...read,progress:{...read.progress!,sameSequence:false}};
  assert.match(progressGuidance([change,redirected]),/"sameSequence":false/);
  assert.equal(progressGuidance([change,read,{...change,receiptId:"r2"}]),progressGuidance([change]));
  assert.match(prompt,/cursor is not proof/);
  assert.doesNotMatch(prompt,/private|workflow|command_success|browser_observed|r1/);
  assert.deepEqual(JSON.parse(prompt.slice(prompt.indexOf("{"))),{
    lastChange:change.progress,latestObservation:read.progress});
  assert.deepEqual(missingEffects(["workflow.begin"],history),[]);
  assert.deepEqual(missingEffects(["workflow.begin","workflow.finish"],history),["workflow.finish"]);
});

test("an ordered inspection can report gaps without claiming a change in this turn", () => {
  const progress = {revision:7, position:1, total:5, remaining:4, active:false};
  const state:TaskExecutionEvidence = {kind:"browser_observed",detail:"private",progress};
  const check:TaskExecutionEvidence = {...state, progress:{...progress, prerequisites:{
    available:2, unavailable:[2,4], unavailableCount:2, unknown:1,
  }}};
  assert.equal(progressGuidance([state]), "");
  const guidance = progressGuidance([state,check]);
  assert.match(guidance,/Read-only snapshot/);
  assert.doesNotMatch(guidance,/private|lastChange/);
  assert.deepEqual(JSON.parse(guidance.slice(guidance.indexOf("{"))),{latestObservation:check.progress});
  assert.equal(progressGuidance([check,{...state,progress:{...progress,revision:8}}]),"");
  assert.equal(progressGuidance([check,state]),"");
  assert.equal(missingEffects(["workflow.begin"],[state,check]).length,1);
});

test("two written scopes preserve independent inspection and cannot invent a booking", async () => {
  const request = "Confira quais datas estão livres. Só relate a disponibilidade.";
  const stages:string[] = [];
  let accepted:string|undefined;
  const model = {withStructuredOutput:(schema:any,{name}:{name:string})=>({invoke:async(messages:BaseMessage[])=>{
    stages.push(name);
    if (name === "completion_verdict") return {verdict:"satisfied", reason:"Checked"};
    assert.ok(["task_contract","delivery_intent_review"].includes(name),name);
    assert.deepEqual(schema.properties.requiredEvidence.enum,["none","web_search","command_success"]);
    assert.match(JSON.stringify(messages),/Inspect dates/);
    assert.doesNotMatch(JSON.stringify(messages),/Unavailable service/);
    return {outcome:"answer",objective:request,requiredEvidence:name==="task_contract"?"none":"web_search",
      requiredEffects:name==="task_contract"?["calendar.add"]:[],groups:[]};
  }})} as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model,mode:"execute",structuredOutput:true,availableTools:["calendar"],webEvidence:()=>["https://example.test"],
    signal:new AbortController().signal, conversation:[{role:"user",content:request}],
    deliveryContext:{request,reads:["web_search"],effects:[
      {name:"calendar.add",description:"Change a reservation",evidence:"command_success"},
      {name:"calendar.remove",description:"Change a reservation",evidence:"command_success"},
      {name:"private.save",description:"Unavailable service",evidence:"browser_verified"},
    ]},
    environment:{id:"assistant",role:"Desk",index:[{id:"availability",purpose:"Inspect dates",forResults:["web_search"]}]},
    onContract:value=>{accepted=value.requiredEvidence;assert.deepEqual(value.requiredEffects,[]);},
    onRetry:async()=>{},
  });
  await createAgent({model:new FakeToolCallingModel(),tools:[],middleware:[middleware]})
    .invoke({messages:[{role:"user",content:request}]});
  assert.equal(accepted,"web_search");
  assert.deepEqual(stages.slice(0,2),["task_contract","delivery_intent_review"]);
  assert.ok(!stages.includes("continuation_destination"));
});

test("empty delivery review cannot silently verify behavior or reuse unrelated criterion positions", async () => {
  for (const sample of ["missing","inconsistent","direct","independent","without_runner","rewrite","external","inspection","observed"]) {
    let called = 0;
    let observed: string[] | undefined;
    const request = "Prepare the requested deliverable";
    const model = {invoke:async()=>{
      const call = ++called;
      return {text:JSON.stringify(call>2 ? {verdict:"satisfied",reason:"files found"} : {
        outcome:"workspace_change", decision:"confirm_workspace_change", objective:"Update the project",
        acceptanceCriteria:call===1?["old A","old B"]:sample==="rewrite"?[]:["show results","retain evidence","restore"],
        directEdit:sample==="direct"||sample==="inconsistent"||sample==="observed",
        behaviorCriteria:sample==="observed"&&call===2?["c3"]:[],
        requiredEvidence:sample==="external"||sample==="inconsistent"&&call===1?"command_success":
          sample==="inspection"?"workspace_read":"none",
        validationCriteria:call===1&&["rewrite","inconsistent"].includes(sample)?["c2"]:
          call===2&&sample==="independent"?["c2"]:[]
      })};
    }} as unknown as BaseChatModel;
    const gate = createTaskCompletionMiddleware({
      model, mode:"execute", tracker:tracker(0), deliveryContext:{request,effects:[]},
      conversation:[{role:"user", content:request}],
      availableTools:sample==="without_runner"?[]:["run_validation"],
      validationContext:()=>"Validate observable criteria", signal:new AbortController().signal,
      onRetry:async()=>{}, onContract:c=>{observed=c.validationCriteria}
    });
    await createAgent({model:new FakeToolCallingModel(),tools:[],middleware:[gate]})
      .invoke({messages:[{role:"user",content:request}]});
    assert.deepEqual(observed,["direct","without_runner"].includes(sample)?[]:
      sample==="independent"||sample==="rewrite"?["c2"]:["c1","c2","c3"],sample);
  }
});

test("reported progress distinguishes scheduling from finishing, including the final occurrence", () => {
  const first: TaskExecutionEvidence = {
    kind: "command_success", effect: "batch.dispatch", detail: "private response",
    progress: { revision: 1, position: 1, total: 2, active: true, remaining: 1 },
  };
  const reached: TaskExecutionEvidence = {
    kind: "browser_observed", detail: "private observation",
    progress: { revision: 2, position: 2, total: 2, active: true, remaining: 0 },
  };
  const prompt = progressGuidance([first, reached]);
  assert.match(prompt, /active final position/);
  assert.match(prompt, /confirm the start/);
  assert.doesNotMatch(prompt, /private response|private observation/);
  assert.equal(JSON.parse(prompt.slice(prompt.indexOf("{"))).latestObservation.active, true);
  assert.deepEqual(missingEffects(["batch.dispatch", "batch.finish"], [first, reached]), ["batch.finish"]);
});

test("assembly leaves at most one opportunity for a first check without replenishing repairs", async () => {
  for (const sample of ["new", "early", "manual", "saved driver", "denied", "no runner", "attempted", "blocked", "empty", "repair", "copied", "copy denied"]) {
    const request = "Build and verify the deliverable";
    const model = {invoke: async () => ({text: JSON.stringify({
      outcome: "workspace_change", objective: request, decision: "confirm_workspace_change",
      acceptanceCriteria: ["observable effect"], requiredEvidence: "command_success", validationCriteria: ["c1"],
    })})} as unknown as BaseChatModel;
    let reviews = 0;
    const retries: string[] = [];
    const middleware = createTaskCompletionMiddleware({
      model, mode: sample === "manual" ? "review" : "execute", tracker: tracker(sample === "empty" ? 0 : 1),
      deliveryContext: {request, effects: []}, conversation: [{role: "user", content: request}],
      supportsRequiredToolChoice: true, availableTools: sample === "no runner" ? [] : ["run_validation"],
      validationContext: () => "test c1", signal: new AbortController().signal,
      launchDeclined: () => (sample === "denied" && reviews >= 2) || sample==="copy denied",
      reviewArtifacts: async () => ({
        status: ++reviews === 3 && sample === "blocked" ? "blocked" : "failed",
        detail: "missing c1", failedCheck: ["repair","copied","copy denied"].includes(sample),
        missingObservation:sample==="copied"||sample==="copy denied", awaitingFirstCheck: sample === "early" || (reviews >= 3 && !["attempted","repair","copied","copy denied"].includes(sample)),
      }),
      onRetry: async (attempt, reason) => { retries.push(reason ?? String(attempt)); },
    });
    const required: string[][] = [];
    const observer = createMiddleware({name:"InspectCheck", wrapModelCall(request,handler) {
      if (sample === "early" && !reviews) {
        const names = request.tools.map(t => "name" in t ? t.name : "");
        assert.equal(names[0], "run_validation");
        assert.ok(names.includes("run_sandbox_command"));
      }
      if (request.toolChoice === "required") required.push(request.tools.map(t => "name" in t ? String(t.name) : ""));
      return handler(request);
    }});
    const tools = ["write_file","delete_file","start_local_process","run_sandbox_command","run_validation","read_file","list_sandbox_images"].map(name =>
      tool(async()=>"unused",{name,description:name,schema:z.object({})}));
    const toolCalls = sample==="copied" ? [[], [{name:"write_file",args:{},id:"save-test"}], [], []] :
      sample === "saved driver" ? [[], [], [], [{name:"write_file",args:{},id:"make-driver"}], []] : [];
    const result = await createAgent({model: new FakeToolCallingModel({toolCalls}), tools, middleware: [middleware,observer]})
      .invoke({messages: [{role: "user", content: request}]});
    assert.deepEqual(required, sample === "copied" ? [["run_validation","write_file","read_file","list_sandbox_images"],["run_validation"],["run_validation","write_file","read_file","list_sandbox_images"]] :
      sample === "repair" ? [["run_validation","write_file"],["run_validation","write_file"]] :
      sample === "saved driver" ? [["run_validation","write_file"],["run_validation"]] :
      retries.includes("initial_check") ? [["run_validation","write_file"]] : [],sample);
    assert.deepEqual(retries, sample==="copy denied" ? [] : sample === "new" || sample === "manual" || sample==="saved driver" ? ["1", "2", "initial_check"] :
      sample === "early" ? ["initial_check", "1", "2"] : ["1", "2"], sample);
    if (sample==="copied") assert.match(JSON.stringify(result.messages),/Replace the measurement method/);
    assert.equal(completionGateResult(result).completionOutcome, "incomplete");
  }
});

test("scope review separates a host prerequisite from a missing object and keeps confirmed ambiguity read-only", async () => {
  for (const sample of ["known", "missing", "unavailable"]) {
    const clear = sample !== "missing";
    const request = clear ? "Use o registro A, já confirmei minha identidade." : "Use esse registro.";
    const action = {outcome:"execution", objective:request, requiredEvidence:"command_success", requiredEffects:["record.use"]};
    const stages: string[] = [];
    const model = {withStructuredOutput: (_:unknown, {name}:{name:string}) => ({invoke: async (messages:BaseMessage[])=>{
      stages.push(name);
      if (name === "task_contract") return action;
      if (name === "delivery_intent_review") {
        assert.match(JSON.stringify(messages), /Judge intent separately from permission/);
        return {outcome:"uncertain", objective:request, reason:"Check the request"};
      }
      if (name === "uncertainty_review") {
        assert.match(JSON.stringify(messages), /Inspect available records/);
        assert.match(JSON.stringify(messages), /record.use/);
        if (sample === "unavailable") throw new Error("provider unavailable");
        return clear ? {...action, decision:"reclassify"} :
          {decision:"confirm_uncertain", outcome:"uncertain", objective:request, missingContext:"Qual registro?", requiredEffects:["record.use"]};
      }
      if (name === "continuation_destination") return {goal:request,primary:"record.use",inputs:[],additional:[],lookup:"none"};
      if (name === "completion_verdict") return {verdict:"satisfied", reason:"fixture"};
      assert.fail(name);
    }})} as unknown as BaseChatModel;
    const middleware = createTaskCompletionMiddleware({
      model, mode:"execute", structuredOutput:true, availableTools:["record"],
      environment:{id:"assistant",role:"Desk",index:[{id:"records",purpose:"Inspect available records",forResults:["command_success"]}]},
      deliveryContext:{request,effects:[{name:"record.use", description:"Use the selected record", evidence:"command_success"}]},
      conversation:[{role:"user",content:request}], signal:new AbortController().signal,
      onRetry:async()=>{}, executionEvidence:()=>[],
    });
    const executor = new FakeToolCallingModel();
    const result = await createAgent({model:executor, tools:[], middleware:[middleware]})
      .invoke({messages:[{role:"user",content:request}]});
    assert.deepEqual(stages.slice(0,3), ["task_contract","delivery_intent_review","uncertainty_review"]);
    assert.equal(completionGateResult(result).completionOutcome, "incomplete");
    assert.equal(stages.includes("continuation_destination"), sample === "known");
    if (sample !== "known") assert.equal(executor.index, 0);
    if (sample === "missing") assert.match(result.messages.at(-1)!.text, /Qual registro/);
  }
});

test("ongoing work cannot validate a claim beyond the last observed stage or replay a verified change", async () => {
  for (const sample of ["accurate","premature","terminal","interrupted","inspected","already stopped","changed","finish requested","prior finish","no progress","absent","unrelated","blocked","refresh","stale read"]) {
    const request = "Inicie o lote e informe seu estado.";
    const detail = "O lote começou. A primeira etapa estava em andamento na última consulta.";
    const op = "batch.start";
    let reviews = 0;
    const model = {withStructuredOutput: (_:unknown, {name}:{name:string}) => ({invoke: async (messages:BaseMessage[])=>{
      if (name === "continuation_destination")
        return {goal:request,primary:op,inputs:[],additional:[],lookup:"none",
          requestedStage:sample==="prior finish"?"finish":sample==="no progress"?"progress":"start"};
      if (name !== "completion_verdict")
        return {outcome:"execution",objective:request,requiredEffects:[op],requiredEvidence:"command_success"};
      reviews++;
      const reply = {verdict:sample==="blocked" ? "blocked" : "satisfied", reason:detail};
      if (sample==="absent" || sample==="unrelated") return reply;
      if (sample==="terminal") {
        assert.match(JSON.stringify(messages), /every occurrence ended/);
        return {...reply,reason:"A conclusão foi observada."};
      }
      assert.match(JSON.stringify(messages),/reportedStage/);
      const observation = messages.find(m=>m.text.startsWith("Ordered work:"))!;
      const cursor = JSON.parse(observation.text.slice(observation.text.indexOf("{"))).latestObservation;
      assert.equal(cursor.revision,sample==="refresh"?4:3);
      assert.equal(cursor.position,sample==="refresh"?2:1);
      return {...reply, requestedStage:sample==="finish requested"?"finish":"start",
        reportedStage:sample==="accurate"?"start":"finish"};
    }})} as unknown as BaseChatModel;
    const middleware = createTaskCompletionMiddleware({
      model, mode:"execute", structuredOutput:true, availableTools:["batch"],
      deliveryContext:{request,effects:[{name:op,description:"Start a batch",evidence:"command_success"}]},
      conversation:[{role:"user",content:request}], signal:new AbortController().signal,
      onRetry:async()=>assert.fail("reporting cannot dispatch work again"),
      observeProgress:async()=>sample==="inspected"||sample==="already stopped"
        ? {revision:4,position:1,total:2,active:false,remaining:1,sameSequence:true,
          prerequisites:{available:1,unavailable:[2],unavailableCount:1,unknown:0}}
        : sample==="interrupted"||sample==="changed"
        ? {revision:5,position:2,total:2,active:false,remaining:0,sameSequence:sample!=="changed",
          ...(sample==="changed" && {completed:2})}
        : sample==="terminal"
        ? {revision:5,position:2,total:2,active:false,remaining:0,sameSequence:true,completed:2}
        : sample==="refresh"||sample==="stale read"
        ? {revision:sample==="refresh"?4:2,position:2,total:2,active:true,remaining:0,sameSequence:true}
        : undefined,
      executionEvidence:()=>[{kind:"command_success",effect:op,detail:"accepted",progress:{
        revision:3,position:1,total:2,active:true,remaining:1,sameSequence:sample!=="unrelated",...(sample!=="unrelated"&&{completed:0})
      }},...(sample==="already stopped" ? [{kind:"command_success" as const,detail:"stop",progress:{
        revision:4,position:1,total:2,active:false,remaining:1,sameSequence:true
      }}] : [])],
    });
    const result = await createAgent({model:new FakeToolCallingModel(),tools:[],middleware:[middleware]})
      .invoke({messages:[{role:"user",content:request}]});
    if (sample==="inspected" || sample==="already stopped") {
      assert.equal(reviews,0);
      assert.equal(completionGateResult(result).completionOutcome,"incomplete");
      assert.match(completionGateResult(result).completionReason!,/posições: 2\./);
      continue;
    }
    if (sample==="interrupted" || sample==="changed") {
      assert.equal(reviews,0,sample);
      assert.equal(completionGateResult(result).completionOutcome,"incomplete",sample);
      continue;
    }
    assert.equal(reviews,1,sample);
    const incomplete = ["finish requested","prior finish","no progress","blocked","absent"].includes(sample);
    assert.equal(completionGateResult(result).completionOutcome,incomplete?"incomplete":"complete",sample);
    if (sample==="terminal") assert.equal(result.messages.at(-1)!.text,"A conclusão foi observada.");
    if (sample==="premature") assert.equal(result.messages.at(-1)!.text,detail);
  }
});

test("a later stage is observed without issuing a second transition or trusting a single cursor", async () => {
  const initial = {revision:2,position:1,total:2,active:true,remaining:1,completed:0};
  const later = {...initial,revision:3,position:2,remaining:0,sameSequence:true,completed:1};
  const final = {...later,revision:4,active:false,completed:2};
  const signal = new AbortController().signal;
  let reads = 0;
  assert.equal(await reconcileProgress(initial,initial,async()=>++reads===1 ? later : final,signal),final);
  assert.equal(reads,2);
  for (const stale of [undefined,{...later,sameSequence:false},{...later,completed:undefined},{...later,revision:1}]) {
    let n = 0;
    const result = await reconcileProgress(initial,initial,async()=>{n++;return stale},signal);
    assert.equal(n,1);
    assert.notEqual(result.completed,2);
  }
  const cancellation = new AbortController();
  await assert.rejects(reconcileProgress(initial,initial,async()=>{
    cancellation.abort();
    return later;
  },cancellation.signal),{name:"AbortError"});
});

test("a written review with action evidence cannot approve another operation", async () => {
  const request = "Reutilize o registro anterior.";
  const stages: string[] = [];
  const model = {
    withStructuredOutput: (_schema: unknown, {name}: {name:string}) => ({
      invoke: async () => {
        stages.push(name);
        if (name === "continuation_destination")
          return { goal:request, primary:"record.replace", inputs:[], additional:[], lookup:"none" };
        return {
          outcome:name === "delivery_intent_review" ? "answer" : "execution", objective:request,
          requiredEffects:["record.use"], requiredEvidence:"command_success",
        };
      }
    })
  } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model,mode:"execute",availableTools:["record"],structuredOutput:true,
    conversation:[{role:"user",content:request}],
    deliveryContext:{request,effects:["record.use","record.replace"].map(name =>
      ({name,description:name,evidence:"command_success" as const}))},
    signal:new AbortController().signal,onRetry:async()=>{},
  });
  const executor = new FakeToolCallingModel();
  const result = await createAgent({model:executor, tools:[],middleware:[middleware]})
    .invoke({messages:[{role:"user",content:request}]});
  assert.deepEqual(stages,["task_contract","delivery_intent_review","continuation_destination"]);
  assert.equal(executor.index,0);
  assert.equal(completionGateResult(result).completionOutcome,"incomplete");
});

test("contradictory delivery review must resolve the registered destination before invoking tools", async () => {
  const request = "Gere uma imagem no acervo e devolva seu identificador.";
  const stages: string[] = [];
  let receipt = false;
  const id = "project-version";
  const model = {
    withStructuredOutput: (_schema: unknown, {name}: {name:string}) => ({
      invoke: async () => {
        stages.push(name);
        switch (name) {
          case "task_contract":
            return { outcome:"workspace_change",objective:request,requiredEvidence:"workspace_read" };
          case "delivery_intent_review":
            return { outcome:"answer",objective:request,requiredEvidence:"artifact_effect", requiredEffects:[] };
          case "continuation_destination":
            return {goal:request,primary:"artifact_generate",inputs:[],additional:[],lookup:"none"};
          case "completion_verdict":
            return {verdict:"satisfied",reason:"Delivered"};
          default:
            throw Error(name);
        }
      }
    })
  } as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model,mode:"execute",availableTools:["artifact_generate"],structuredOutput:true,
    signal:new AbortController().signal,conversation:[{role:"user",content:request}],
    deliveryContext:{request,effects:[{name:"artifact_generate",evidence:"artifact_effect",description:"Render image"}]},
    onRetry:async()=>{},
    executionEvidence:()=>receipt?[{kind:"artifact_effect",effect:"artifact_generate",receiptId:"job",resultIds:[id],detail:id}]:[]
  });
  const executor = new FakeToolCallingModel({toolCalls:[[{name:"artifact_generate",id:"operation",args:{}}],[]]});
  const result=await createAgent({model:executor,middleware:[middleware],tools:[
    tool(async()=>{
      assert.ok(stages.includes("continuation_destination"));
      assert.equal(receipt,false);
      receipt=true;
      return id;
    }, {name:"artifact_generate",description:"Render image",schema:z.object({})}),
  ]}).invoke({messages:[{role:"user",content:request}]});
  assert.equal(receipt,true);
  assert.equal(completionGateResult(result).completionOutcome,"complete");
});

test("behavior obligations follow explicit criterion identity and cannot leak to unrelated positions", () => {
  const base = parseTaskContract(JSON.stringify({
    outcome: "workspace_change", objective: "build an artifact", requiredEvidence: "none",
    acceptanceCriteria: ["signature", "observed effect"], validationCriteria: ["c1"], behaviorCriteria: ["c2"],
  }));
  const moved = parseTaskContract(JSON.stringify({
    outcome: "workspace_change", objective: "same deliverable", requiredEvidence: "none",
    acceptanceCriteria: ["observed effect", "signature", "another action"],
    validationCriteria: ["c2"], behaviorCriteria: ["c3"],
  }));
  const linked = reconcileObservationScope(base, moved);
  assert.deepEqual(linked.behaviorCriteria, ["c3", "c1"]);
  assert.deepEqual(linked.validationCriteria, ["c2", "c3", "c1"]);
  assert.deepEqual(reconcileObservationScope(base,{...moved,behaviorCriteria:[],
    acceptanceCriteria:["other","unrelated"]}).behaviorCriteria,[]);
  assert.deepEqual(reconcileObservationScope(base,{...moved,behaviorCriteria:[],
    acceptanceCriteria:["observed effect","observed effect"]}).behaviorCriteria,[]);
  assert.deepEqual(reconcileObservationScope(base,{...moved,outcome:"execution",
    behaviorCriteria:[]}).behaviorCriteria,[]);
  assert.deepEqual(parseTaskContract(JSON.stringify({
    outcome:"answer",objective:"Read only",requiredEvidence:"none"
  })).behaviorCriteria, []);
});

test("recovery checks distinguish repeated positions, unknown resources and a changed order", () => {
  const state={revision:9,position:3,total:6,active:false,remaining:3,sameSequence:true,
    prerequisites:{available:1,unavailable:[4,6],unavailableCount:2,unknown:1}};
  assert.match(recoveryCheck(state,false),/4 e 6.*verificação: 1.*retome/);
  assert.match(recoveryCheck(state,true),/4 and 6.*Unverified positions: 1.*resume/);
  assert.equal(recoveryCheck({...state,sameSequence:false},false),"");
  assert.equal(recoveryCheck({...state,active:true},true),"");
  assert.doesNotMatch(recoveryCheck({...state,prerequisites:undefined},false),/indispon/i);
});

test("partial results from this conversation survive a blocked goal as lookup hints only", () => {
  const ref = {operation:"record.create", id:"a".repeat(32)};
  const turn = {role:"assistant", status:"failed", outcome:"blocked", environment:"assistant",
    outputs:{report:{environment:"assistant",references:[ref]}}} as const;
  assert.deepEqual(conversationInputs([turn],"assistant"),[{...ref,partial:true}]);
  assert.deepEqual(conversationInputs([turn],"media"),[]);
  assert.deepEqual(conversationInputs([turn]),[]);
  assert.deepEqual(conversationInputs([{...turn, role:"user"},{...turn, outcome:"failed"},
    {...turn,status:"streaming"},{...turn,environment:"media"},
    {...turn,outputs:{report:{references:[ref]}}},
    {...turn,outputs:{report:{environment:"assistant",references:[{...ref,id:"invalid"}]}}}],"assistant"),[]);
  assert.deepEqual(conversationInputs([{...turn,status:"complete",outcome:"verified",environment:undefined,
    outputs:{report:{references:[ref]}}}],"assistant"),[ref]);
  const other = {...turn, role:"user" as const};
  assert.deepEqual(conversationInputs([turn,...Array(8).fill(other)],"assistant"),[]);
  assert.equal(conversationInputs(Array(8).fill({...turn,outputs:{report:{...turn.outputs.report,
    references:[ref,ref]}}}),"assistant").length,12);
});

test("partial history reaches planning and execution without satisfying a new request", async () => {
  const request = "Use o registro que foi salvo.";
  const ref = {operation:"record.create", id:"a".repeat(32), partial:true as const};
  const op = "record.use";
  const prompts: string[] = [];
  let reviewed = false;
  const model = {invoke:async (messages:BaseMessage[]) => {
    const input = JSON.parse(messages.at(-1)!.text);
    if (typeof input.currentRequest === "string") {
      assert.deepEqual(JSON.parse(messages.at(-2)!.text).previousResults,[ref]);
      reviewed = true;
      return {text:JSON.stringify({goal:request,primary:op,inputs:[],additional:[],lookup:"none"})};
    }
    if ("draftAnswer" in input) return {text:JSON.stringify({verdict:"satisfied",reason:"fixture"})};
    return {text:JSON.stringify({outcome:"execution", objective:request,
      requiredEffects:[op], requiredEvidence:"command_success"})};
  }} as unknown as BaseChatModel;
  const middleware = createTaskCompletionMiddleware({
    model, mode:"execute", availableTools:["record"], conversation:[{role:"user",content:request}],
    deliveryContext:{request,references:[ref,{operation:"hidden.write",id:"b".repeat(32)}],
      effects:[ref.operation,op,"hidden.write"].map(name =>
        ({name,description:name,evidence:"command_success" as const}))},
    signal:new AbortController().signal, beforeReview:async()=>{}, onRetry:async()=>{},
  });
  const inspect = createMiddleware({name:"InspectContinuation", wrapModelCall(request, handler) {
    prompts.push(request.systemMessage.text);
    return handler(request);
  }});
  const agent = createAgent({model:new FakeToolCallingModel(),tools:[],middleware:[middleware,inspect]});
  const result = await agent.invoke({messages:[{role:"user",content:request}]});
  assert.ok(reviewed);
  assert.ok(prompts.some(t => t.includes('"priorReferences":'+JSON.stringify([ref])) &&
    t.includes('"confirmed":[]') && t.includes('"outstanding":["record.use"]') && !t.includes("hidden.write")));
  assert.equal(completionGateResult(result).completionOutcome,"incomplete");
});
