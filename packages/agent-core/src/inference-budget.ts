import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import type { LLMResult } from "@langchain/core/outputs";
import type { InferenceUsage } from "../../contracts/src/inference-budget";
import {modelRequestReservation} from './inference-request-size';

/** Service-owned admission/accounting. No prompt, credential or provider result
 * crosses this port. LangChain retains execution, streaming and checkpoints. */
export type InferenceBudgetPort = {
  begin(callId: string,minimumReservationTokens?:number): Promise<void>;
  finish(callId: string, usage?: InferenceUsage): void;
  /** Advisory only. No scope identity or usage counters leave the service. */
  closeoutRisk?(): boolean;
};

export class InferenceBudgetCallback extends BaseCallbackHandler {
  name = "local_inference_budget";
  raiseError = true;
  awaitHandlers = true;
  // Some inference SDKs replace the callback exception with a new Error.
  // Preserve the admission decision on this run's meter, never in a prompt.
  private rejected = false;
  get admissionRejected() { return this.rejected; }
  private readonly starts = new Map<string, { start: number; phase: string }>();
  constructor(private readonly budget: InferenceBudgetPort, private readonly phase?: () => string) { super(); }
  private async start(id: string, size?: number) {
    try { await this.budget.begin(id, size); }
    catch (error) { this.rejected = true; throw error; }
    if (this.phase) this.starts.set(id, { start: Date.now(), phase: this.phase() });
  }
  async handleChatModelStart(_model: unknown, messages: unknown, runId: string,_parentRunId?:string,extra?:Record<string,unknown>) { await this.start(runId,modelRequestReservation(messages,extra)); }
  async handleLLMStart(_model: unknown, prompts: unknown, runId: string,_parentRunId?:string,extra?:Record<string,unknown>) { await this.start(runId,modelRequestReservation(prompts,extra)); }
  handleLLMEnd(result: LLMResult, runId: string) {
    const start = this.starts.get(runId);
    this.starts.delete(runId);
    let cached = 0, cacheReported = true;
    let input = 0, output = 0, known = result.generations.flat().length > 0;
    for (const generation of result.generations.flat()) {
      const metadata = (generation as { message?: { usage_metadata?: { input_tokens?: number; output_tokens?: number; input_token_details?: { cache_read?: number } } } }).message?.usage_metadata;
      if (!metadata || !Number.isSafeInteger(metadata.input_tokens) || !Number.isSafeInteger(metadata.output_tokens) || metadata.input_tokens! < 0 || metadata.output_tokens! < 0) { known = false; continue; }
      const read = metadata.input_token_details?.cache_read;
      if (read === undefined || !Number.isSafeInteger(read) || read < 0 || read > metadata.input_tokens!) cacheReported = false;
      else cached += read;
      input += metadata.input_tokens!; output += metadata.output_tokens!;
    }
    this.budget.finish(runId, known && Number.isSafeInteger(input + output) ? { input, output,
      ...(cacheReported ? { cachedInput: cached } : {}),
      ...(start ? { phase: start.phase, elapsedMs: Date.now() - start.start } : {}),
    } : undefined);
  }
  handleLLMError(_error: unknown, runId: string) { this.starts.delete(runId); this.budget.finish(runId); }
}
