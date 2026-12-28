import { createHash } from "node:crypto";
import { isAIMessage, SystemMessage, ToolMessage, isToolMessage, type BaseMessage } from "@langchain/core/messages";
import { createMiddleware, tool } from "langchain";
import { executionContract } from "./task-completion";
import { z } from "zod";

export type Group = {
  id: string;
  purpose: string;
  tools: readonly string[];
  initial?: boolean;
  /** Bind only after a completed discovery call, not from speculative planner choices. */
  onDemand?: boolean;
  requires?: readonly string[];
  guidance?: string;
  forResults?: readonly string[];
};
export const discoveryName = "discover_capabilities";
const schema = z.object({
  purpose: z.string().trim().min(1).max(400),
  groups: z.array(z.string().min(1).max(64)).max(4).default([]),
  cursor: z.number().int().min(0).default(0),
});
type Selection = { outcome?: string; requiredEvidence?: string; groups?: string[] };
export function capabilityCatalog(groups: Group[], available: Set<string>) {
  const all = new Map(groups.map((g) => [g.id, g]));
  if (all.size !== groups.length) throw Error("Duplicate capability group");
  const owners = new Map<string, Group>();
  const visit = (id: string, path: string[]): string[] => {
    const group = all.get(id);
    if (!group || path.includes(id)) throw Error("Invalid capability dependency");
    return [id, ...(group.requires ?? []).flatMap((dep) => visit(dep, [...path, id]))];
  };
  for (const group of groups) {
    visit(group.id, []);
    for (const name of group.tools) {
      if (owners.has(name)) throw Error("Duplicate tool registration: " + name);
      owners.set(name, group);
    }
  }
  const enabled = groups.filter((g) =>
    visit(g.id, []).every((id) => all.get(id)!.tools.some((t) => available.has(t))),
  );
  const ids = new Set(enabled.map((g) => g.id));
  function active(contract: Selection, temporary: string[]) {
    const selected = enabled
      .filter(
        (g) => g.initial || g.forResults?.some((r) => r === contract.outcome || r === contract.requiredEvidence),
      )
      .map((g) => g.id);
    return new Set(
      [...selected, ...(contract.groups ?? []).filter(id => !all.get(id)?.onDemand), ...temporary]
        .filter((id) => ids.has(id))
        .flatMap((id) => visit(id, [])),
    );
  }
  function allows(name: string, selected: Set<string>) {
    return name === discoveryName || (available.has(name) && selected.has(owners.get(name)?.id ?? ""));
  }
  const index = enabled.map(g => ({
    id: g.id, purpose: g.purpose,
    ...(g.forResults?.length ? { forResults: [...g.forResults] } : {}),
  }));
  return { index, ids, active, allows, enabled };
}

// One instance per root execution. Observe completed batches at the next
// model boundary, never individual concurrent tool handlers. Keep only hashes
// and registered names, independently of the model's history compaction.
function readFeedback(reads: ReadonlySet<string>) {
  const recent = new Map<string, { digest: string; count: number }>();
  let lastId: string | undefined;
  let hint = "";
  return (messages: BaseMessage[]) => {
    const results: ToolMessage[] = [];
    let i = messages.length - 1;
    while (i >= 0 && isToolMessage(messages[i]!)) results.push(messages[i--] as ToolMessage);
    const model = messages[i];
    const calls = model && isAIMessage(model) ? model.tool_calls : undefined;
    if (!calls?.length || calls.length !== results.length || calls.some(c => !reads.has(c.name))) {
      recent.clear();
      lastId = undefined;
      return "";
    }
    const id = JSON.stringify(calls.map(c => c.id));
    if (id === lastId) return hint; // Model retry after the same batch.
    const batch = new Map<string, string>();
    for (const call of calls) {
      const result = results.find(r => r.tool_call_id === call.id);
      if (!call.id || !result || result.name !== call.name || result.status === "error") {
        recent.clear();
        lastId = undefined;
        return "";
      }
      const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
      batch.set(hash([call.name, call.args]), hash(result.content));
    }
    lastId = id;
    let repeated = false;
    for (const [key, digest] of batch) {
      const prior = recent.get(key);
      const count = prior?.digest === digest ? prior.count + 1 : 1;
      recent.delete(key);
      recent.set(key, { digest, count });
      if (recent.size > 32) recent.delete(recent.keys().next().value!);
      if (count >= 3) repeated = true;
    }
    hint = repeated
      ? "An identical read returned the same result in at least three separate batches. Reuse current evidence and advance the requested work within existing permissions. If information is missing, identify the gap and use a different source or focused query. For pending work keep observing its original ID. This notice proves neither success nor permission."
      : "";
    return hint;
  };
}

