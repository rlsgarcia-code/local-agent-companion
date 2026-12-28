import { AIMessage, SystemMessage } from "@langchain/core/messages";
import { isDeepStrictEqual } from "node:util";
import {DEFAULT_INFERENCE_TOKEN_RESERVATION} from '../../contracts/src/inference-budget';

// LangChain can rewrap a system message when joining middleware prompts.
// Each wrapper carries a private constructor snapshot. Count the public
// instructions once only when the snapshots agree down to the original.
// Preserve all other fields and fall back on any unfamiliar representation.
function systemProjection(message: SystemMessage): unknown {
  const serialized = message.toJSON();
  if (!("kwargs" in serialized)) return message;
  const {content, lc_kwargs, ...fields} = serialized.kwargs;
  const textOnly = typeof content === "string" || (Array.isArray(content) && content.length > 0 &&
    content.every(part => part?.type === "text" && typeof part.text === "string" && Object.keys(part).length === 2));
  if (!textOnly || !lc_kwargs || !Object.hasOwn(serialized.kwargs, "content")) return message;

  let snapshot: unknown = lc_kwargs;
  for (let depth = 0; depth < 8; depth++) {
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return message;
    const {content: copy, lc_kwargs: nested, ...metadata} = snapshot as Record<string, unknown>;
    if (!Object.hasOwn(snapshot, "content") || !isDeepStrictEqual(copy, content)) return message;
    if (!Object.hasOwn(snapshot, "lc_kwargs")) {
      // The original constructor may omit optional fields, but it cannot
      // contain data absent from the outer message.
      if (!Object.entries(metadata).every(([key, value]) =>
        Object.hasOwn(fields, key) && isDeepStrictEqual(fields[key], value))) return message;
      return {...serialized, kwargs: {...fields, content}};
    }
    if (!isDeepStrictEqual(metadata, fields)) return message;
    snapshot = nested;
  }
  return message;
}

// Responses v1 serializes tool arguments as a JSON string exactly once.
// LangChain checkpoints can also hold two mirrors of the content. Count the
// escaped arguments, keep every other field, and never change model input.
function requestMessage(message: unknown): unknown {
  if (message instanceof SystemMessage && message.type === "system") return systemProjection(message);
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
