import { AIMessage, isToolMessage, type BaseMessage } from "@langchain/core/messages";
import { isDeepStrictEqual } from "node:util";
import { gameAgentSchemas } from "../../contracts/src/game-agent";

// Project the executor's view only. Never rewrite a checkpoint, execution input,
// approval, receipt, or the model's other blocks (in particular reasoning IDs).
export function projectCommittedGameSources(messages: BaseMessage[]): BaseMessage[] {
  return messages.map((message, index) => {
    if (!(message instanceof AIMessage) || message.tool_calls?.length !== 1 ||
        message.invalid_tool_calls?.length || Object.keys(message.additional_kwargs).length) return message;
    const [call] = message.tool_calls;
    const result = messages[index + 1];
    if (!call?.id || !result || !isToolMessage(result) || result.status !== "success" ||
        result.tool_call_id !== call.id || result.name !== call.name || typeof result.content !== "string" ||
        (call.name !== "game_create_files" && call.name !== "game_write_file")) return message;
    const parsed = gameAgentSchemas[call.name].safeParse(call.args);
    if (!parsed.success) return message;
    const args = parsed.data;
    const revision = args.expectedRevision + 1;
    try {
      const receipt = JSON.parse(result.content);
      if (receipt?.id !== args.projectId || receipt.revision !== revision ||
          typeof receipt.contentHash !== "string" || !/^[0-9a-f]{64}$/.test(receipt.contentHash) ||
          receipt.denied || receipt.error) return message;
    } catch { return message; }

    const shorten = <T extends {content: string}>(file: T) => {
      const bytes = Buffer.byteLength(file.content);
      if (bytes <= 3072 || bytes > 256 * 1024) return file;
      return { ...file, content: `[Stored ${bytes} bytes; omitted from history. Use game_read_file with this projectId, path and revision ${revision} for exact source before editing.]` };
    };
    if ("encoding" in args && args.encoding !== "utf-8") return message;
    const projected = "files" in args ? { ...args, files: args.files.map(shorten) } : shorten(args);
    if (isDeepStrictEqual(args, projected)) return message;
    let content = message.content;
    const compact = { ...call, type: "tool_call" as const, args: projected };
    if (Array.isArray(content)) {
      if (message.response_metadata.output_version !== "v1" ||
          !isDeepStrictEqual(content.filter(b => b.type === "tool_call"), [call])) return message;
      content = content.map(b => b.type === "tool_call" ? compact : b);
    }
    return new AIMessage({ id: message.id, name: message.name, content, tool_calls: [compact],
      response_metadata: message.response_metadata, usage_metadata: message.usage_metadata });
  });
}
