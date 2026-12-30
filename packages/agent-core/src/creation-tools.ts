import { tool } from "langchain";
import type { ToolRunnableConfig } from "@langchain/core/tools";
import { ToolMessage } from "@langchain/core/messages";
import {
  creationTools,
  creationRequest,
  type CreationPort,
  type CreationTool,
  type ApprovalRequest,
  type ApprovalResponse,
} from "../../contracts/src/desktop";
import type { TaskExecutionEvidence } from "./task-completion";

export function makeCreationTools(
  port: CreationPort | undefined,
  mode: string,
  approve: (args: Omit<ApprovalRequest, "id">, operation?: string) => Promise<ApprovalResponse>,
  evidence: TaskExecutionEvidence[],
  event: (label: string, detail: string, status: "complete" | "failed", call?: string) => void,
) {
  if (!port) return [];
  const register = (name: CreationTool) => {
    const schema = creationTools[name];
    const invoke = async (args: unknown, runtime: ToolRunnableConfig) => {
      const call = runtime.toolCall?.id;
      if (!call) throw Error("Falta o identificador da chamada.");
      const generate = name === "artifact_generate";
      const label = generate
        ? "Gerar versão"
        : name === "artifact_search"
          ? "Consultar artefatos"
          : "Consultar geradores";
      try {
        if (generate) {
          const request = creationRequest.parse(args);
          if (mode === "plan") throw Error("Geração indisponível em Plano.");
          if (
            mode === "review" &&
            (await approve(
              {
                kind: "command",
                risk: "standard",
                title:
                  (request.engine === "openai" ? "Preparar prévia de envio · " : "Gerar no Mac · ") +
                  request.title,
                detail: JSON.stringify(request),
                confirmLabel: "Gerar",
              },
              name,
            )) !== true
          )
            throw Error("Geração recusada.");
        }
        const result = await port.invoke(name, args, call);
        if (!result.ok) throw Error(result.detail);
        if (generate && result.ids?.length)
          evidence.push({
            kind: "artifact_effect",
            effect: name,
            receiptId: call,
            resultIds: result.ids,
            detail: result.detail,
          });
        event(label, result.detail.slice(0, 240), "complete", call);
        return JSON.stringify(result);
      } catch (error) {
        const detail = (error as Error).message;
        event(label, detail.slice(0, 240), "failed", call);
        return new ToolMessage({ tool_call_id: call, status: "error", name, content: detail });
      }
    };
    return tool(invoke, { name, description: schema.description!, schema });
  };
  return (Object.keys(creationTools) as CreationTool[])
    .filter((n) => mode !== "plan" || n !== "artifact_generate")
    .map(register);
}
