import type { DesktopReport } from "./desktop";
import { z } from "zod";

export const workMemoryId = z.string().regex(/^[a-f0-9]{64}$/);
const title = z.string().trim().min(1).max(160);
const summary = z.string().trim().min(1).max(2400);
export const workMemoryQuery = z.object({
  parentId: workMemoryId.optional(),
  procedures: z.enum(["active", "all"]).optional(),
  query: z.string().trim().max(500).optional(),
  before: z.number().int().positive().optional(),
  limit: z.number().int().min(1).max(40).optional(),
}).strict();
export const workMemoryRead = z.object({ id: workMemoryId }).strict();
const revision = z.number().int().positive();
export const workMemoryRemove = workMemoryRead.extend({ revision });
export const workMemoryCorrect = workMemoryRemove.extend({
  disabled: z.boolean().optional(),
  title: title.optional(),
  summary: summary.optional(),
  frontId: workMemoryId.optional(),
}).refine(value => value.disabled !== undefined || value.title !== undefined || value.summary !== undefined || value.frontId !== undefined);
export type WorkMemoryQuery = z.infer<typeof workMemoryQuery>;
export type WorkMemoryCorrect = z.infer<typeof workMemoryCorrect>;
export type WorkMemoryRemove = z.infer<typeof workMemoryRemove>;
export type WorkMemorySource = { id: string; kind: "file" | "web"; label: string; capturedAt: number };
export type WorkMemoryNode = {
  id: string;
  parentId: string | null;
  kind: "front" | "round" | "direction" | "finding" | "proposal" | "question" | "blocker" | "hypothesis" | "procedure";
  report?: DesktopReport;
  proofIds?: string[];
  disabled?: boolean;
  procedure?: {
    objective: string; criteria: string[]; dimension: string; targets: string[]; inputs: string[];
    image: string; imageId: string; executable: string; method: string; expected: string;
    step: string[]; limits: string; testHash: string; confirmedAt: number; successes: number; failures: number;
  };
  state?: { id: string; kind: string; title: string; summary: string }[];
  title: string;
  summary: string;
  revision: number;
  updatedAt: number;
  runId?: string;
  environment?: import("./desktop").EnvironmentId;
  threadId?: string;
  request?: string;
  outcome?: string;
  result?: string;
  status?: "active" | "queued" | "ready" | "unavailable";
  corrected?: boolean;
  applicationDecision?: import("./application").ApplicationDecision;
  childCount: number;
  sources: WorkMemorySource[];
};
export type WorkMemoryPage = { items: WorkMemoryNode[]; next: number | null; pending: number };
export type WorkMemoryOverview = WorkMemoryPage & {
  purpose: string | null;
  direction: WorkMemoryNode | null;
  recentDirections: WorkMemoryNode[];
  openQuestions: WorkMemoryNode[];
};