export function discovery(
  catalog: ReturnType<typeof capabilityCatalog>,
  options: {
    observe: (exposed: string[], invoked?: string) => void;
    announce: (ids: string[]) => void;
    readTools?: ReadonlySet<string>;
  },
) {
  const feedback = options.readTools && readFeedback(options.readTools);
  const describe =
    "Select listed capability group IDs for the NEXT turn. Empty groups lists options. Wait for results before use. No permissions granted.";
  const control = tool(
    async () => {
      throw Error("Discovery requires a supervisor");
    },
    { name: discoveryName, schema, description: describe },
  );
  const stateSchema = z.object({
    taskContract: executionContract.optional(),
    temporaryGroups: z.array(z.string()).optional(),
    discoveryCall: z.string().optional(),
  });
  const selection = (state: { messages: BaseMessage[]; temporaryGroups?: string[] }) =>
    catalog.active((state as { taskContract?: Selection }).taskContract ?? {}, state.temporaryGroups ?? []);
  const middleware = createMiddleware({
    name: "EnvironmentDiscovery",
    stateSchema,
    beforeModel(state) {
      // Commit only completed control messages at a model boundary. A sibling
      // operation in the same batch cannot gain access via a concurrent call.
      for (const m of [...state.messages].reverse()) {
        if (!isToolMessage(m)) break;
        if (m.name !== discoveryName || m.status === "error") continue;
        if (m.tool_call_id === state.discoveryCall) break;
        const groups = schema.shape.groups.safeParse(m.additional_kwargs?.activated);
        if (groups.success && groups.data.length) {
          const next = groups.data.filter((id) => catalog.ids.has(id));
          options.announce(next);
          return { temporaryGroups: next, discoveryCall: m.tool_call_id };
        }
      }
    },
    wrapModelCall(request, handler) {
      const selected = selection(request.state);
      const tools = request.tools.filter((t) =>
        catalog.allows(String(t.name ?? ("type" in t ? t.type : "")), selected),
      );
      options.observe(tools.map((t) => String(t.name ?? ("type" in t ? t.type : ""))));
      const guide = catalog.enabled
        .filter((g) => selected.has(g.id) && g.guidance)
        .map((g) => g.guidance)
        .join("\n");
      const extra = tools.some((t) => t.name === discoveryName)
        ? catalog.index.filter((g) => !selected.has(g.id))
        : [];
      return handler({
        ...request,
        tools,
        systemMessage: request.systemMessage.concat(
          new SystemMessage(
            [
              guide,
              feedback?.(request.state.messages),
              extra.length
                ? "Additional groups via discover_capabilities (replace temporary selection): " +
                  JSON.stringify(extra)
                : "",
            ]
              .filter(Boolean)
              .join("\n") || "Stay within the available tools.",
          ),
        ),
      });
    },
    wrapToolCall(request, handler) {
      const { name, id, args } = request.toolCall;
      const reject = (content: string) => new ToolMessage({ name, tool_call_id: id!, status: "error", content });
      const selected = selection(request.state);
      if (!catalog.allows(name, selected))
        return reject("Inactive capability. Discover the relevant group first.");
      options.observe([], name);
      if (name !== discoveryName) return handler(request);
      const parsed = schema.safeParse(args);
      if (!parsed.success) return reject(describe);
      const { groups, cursor } = parsed.data;
      if (groups.some((g) => !catalog.ids.has(g))) return reject("Unavailable group. List the permitted groups.");
      if (groups.length && groups.every((g) => selected.has(g)))
        return reject("Already active. Use the available tools.");
      const result = groups.length
        ? { activated: groups }
        : {
            groups: catalog.index.slice(cursor, cursor + 6),
            next: cursor + 6 < catalog.index.length ? cursor + 6 : null,
          };
      return new ToolMessage({
        name,
        tool_call_id: id!,
        additional_kwargs: { activated: groups },
        content: JSON.stringify(result),
      });
    },
  });
  return { control, middleware };
}
