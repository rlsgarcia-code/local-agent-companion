import assert from "node:assert/strict";
import test from "node:test";
import { createAgent, createMiddleware, FakeToolCallingModel, tool } from "langchain";
import { createDeepAgent } from "deepagents";
import { z } from "zod";
import {
  capabilityCatalog,
  discovery,
  discoveryName,
  type Group,
} from "../packages/agent-core/src/capability-discovery";
import { environmentGroups, delegatePolicy, libraryAccess } from "../packages/agent-core/src/environment-profiles";
import { executionContract } from "../packages/agent-core/src/task-completion";
import { gameAgentSchemas } from "../packages/contracts/src/game-agent";
import { mediaTools } from "../packages/contracts/src/home";

const groups: Group[] = [
  { id: "inspect", purpose: "Inspect availability", tools: ["dates"] },
  { id: "book", purpose: "Reserve a slot", tools: ["reserve"], requires: ["inspect"] },
  { id: "amend", purpose: "Change reservation", tools: ["move"], requires: ["inspect"] },
];
test("catalog rejects duplicate or cyclic authority and excludes missing dependencies", () => {
  assert.throws(() => capabilityCatalog([...groups, groups[0]!], new Set()));
  assert.throws(() => capabilityCatalog([{ ...groups[0]!, requires: ["book"] }, ...groups.slice(1)], new Set()));
  assert.throws(() => capabilityCatalog([...groups, { id: "copy", purpose: "", tools: ["dates"] }], new Set()));
  assert.deepEqual(capabilityCatalog(groups, new Set(["reserve"])).index, []);
  const catalog = capabilityCatalog(groups, new Set(["reserve", "dates", "move", "unregistered"]));
  const selected = catalog.active({ groups: ["book", "unknown"] }, []);
  assert.equal(catalog.allows("dates", selected), true);
  assert.equal(catalog.allows("move", selected), false);
  assert.equal(catalog.allows("unregistered", selected), false);
});

test("all installed domain tools are mapped and the assistant starts without media schemas", () => {
  const installed = [...Object.keys(gameAgentSchemas), ...Object.keys(mediaTools)];
  for (const id of ["assistant", "game-design", "media"] as const) {
    const catalog = capabilityCatalog(
      environmentGroups(id, "library"),
      new Set([...installed, "read_file", "write_file"]),
    );
    const all = catalog.active({}, Array.from(catalog.ids));
    for (const name of installed) assert.ok(catalog.allows(name, all), name);
    assert.equal(catalog.allows("media_search", catalog.active({}, [])), id === "media");
    assert.equal(catalog.allows("write_file", catalog.active({}, [])), false);
  }
});

test("cross-environment lookup cannot activate library mutations, even through discovery", () => {
  for (const id of ["assistant", "game-design", "media"] as const)
    for (const mode of ["plan", "review", "execute"]) {
      const access = libraryAccess(id, mode);
      const registry = capabilityCatalog(environmentGroups(id, ""), new Set(access.names));
      const selected = registry.active({ groups: ["manage"] }, ["manage", "library"]);
      assert.ok(registry.allows("media_search", selected));
      assert.equal(registry.allows("media_update", selected), id === "media" && mode !== "plan");
      assert.equal(access.readOnly, id !== "media" || mode === "plan");
    }
  assert.deepEqual(libraryAccess(undefined, "review").names, Object.keys(mediaTools));
});

for (const runtime of ["standard", "deep"])
  test(runtime + " selects groups at boundaries and rejects a sibling effect", async () => {
    const performed: string[] = [],
      visible: string[][] = [];
    const registry = capabilityCatalog(groups, new Set(["dates", "reserve", "move"]));
    const { control, middleware } = discovery(registry, {
      observe: (n) => {
        if (n.length) visible.push(n);
      },
      announce: () => {},
    });
    const tools = ["dates", "reserve", "move"].map((name) =>
      tool(
        async () => {
          performed.push(name);
          return "ok";
        },
        { name, schema: z.object({}), description: name },
      ),
    );
    const model = new FakeToolCallingModel({
      toolCalls: [
        [{ name: "dates", id: "query", args: {} }],
        [
          { name: discoveryName, id: "first", args: { groups: ["book"], purpose: "Select a reservation" } },
          { name: "reserve", id: "early", args: {} },
        ],
        [{ name: "reserve", id: "accepted", args: {} }],
        [{ name: discoveryName, id: "second", args: { groups: ["amend"], purpose: "Alterar a data" } }],
        [{ name: "move", id: "revised", args: {} }],
        [{ name: "dates", id: "verify", args: {} }],
        [],
      ],
    });
    const semantic = createMiddleware({
      name: "Contract",
      stateSchema: z.object({ taskContract: executionContract.optional() }),
      beforeAgent: () => ({
        taskContract: executionContract.parse({
          outcome: "execution",
          objective: "Reservar",
          reason: "Test",
          requiredEvidence: "none",
          groups: ["inspect"],
        }),
      }),
    });
    const options = { model, tools: [control, ...tools], middleware: [semantic, middleware] };
    const graph = runtime === "deep" ? createDeepAgent(options) : createAgent(options);
    await graph.invoke({ messages: [{ role: "user", content: "Please proceed" }] });
    assert.deepEqual(performed, ["dates", "reserve", "move", "dates"]);
    assert.ok(!visible[1]?.includes("reserve") && visible[2]?.includes("reserve"));
    assert.ok(!visible[4]?.includes("reserve") && visible[4]?.includes("move"));
  });
