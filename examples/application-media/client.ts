import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFile, writeFile, mkdtemp, rm, open, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  CompanionInterfaceBroker,
  CompanionMediaError,
  type ApplicationMedia,
  type MediaPage,
  type MediaSelection,
  type MediaCandidate,
  type AgentClient,
} from "@companion/client-sdk";
import type { ToolSpec } from "@companion/client-sdk/contracts";
import { ensureEngine, COMPANION_RELEASE_PUBLIC_KEY } from "@companion/client-sdk/bootstrap";

function argument(value?: string) {
  if (!value) throw Error("Falta um argumento. Consulte README.md.");
  return value;
}

// Registered by the editor and included in the run only when the feature is active.
// Authorizations and raw media stay out of the model's tool catalog.
export const catalog: ToolSpec[] = [
  {
    name: "media_search",
    description:
      "Pesquisar vídeos. Use library primeiro. Use youtube só quando necessário e com termos públicos curtos. Mostre candidatos ao autor.",
    effect: "read",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["source", "query"],
      properties: {
        source: { type: "string", enum: ["library", "youtube"] },
        query: { type: "string", maxLength: 240 },
        cursor: { type: "string", maxLength: 256 },
      },
    },
  },
  {
    name: "media_acquire",
    description:
      "Solicitar uma cópia do vídeo escolhido pelo autor. Só use o ID de uma referência selecionada. O desktop pede confirmação e devolve um recibo.",
    effect: "external",
    evidenceKind: "note",
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["sourceId", "format"],
      properties: {
        sourceId: { type: "string", pattern: "^yt-[a-zA-Z0-9_-]{11}$" },
        format: { type: "string", enum: ["video"] },
      },
    },
  },
];

export const registration = (editor: "tinta" | "orbita") => ({
  product: "companion-app" as const,
  profile: "org.videomaker." + editor,
  workspace: "",
  providers: ["ollama" as const],
  hostTools: catalog.map((tool) => tool.name),
  toolCatalog: catalog,
});

type Selection = { sourceId: string; requestId: string };

export function tools(media: ApplicationMedia, selected?: Selection) {
  return {
    media_search: (input: Parameters<ApplicationMedia["media_search"]>[0]) => media.media_search(input),
    media_acquire: (input: { sourceId: string; format: "video" }) => {
      if (!selected || input.sourceId !== selected.sourceId) throw Error("Selecione o vídeo no editor.");
      return media.media_acquire({ ...input, requestId: selected.requestId });
    },
  };
}

// Pass this handler to waitForRun. choose() belongs to the author-facing editor.
// It must persist and reuse the UUID by run and call before replying to approval.
export function agentHandler(
  media: ApplicationMedia,
  runId: string,
  choose: (operation: string, sourceId: string) => Promise<Selection | undefined>,
  present: (page: MediaPage) => void,
) {
  const approved = new Map<string, Selection>();
  return async ({ kind, payload }: { kind: string; payload: unknown }) => {
    if(!payload || typeof payload!=="object" || Array.isArray(payload))throw Error("Pedido inválido.");
    const { tool, input, callId } = payload as { tool: string; input: unknown; callId: string };
    if (typeof callId !== "string" || !callId) throw Error("Identificador de ação ausente.");
    if (tool === "media_search" && kind === "tool") {
      const page = await media.media_search(input as MediaSelection);
      present(page);
      return {
        items: page.items.map(({ id, title, artist, advertisedDuration, measuredDurationMs, local }) => ({
          id,
          title,
          artist,
          advertisedDuration,
          measuredDurationMs,
          local,
        })),
        next: page.next,
      };
    }
    if (tool !== "media_acquire" || !input || typeof input !== "object" || Array.isArray(input)) return false;
    const target = input as Record<string, unknown>;
    if (
      typeof target.sourceId !== "string" ||
      target.format !== "video" ||
      Object.keys(target).some((k) => k !== "sourceId" && k !== "format")
    )
      return false;
    if (kind === "approval") {
      approved.delete(callId);
      const selected = await choose(runId + ":" + callId, target.sourceId);
      if (!selected || selected.sourceId !== target.sourceId) return false;
      approved.set(callId, selected);
      return true;
    }
    if (kind !== "tool") throw Error("Operação indisponível.");
    const selected = approved.get(callId);
    approved.delete(callId);
    const job = await tools(media, selected).media_acquire({ sourceId: target.sourceId, format: "video" });
    return media.wait(job.requestId);
  };
}

