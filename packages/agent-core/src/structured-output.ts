import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { z } from "zod";

export function withStrictStructuredOutput(model: BaseChatModel, schema: z.ZodType, name: string) {
  // Send an inline JSON Schema. Copy the enumerable fields so LangChain does
  // not use Zod's non-enumerable Standard Schema converter to rebuild it.
  const jsonSchema = { ...z.toJSONSchema(schema, { reused: "inline", cycles: "throw" }) };
  return model.withStructuredOutput(jsonSchema, { method: "jsonSchema", name, strict: true });
}