test("delegate cannot invoke an inactive native or aliased operation", async () => {
  let executed = 0;
  const names = ["read_file", "write_file", "companion_host_write_file"];
  const model = new FakeToolCallingModel({ toolCalls: [names.map((name) => ({ name, id: name, args: {} })), []] });
  const graph = createAgent({
    model,
    tools: names.map((name) =>
      tool(
        async () => {
          executed++;
          return "OK";
        },
        { name, schema: z.object({}), description: name },
      ),
    ),
    middleware: [delegatePolicy(new Set(["read_file"]))],
  });
  await graph.invoke({ messages: [{ role: "user", content: "Test" }] });
  assert.equal(executed, 1);
});

test("large asset processing schemas are deferred even when the planner selects every group", () => {
  const catalog = capabilityCatalog(environmentGroups("game-design", ""), new Set(Object.keys(gameAgentSchemas)));
  const task = { outcome: "game_delivery", groups: [...catalog.ids] };
  const initial = catalog.active(task, []);
  for (const name of ["game_create", "game_update_design", "game_create_files", "game_write_file", "game_validate", "game_review_image"])
    assert.ok(catalog.allows(name, initial), name);
  for (const name of ["game_process_assets", "game_apply_assets", "game_asset_result"]) {
    assert.equal(catalog.allows(name, initial), false);
    assert.ok(catalog.allows(name, catalog.active({}, ["asset-processing"])));
    assert.equal(catalog.allows(name, catalog.active(task, ["assets"])), false);
  }
});

for (const runtime of ["standard", "deep"])
  test(runtime + " flags repeated unchanged reads across batches without blocking a call or leaking results", async () => {
    const registry = capabilityCatalog([{ ...groups[0]!, initial: true }, { ...groups[1]!, initial: true }], new Set(["dates", "reserve"]));
    const { control, middleware } = discovery(registry, {
      observe: () => {}, announce: () => {}, readTools: new Set(["dates"]),
    });
    const seen: number[] = [];
    const calls: string[][] = [["dates", "dates"], ["dates"], ["dates"], ["dates"], ["dates"], ["reserve"], ["dates"], ["dates"], ["dates"], []];
    let reads = 0;
    const model = new FakeToolCallingModel({
      toolCalls: calls.map((names, turn) => names.map((name, i) => ({ name, id: "call-" + turn + "-" + i, args: {} }))),
    });
    let round = 0;
    const inspect = createMiddleware({ name: "InspectReadFeedback", wrapModelCall(request, handler) {
      assert.ok(!request.systemMessage.text.includes("private-result"));
      if (request.systemMessage.text.includes("identical read")) seen.push(round);
      round++;
      return handler(request);
    } });
    const options = { model, tools: [control,
      tool(async () => ++reads <= 4 ? "private-result" : "changed", { name: "dates", description: "read", schema: z.object({}) }),
      tool(async () => "reserved", { name: "reserve", description: "write", schema: z.object({}) }),
    ], middleware: [middleware, inspect] };
    const graph = runtime === "deep" ? createDeepAgent(options) : createAgent(options);
    const state = await graph.invoke({ messages: [{ role: "user", content: "Inspect availability" }] }, { recursionLimit: 100 });
    assert.deepEqual(seen, [3, 9]);
    assert.equal(reads, 9);
    // The fake model echoes its entire prompt, including the notice. Only
    // host messages must stay unchanged, not the model's own output.
    const host = state.messages.filter(m => m.getType() !== "ai");
    assert.equal(host.length, 11);
    assert.ok(!JSON.stringify(host).includes("identical read"));
  });

test("catalog advertises available result channels without activating a dependent write", () => {
  const services = [
    {...groups[0]!, forResults:["web_search"]},
    {...groups[1]!, forResults:["command_success"], onDemand:true},
    {...groups[2]!, forResults:["live_preview"]},
  ];
  const catalog = capabilityCatalog(services, new Set(["dates", "reserve"]));
  assert.deepEqual(catalog.index.map(g => g.forResults), [["web_search"], ["command_success"]]);
  assert.equal(catalog.allows("reserve", catalog.active({requiredEvidence:"web_search"}, [])), false);
  assert.equal(catalog.allows("move", catalog.active({requiredEvidence:"live_preview"}, [])), false);
});