async function frames(media: ApplicationMedia, itemId: string, start: string, end: string, output: string) {
  const times = [Number(start), Number(end)];
  const item = await media.inspect(itemId);
  if (
    !times.every((t) => Number.isSafeInteger(t) && t >= 0) ||
    times[0] >= times[1] ||
    (item.measuredDurationMs !== undefined && times[1] >= item.measuredDurationMs)
  )
    throw Error("Use dois instantes crescentes em ms dentro do vídeo.");
  const dir = await mkdtemp(join(tmpdir(), "videomaker-"));
  try {
    const file = await open(join(dir, "input"), "wx", 0o600);
    try {
      for await (const bytes of media.stream(item)) await file.writeFile(bytes);
    } finally {
      await file.close();
    }
    await mkdir(output, { recursive: true, mode: 0o700 });
    for (const ms of times) {
      const frame = spawnSync(
        "ffmpeg",
        [
          "-nostdin",
          "-v",
          "error",
          "-protocol_whitelist",
          "file",
          "-format_whitelist",
          "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm",
          "-i",
          "input",
          "-ss",
          String(ms / 1000),
          "-an",
          "-frames:v",
          "1",
          "-f",
          "image2pipe",
          "-vcodec",
          "png",
          "pipe:1",
        ],
        { cwd: dir, timeout: 30000, maxBuffer: 64 * 1024 * 1024 },
      );
      if (frame.status !== 0 || !frame.stdout?.length) throw Error("Confira o ffmpeg e os tempos do trecho.");
      await writeFile(join(output, ms + ".png"), frame.stdout, { mode: 0o600, flag: "wx" });
    }
    return { itemId, startMs: times[0], endMs: times[1], frames: times.map((ms) => ms + ".png") };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function link(a: string, b: string) {
  const page = JSON.parse(await readFile(argument(a), "utf8")) as { items: MediaCandidate[] };
  const ref = page.items.find((row) => row.id === argument(b));
  if (
    !ref?.url ||
    !/^yt-[a-zA-Z0-9_-]{11}$/.test(ref.id) ||
    ref.url !== "https://www.youtube.com/watch?v=" + ref.id.slice(3)
  )
    throw Error("Referência inválida.");
  return { sourceId: ref.id, title: ref.title, url: ref.url };
}

export async function execute(client: AgentClient, args: string[], descriptor?: string) {
  const [command, a, b, c, d] = args;
  const media = await CompanionInterfaceBroker.media(client, descriptor);
  switch (command) {
    case "capabilities":
      return media.capabilities();
    case "authorize":
      if (a === "read") return media.authorize("read", argument(b));
      if (a === "library" || a === "youtube" || a === "acquire") return media.authorize(a);
      break;
    case "search":
      if (a === "library" || a === "youtube")
        return tools(media).media_search({ source: a, query: b ?? "", cursor: c });
      break;
    case "acquire": {
      const requestId = b ?? randomUUID();
      console.error(JSON.stringify({ requestId }));
      return tools(media, { sourceId: argument(a), requestId }).media_acquire({ sourceId: a, format: "video" });
    }
    case "status":
      return media.status(argument(a));
    case "wait":
      return media.wait(argument(a), (job) => console.error(JSON.stringify(job)));
    case "cancel":
      return media.cancel(argument(a));
    case "inspect":
      return media.inspect(argument(a));
    case "frames":
      return frames(media, argument(a), argument(b), argument(c), resolve(argument(d)));
  }
  throw Error("Comando inválido. Consulte README.md.");
}

async function main() {
  const [, , editor, ...args] = process.argv;
  if (editor !== "tinta" && editor !== "orbita") throw Error("Escolha tinta ou orbita.");
  if (args[0] === "link") {
    console.log(JSON.stringify(await link(argument(args[1]), argument(args[2])), null, 2));
    return;
  }
  const env = process.env;
  const dev = env.COMPANION_MEDIA_DEV === "1";
  const client = await ensureEngine({
    ...registration(editor),
    bundleDirectory: resolve(argument(env.COMPANION_ENGINE_BUNDLE)),
    activation: "defer",
    ...(dev
      ? { development: true, stateDirectory: resolve(argument(env.COMPANION_DEV_ENGINE_STATE_DIRECTORY)) }
      : { publicKey: COMPANION_RELEASE_PUBLIC_KEY }),
  });
  try {
    const info = await client.engineInfo();
    if (info.application?.profile !== registration(editor).profile || !info.capabilities.includes("app-media-v1"))
      throw new CompanionMediaError("incompatible");
    const result = await execute(client, args, dev ? argument(env.COMPANION_MEDIA_DESCRIPTOR) : undefined);
    console.log(JSON.stringify(result, null, 2));
    if (result && "status" in result && ["failed", "cancelled", "declined", "interrupted"].includes(result.status))
      process.exitCode = 2;
  } finally {
    client.close();
  }
}
if (require.main === module)
  main().catch((error) => {
    console.error(error instanceof CompanionMediaError ? error.code : error.message);
    process.exitCode = 1;
  });
