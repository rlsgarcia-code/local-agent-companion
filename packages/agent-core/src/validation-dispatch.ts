import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { createMiddleware } from "langchain";
import type { DesktopReport } from "../../contracts/src/desktop";

// One lane per run, outside durable dispatch. Waiting siblings have not yet
// opened operation receipts. Each admitted check still needs its own approval,
// fresh snapshot, image resolution, timeout and independent proof.
export function validationDispatch(signal: AbortSignal, report: DesktopReport) {
  let tail = Promise.resolve();
  return createMiddleware({
    name: "ValidationDispatch",
    wrapToolCall: async (request, handler) => {
      const call = request.toolCall;
      if (call.name !== "run_validation") return handler(request);
      const turn = [...request.state.messages].reverse().find(AIMessage.isInstance);
      const siblings = new Set(turn?.tool_calls?.filter(c => c.name === call.name).map(c => c.id));
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>(resolve => { release = resolve; });
      try {
        await previous;
        signal.throwIfAborted();
        // Never continue a declined, redirected or otherwise blocked batch.
        // An ordinary negative test is evidence and does not block its peers.
        if (report.validations?.some(v => v.status === "blocked" && v.proof &&
            v.proof.callId !== call.id && siblings.has(v.proof.callId))) {
          return new ToolMessage({ name: call.name, tool_call_id: call.id!, status: "error",
            content: "Not dispatched. A check in this batch was blocked. Review its decision before proceeding." });
        }
        return await handler(request);
      } finally { release(); }
    },
  });
}
