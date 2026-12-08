import {ChatOpenAICompletions,ChatOpenAIResponses} from '@langchain/openai';
import type {BaseChatModel} from '@langchain/core/language_models/chat_models';
import type {ChatModelStreamEvent} from '@langchain/core/language_models/event';
import type {OpenAI} from 'openai';
import {modelContextWindow} from '../../contracts/src/model-context';
import type {HostedWebObservation} from './workspace-memory';
const declarations=new WeakMap<object,number>();
export const declaredModelContextWindow=(model:BaseChatModel):number|undefined=>declarations.get(model);
/** Override only the integration's public profiling getter. Calls, streams,
 * token counters and errors still belong to the official model implementation. */
export class ContextualChatCompletions extends ChatOpenAICompletions{
 constructor(fields:ConstructorParameters<typeof ChatOpenAICompletions>[0],window?:number){super(fields);if(window!==undefined)declarations.set(this,modelContextWindow.parse(window));}
 override get profile(){const window=declarations.get(this);return window===undefined?super.profile:{...super.profile,maxInputTokens:window};}
}
export class ContextualChatResponses extends ChatOpenAIResponses{
 constructor(fields:ConstructorParameters<typeof ChatOpenAIResponses>[0],window?:number,
  private readonly onWebSearch?: (observation: HostedWebObservation) => void) {
   super(fields);
   if (window !== undefined) declarations.set(this, modelContextWindow.parse(window));
 }
 override get profile(){const window=declarations.get(this);return window===undefined?super.profile:{...super.profile,maxInputTokens:window};}

 override async *_streamChatModelEvents(
   ...args: Parameters<ChatOpenAIResponses["_streamChatModelEvents"]>
 ): AsyncGenerator<ChatModelStreamEvent> {
   for await (const event of super._streamChatModelEvents(...args)) {
     if (this.onWebSearch && event.event === "provider" && event.name === "response.output_item.done") {
       const { item } = event.payload as OpenAI.Responses.ResponseOutputItemDoneEvent;
       if (item.type === "web_search_call" && item.status === "completed") {
         const action = item.action;
         const queries = action.type === "search" ? action.queries ?? (action.query ? [action.query] : [])
           : action.type === "find_in_page" ? [action.pattern] : [];
         const sources = action.type === "search" ? action.sources?.map(source => source.url) ?? []
           : action.url ? [action.url] : [];
         this.onWebSearch({ id: item.id, queries, sources });
       }
     }
     yield event;
   }
 }
}

/** The pinned LangChain v3 stream exposes encrypted reasoning as provider events.
 * Keep it as a reasoning block so the SDK can replay it from graph checkpoints. */
export class StatelessChatResponses extends ContextualChatResponses {
  override async *_streamChatModelEvents(
    ...args: Parameters<ContextualChatResponses["_streamChatModelEvents"]>
  ): AsyncGenerator<ChatModelStreamEvent> {
    const blockIndices = new Map<number, number>();
    let nextIndex = 0;
    for await (const event of super._streamChatModelEvents(...args)) {
      if ("index" in event) {
        const index = blockIndices.get(event.index) ?? nextIndex++;
        blockIndices.set(event.index, index);
        yield { ...event, index };
        continue;
      }
      if (event.event === "provider" && event.name === "response.output_item.done") {
        const { item } = event.payload as OpenAI.Responses.ResponseOutputItemDoneEvent;
        if (item.type === "reasoning" && item.encrypted_content) {
          const index = nextIndex++;
          const content = { type: "reasoning" as const, id: item.id, encrypted_content: item.encrypted_content };
          yield { event: "content-block-start", index, content };
          yield { event: "content-block-finish", index, content };
        }
      }
      yield event;
    }
  }
}
