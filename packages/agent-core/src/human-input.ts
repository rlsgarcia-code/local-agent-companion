import { interrupt } from "@langchain/langgraph";
import { tool } from "langchain";
import { z } from "zod";
import { contentHash } from "../../contracts/src/identity";
import {
  humanInputRequest,
  type HumanInputRequest,
  type HumanInputResponse,
  validateHumanInputResponse,
} from "../../contracts/src/human-input";

const askUserInput = z.object({
  prompt: z.string().trim().min(1).max(300),
  options: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(220),
    recommended: z.boolean().optional(),
  }).strict()).min(2).max(3),
}).strict().superRefine((request, context) => {
  if (new Set(request.options.map((option) => option.label.toLocaleLowerCase("pt-BR"))).size !== request.options.length)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Choice labels must be unique." });
  if (request.options.filter((option) => option.recommended).length > 1)
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Only one choice may be recommended." });
});

function requestFor(input: z.infer<typeof askUserInput>): HumanInputRequest {
  return humanInputRequest.parse({
    schemaVersion: 1,
    kind: "user_input",
    prompt: input.prompt,
    options: input.options.map((option, index) => ({
      id: `option-${index + 1}-${contentHash({ prompt: input.prompt, index, ...option }).slice(0, 12)}`,
      ...option,
    })),
    allowFreeform: true,
  });
}

/** A side-effect-free graph pause. The model chooses when it needs direction;
 * the engine owns persistence, validation and resumption. */
export const askUserTool = tool(async (input) => {
  const request = requestFor(input);
  const response = interrupt<typeof request, HumanInputResponse>(request, {
    responseSchema: z.union([
      z.object({ kind: z.literal("option"), optionId: z.enum(request.options.map((option) => option.id) as [string, ...string[]]) }).strict(),
      z.object({ kind: z.literal("freeform"), text: z.string().trim().min(1).max(2_000) }).strict(),
    ]),
  });
  const answer = validateHumanInputResponse(request, response);
  if (answer.kind === "freeform") return JSON.stringify({ kind: "user_direction", prompt: request.prompt, text: answer.text });
  const selected = request.options.find((option) => option.id === answer.optionId)!;
  return JSON.stringify({ kind: "user_choice", prompt: request.prompt, selection: {
    label: selected.label, description: selected.description,
  } });
}, {
  name: "ask_user",
  description: "Pause and ask the user for a material choice that cannot be safely inferred from their request or workspace evidence. Provide two or three context-specific directions. Do not use this for rhetorical questions, routine confirmation, tool approval, or implementation details you can resolve yourself. Never call it in parallel with another ask_user call.",
  schema: askUserInput,
});
