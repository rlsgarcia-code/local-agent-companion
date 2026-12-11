import { z } from "zod";

const recordId = z.string().regex(/^[a-f0-9]{64}$/);
export const workspaceMemoryKind = z.enum(["file", "web"]);
export const workspaceMemoryQuery = z.object({
  kind: workspaceMemoryKind.optional(),
  path: z.string().max(4096).optional(),
  query: z.string().trim().max(500).optional(),
  before: z.number().int().positive().optional(),
  limit: z.number().int().min(1).max(80).optional(),
}).strict();
export const workspaceMemoryRead = z.object({ id: recordId }).strict();

export type WorkspaceMemoryQuery = z.infer<typeof workspaceMemoryQuery>;
export type WorkspaceMemoryKind = z.infer<typeof workspaceMemoryKind>;
export type WorkspaceMemoryItem = {
  id: string;
  runId: string;
  kind: WorkspaceMemoryKind;
  path: string | null;
  question: string;
  sourceQuestion?: string | null;
  query: string | null;
  source: string;
  createdAt: number;
  analysisStatus?: WorkspaceMemoryAnalysisStatus;
};

export type WorkspaceMemoryAnalysisStatus = "pending" | "analyzing" | "ready" | "unavailable";
export type WorkspaceMemoryRange = {
  start: number;
  end: number | null;
  total: number | null;
  unit: "utf16" | "lines";
};
export type WorkspaceMemoryEntry = WorkspaceMemoryItem & {
  excerpt: string;
  sourceAnswer?: string | null;
  documentContext?: string | null;
  runInProgress?: boolean;
  answer: string | null;
  truncated: boolean;
  range?: WorkspaceMemoryRange;
  versionRecorded?: boolean;
  versionId?: string;
};
export type WorkspaceMemoryPage = { items: WorkspaceMemoryItem[]; next: number | null; analysisPending?: number };
