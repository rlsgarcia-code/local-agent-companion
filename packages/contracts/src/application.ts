import { z } from "zod";
import { identifier } from "./schema";

export const applicationFocus = z.array(identifier).min(1).max(8);
export const decisionKey = z.object({ path: applicationFocus, topic: identifier }).strict();
export const decisionWrite = decisionKey.extend({
  revision: z.number().int().nonnegative(),
  source: z.string().trim().min(1).max(160),
  // A null decision invalidates the exception and restores inheritance.
  decision: z.string().trim().min(1).max(1200).nullable(),
});
export type DecisionWrite = z.infer<typeof decisionWrite>;
export type ApplicationDecision = DecisionWrite & { id: string; updatedAt: number };

// Random request identifiers are project-independent, opaque and safe as domain key prefixes.
export const handoffId = z.object({ id: identifier.max(96) }).strict();
export const handoffOffer = handoffId.extend({
  targetClientId: identifier,
  sourceId: identifier,
  sourceRevision: z.number().int().positive(),
  excerpts: z.array(z.string().trim().min(1).max(1500)).min(1).max(8),
  expected: z.string().trim().min(1).max(500),
  approved: z.literal(true),
});
export const handoffResult = z.object({
  items: z.array(z.object({ id: identifier, revision: z.number().int().positive() }).strict()).min(1).max(20),
  pending: z.array(identifier).max(20),
}).strict().refine(value => new Set(value.items.map(item => item.id)).size === value.items.length);
export const handoffFinish = handoffId.extend({ result: handoffResult });
export type HandoffOffer = z.infer<typeof handoffOffer>;
export type HandoffResult = z.infer<typeof handoffResult>;
export type Handoff = Omit<HandoffOffer, "approved" | "targetClientId"> & {
  sourceClientId: string;
  result?: HandoffResult;
};
