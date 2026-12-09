import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { ChatOpenAICompletions } from "@langchain/openai";
import { createAgent, FakeToolCallingModel } from "langchain";
import { consumeAssistantMessageStreams } from "../packages/agent-core/src/assistant-stream";
import { createTaskCompletionMiddleware, completionGateResult } from "../packages/agent-core/src/task-completion";
import type { ChangeTracker } from "../packages/adapter-workspace/src/change-tracker";

test("schema-constrained classification and review stay on Chat Completions and cannot invent completion evidence", async () => {
  const requests: { method?: string; url?: string; body: Record<string, unknown> }[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.setEncoding("utf8"); request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      const parsed = JSON.parse(body) as Record<string, unknown>;
      requests.push({ method: request.method, url: request.url, body: parsed });
      const name = (parsed.response_format as { json_schema?: { name?: string } })?.json_schema?.name;
      const contract = { objective: "Implement the requested change", reason: "The user asked for a change",
        requiredEvidence: "none", acceptanceCriteria: ["The relevant file changes"] };
      const result = name === "task_contract"
        ? { ...contract, outcome: "uncertain", target: null }
        : name === "uncertainty_review"
          ? { ...contract, decision: "reclassify", outcome: "workspace_change", missingContext: "", target: "src/main.ts" }
          : { verdict: "satisfied", reason: "The provider claims that the work is complete" };
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ id: "fixture", object: "chat.completion", created: 1, model: "fixture",
        choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(result) }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const verifier = new ChatOpenAICompletions({ model: "fixture", apiKey: "read-only-fixture", maxRetries: 0, streaming: false, disableStreaming: true,
      configuration: { baseURL: `http://127.0.0.1:${address.port}/v1` } });
    const middleware = createTaskCompletionMiddleware({ model: verifier, structuredOutput: true, mode: "execute",
      conversation: [{ role: "user", content: "Implement the requested change" }],
      tracker: { finalize: () => ({ changes: [], omitted: 0 }) } as unknown as ChangeTracker,
      signal: AbortSignal.timeout(10_000), onRetry: async () => {} });
    const agent = createAgent({ model: new FakeToolCallingModel(), tools: [], middleware: [middleware] });
    const run = await agent.streamEvents({ messages: [{ role: "user", content: "Implement the requested change" }] }, { version: "v3" });
    const visible: string[] = [];
    const [state] = await Promise.all([run.values, consumeAssistantMessageStreams(run.messages, async (text) => { visible.push(text); }, async () => {})]);
    assert.equal(completionGateResult(state).completionOutcome, "incomplete");
    assert.ok(requests.length >= 2);
    const schemaNames: string[] = [];
    for (const request of requests) {
      assert.equal(request.method, "POST"); assert.equal(request.url, "/v1/chat/completions");
      const format = request.body.response_format as { type: string; json_schema: {
        name: string; strict: boolean; schema: { properties: Record<string, { $ref?: string }>;
          $defs?: Record<string, unknown>; required: string[]; additionalProperties: boolean };
      } };
      assert.equal(format.type, "json_schema");
      schemaNames.push(format.json_schema.name);
      const { strict, schema } = format.json_schema;
      assert.equal(strict, true);
      assert.equal(schema.additionalProperties, false);
      assert.deepEqual([...schema.required].sort(), Object.keys(schema.properties).sort(), format.json_schema.name);
      for (const field of Object.values(schema.properties)) assert.equal(Object.hasOwn(field as object, "default"), false);
      if (["task_contract", "uncertainty_review"].includes(format.json_schema.name)) {
        const target = schema.properties.target!;
        assert.match(JSON.stringify(target.$ref ? schema.$defs?.[target.$ref.split("/").at(-1)!] : target), /"null"/);
      }
    }
    assert.deepEqual(schemaNames.slice(0, 2), ["task_contract", "uncertainty_review"]);
    assert.equal((state as { taskContract?: { target: string } }).taskContract?.target, "src/main.ts");
    assert.doesNotMatch(visible.join(""), /acceptanceCriteria|provider claims|\"outcome\"/);
  } finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
});
