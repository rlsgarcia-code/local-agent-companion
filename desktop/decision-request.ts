import {
  DESKTOP_DECISION_CLOSE,
  DESKTOP_DECISION_OPEN,
  DESKTOP_DECISION_PROTOCOL_INSTRUCTION,
  desktopDecisionRequestSchema,
  type DesktopDecisionRequest,
} from "./contracts";

const MAX_DECISION_BYTES = 8_000;

export function withDesktopDecisionProtocol(request: string): string {
  return `${request}\n\n${DESKTOP_DECISION_PROTOCOL_INSTRUCTION}`;
}

export function extractDesktopDecisionRequest(value: string): {
  text: string;
  decisionRequest?: DesktopDecisionRequest;
} {
  const start = value.lastIndexOf(DESKTOP_DECISION_OPEN);
  if (start < 0) return { text: stripPartialDecisionMarker(value) };
  const end = value.indexOf(DESKTOP_DECISION_CLOSE, start + DESKTOP_DECISION_OPEN.length);
  const text = value.slice(0, value.indexOf(DESKTOP_DECISION_OPEN)).trim();
  if (end < 0) return { text };
  const encoded = value.slice(start + DESKTOP_DECISION_OPEN.length, end).trim();
  if (!encoded || Buffer.byteLength(encoded, "utf8") > MAX_DECISION_BYTES) return { text };
  try {
    const parsed = desktopDecisionRequestSchema.safeParse(JSON.parse(encoded));
    return parsed.success ? { text, decisionRequest: parsed.data } : { text };
  } catch {
    return { text };
  }
}

export function stripDesktopDecisionProtocol(value: string): string {
  return extractDesktopDecisionRequest(value).text;
}

function stripPartialDecisionMarker(value: string): string {
  for (let length = DESKTOP_DECISION_OPEN.length - 1; length > 0; length -= 1) {
    if (value.endsWith(DESKTOP_DECISION_OPEN.slice(0, length))) return value.slice(0, -length).trimEnd();
  }
  return value;
}
