import { AIMessage } from "@langchain/core/messages";
import { isDeepStrictEqual } from "node:util";
import {DEFAULT_INFERENCE_TOKEN_RESERVATION} from '../../contracts/src/inference-budget';

// Responses v1 serializes tool arguments as a JSON string exactly once.
// LangChain checkpoints can also hold two mirrors of the content. Count the
// escaped arguments, keep every other field, and never change model input.
function requestMessage(message: unknown): unknown {
  if (!(message instanceof AIMessage) || message.response_metadata?.output_version !== "v1" ||
      message.response_metadata.model_provider !== "openai") return message;
  const serialized = message.toJSON();
  if (!("kwargs" in serialized)) return message;
  const {content, content_blocks, tool_calls, ...rest} = serialized.kwargs;
  if (!Array.isArray(content) || !isDeepStrictEqual(content, content_blocks) ||
      !Array.isArray(tool_calls) || !tool_calls.length ||
      !isDeepStrictEqual(content.filter(block => block?.type === "tool_call"), tool_calls)) return message;
  const blocks = content.map(block => block?.type === "tool_call"
    ? {...block, args: JSON.stringify(block.args)} : block);
  return {...serialized, kwargs: {...rest, content: blocks}};
}

/** Only the pinned model callback's input-bearing fields. Do not serialize the
 * model, endpoint, headers, credential, run config or arbitrary invocation data.
 * Bytes are a conservative local proxy, not an exact provider token count. */
export function modelRequestReservation(messages:unknown,extra?:Record<string,unknown>):number|undefined{
  const params=extra?.invocation_params;
  if(!params||typeof params!=='object'||typeof (params as {model?:unknown}).model!=='string')return undefined;
  const p=params as Record<string,unknown>;
  try{
    const request={messages,tools:p.tools,functions:p.functions,response_format:p.response_format,tool_choice:p.tool_choice,function_call:p.function_call};
    const original=Buffer.byteLength(JSON.stringify(request), "utf8");
    if(original>64*1024*1024)throw Error();
    let bytes=original;
    if(Array.isArray(messages)){
      let changed=false;
      const project=(item:unknown)=>{
        const result=requestMessage(item);
        if(result!==item) changed=true;
        return result;
      };
      const projected=messages.map(group=>Array.isArray(group)?group.map(project):project(group));
      if(changed) bytes=Buffer.byteLength(JSON.stringify({...request,messages:projected}),"utf8");
    }
    if(bytes>64*1024*1024)throw Error();
    const limits=[p.max_completion_tokens,p.max_tokens,p.max_output_tokens].filter((v):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>0);
    const headroom=Math.max(DEFAULT_INFERENCE_TOKEN_RESERVATION,...limits),reservation=bytes+headroom;
    if(!Number.isSafeInteger(reservation))throw Error();
    return reservation;
  }catch{throw new Error('Cannot reserve this model input safely; no provider request was admitted.');}
}
