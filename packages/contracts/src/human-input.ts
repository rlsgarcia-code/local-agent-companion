import { z } from "zod";
import { identifier } from "./schema";

export const humanInputOption = z.object({
  id: identifier,
  label: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(220),
  recommended: z.boolean().optional(),
}).strict();

export const humanInputRequest = z.object({
  schemaVersion: z.literal(1),
  kind: z.literal("user_input"),
  prompt: z.string().trim().min(1).max(300),
  options: z.array(humanInputOption).min(2).max(3),
  allowFreeform: z.literal(true),
}).strict().superRefine((request, context) => {
  if (new Set(request.options.map((option) => option.id)).size !== request.options.length)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Human input option identifiers must be unique." });
  if (new Set(request.options.map((option) => option.label.toLocaleLowerCase("pt-BR"))).size !== request.options.length)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Human input option labels must be unique." });
  if (request.options.filter((option) => option.recommended).length > 1)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Only one human input option may be recommended." });
});

export const humanInputResponse = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("option"), optionId: identifier }).strict(),
  z.object({ kind: z.literal("freeform"), text: z.string().trim().min(1).max(2_000) }).strict(),
]);

export const pendingHumanInput = z.object({
  runId: identifier,
  interruptId: identifier,
  request: humanInputRequest,
}).strict();

export type HumanInputOption = z.infer<typeof humanInputOption>;
export type HumanInputRequest = z.infer<typeof humanInputRequest>;
export type HumanInputResponse = z.infer<typeof humanInputResponse>;
export type PendingHumanInput = z.infer<typeof pendingHumanInput>;

export function validateHumanInputResponse(request: HumanInputRequest, value: unknown): HumanInputResponse {
  const response = humanInputResponse.parse(value);
  if (response.kind === "option" && !request.options.some((option) => option.id === response.optionId))
    throw new z.ZodError([{ code: z.ZodIssueCode.custom, path: ["optionId"], message: "The selected option does not belong to this request." }]);
  return response;
}
