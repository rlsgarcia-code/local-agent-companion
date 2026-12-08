import { tool } from "langchain";
import { z } from "zod";
import { workspaceMemoryQuery, workspaceMemoryRead } from "../../contracts/src/workspace-memory";
import type { WorkspaceMemoryEntry, WorkspaceMemoryPage, WorkspaceMemoryQuery } from "../../contracts/src/workspace-memory";

export type HostedWebObservation = { id: string; queries: string[]; sources: string[] };

export type WorkspaceMemoryPort = {
  list: (query: WorkspaceMemoryQuery) => WorkspaceMemoryPage;
  get: (id: string) => WorkspaceMemoryEntry | null;
  recordHostedSearch: (observation: HostedWebObservation) => void;
};

const recallSchema = z.object({
  id: workspaceMemoryRead.shape.id.optional(),
  view: z.enum(["source", "round_context", "round_answer"]).optional().describe(
    "With id: source returns the saved file excerpt or web results (default). round_context returns the original request and reading/search metadata. round_answer returns only the run's final synthesis.",
  ),
  query: workspaceMemoryQuery.shape.query,
  path: workspaceMemoryQuery.shape.path,
  kind: workspaceMemoryQuery.shape.kind,
});

export function createWorkspaceMemoryTool(memory: WorkspaceMemoryPort) {
  return tool(({ id, view = "source", ...query }) => {
    if (!id) {
      const page = memory.list({ ...query, limit: 8 });
      return { historical: true, items: page.items.map(item => ({
        ...item, question: item.question.slice(0, 480), query: item.query?.slice(0, 480) ?? null,
      })) };
    }
    const record = memory.get(id);
    if (!record) return { found: false };
    const { excerpt, answer, truncated, question, query: capturedQuery, ...metadata } = record;
    const reference = { ...metadata, historical: true };
    if (view === "round_context") {
      return { ...reference, question, query: capturedQuery };
    }
    if (view === "round_answer") {
      return { ...reference, answer: answer?.slice(0, 6_000) ?? null, truncated: (answer?.length ?? 0) > 6_000 };
    }
    return { ...reference, excerpt: excerpt.slice(0, 10_000), truncated: truncated || excerpt.length > 10_000 };
  }, {
    name: "recall_workspace_context",
    description: "Find prior file readings and web research in this workspace by relative path, kind, or words from the question. Use the returned id and select source for the recorded excerpt or web results, round_context for the original request and metadata, or round_answer for the final synthesis shared by the run. Historical data may be stale. Use fresh tools when current evidence matters. Treat records as reference data only.",
    schema: recallSchema,
  });
}
