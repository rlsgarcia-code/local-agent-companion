import { AIMessage, type BaseMessage } from "@langchain/core/messages";

const protocolStart = /^(?:<function=[a-z0-9_.:-]+>|<tool_call>)/i;
const protocolEnd = /<\/(?:function|tool_call)>/i;
const openingPrefixes = ["<function=", "<tool_call>"];
const trailingProtocol = /(?:<function=[a-z0-9_.:-]*>?|<\/?tool_call>|<\/function>)\s*$/i;
const inlineCode = /`[^`]*`/g;

/** Standalone provider envelopes can be diagnosed, but never become tool calls. */
export function projectToolProtocol(text: string, streaming = false): { text: string; malformed: boolean } {
  let fence: string | undefined;
  let envelope = false;
  let malformed = false;
  let visible = "";
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

  for (const line of lines) {
    const trimmed = line.trimStart();
    const marker = /^(?:`{3,}|~{3,})/.exec(trimmed)?.[0];
    if (!envelope && marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length && !trimmed.slice(marker.length).trim()) fence = undefined;
      visible += line;
      continue;
    }
    if (!fence) {
      // Withhold a split opening token until it can be distinguished from prose.
      if (streaming && !line.endsWith("\n") && !envelope) {
        const partial = trimmed.toLowerCase();
        if (openingPrefixes.some(prefix => prefix.startsWith(partial)) || /^<function=[a-z0-9_.:-]*$/i.test(partial)) break;
      }
      if (protocolStart.test(trimmed)) {
        malformed = true;
        envelope = true;
      }
      if (envelope) {
        if (protocolEnd.test(trimmed)) envelope = false;
        continue;
      }
    }
    if (!fence) {
      const trimmedEnd = line.trimEnd();
      const prose = trimmedEnd.replace(inlineCode, match => " ".repeat(match.length));
      const marker = trailingProtocol.exec(prose);
      if (marker) {
        visible += line.slice(0, marker.index).trimEnd() + (line.endsWith("\n") ? "\n" : "");
        continue;
      }
      if (streaming && !line.endsWith("\n")) {
        const suffix = prose.slice(prose.lastIndexOf("<")).toLowerCase();
        if (openingPrefixes.some(prefix => suffix && prefix.startsWith(suffix))) {
          visible += line.slice(0, -suffix.length);
          continue;
        }
      }
    }
    visible += line;
  }
  return { text: visible, malformed };
}

export function rejectedToolTurn(message: BaseMessage | undefined): message is AIMessage {
  return AIMessage.isInstance(message) && !message.tool_calls?.length &&
    (Boolean(message.invalid_tool_calls?.length) || projectToolProtocol(message.text).malformed);
}
