import { createHash, randomUUID } from "node:crypto";
import { PNG } from "pngjs";
import type { CreationRequest, CreationCommand } from "./contracts";

type Candidate = { id: string; hash: string; bytes: number; title: string; version: number };
type Preview = { request: CreationRequest; refs: Candidate[]; revision: string };
type Rpc = (input: CreationCommand, bytes?: Uint8Array) => Promise<unknown>;
type Confirm = (message: string, description: string, button: string) => Promise<void>;

const image = (b: Buffer) => ({ image_url: "data:image/png;base64," + b.toString("base64") });
const url = "https://api.openai.com/v1/";
export async function imageAccess(token: string, variants: readonly string[]) {
  const res = await fetch(url + "models", {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (!res.ok) throw Error("Consulta de variantes · HTTP " + res.status);
  const models = (await res.json()) as { data: { id: string }[] };
  return variants.filter((id) => models.data.some((m) => m.id === id));
}

async function loadRef(rpc: Rpc, i: Candidate) {
  const buf = Buffer.alloc(i.bytes);
  for (let offset = 0; offset < i.bytes; ) {
    const p = (await rpc({ action: "read", id: i.id, offset, length: 512 * 1024 })) as {
      data: string;
      end: number;
      total: number;
    };
    if (p.total !== i.bytes || p.end <= offset || buf.write(p.data, offset, "base64") !== p.end - offset)
      throw Error("Referência incompleta.");
    offset = p.end;
  }
  if (createHash("sha256").update(buf).digest("hex") !== i.hash) throw Error("A referência mudou.");
  return buf;
}

export async function sendImage(
  rpc: Rpc,
  confirm: Confirm,
  credentials: () => Promise<string>,
  guard: () => void,
  id: string,
  revision: string,
) {
  const preview = (await rpc({ action: "outbound", id })) as Preview;
  if (revision !== preview.revision) throw Error("Abra a prévia atualizada.");
  const { request: r, refs } = preview;
  if (!r.remoteModel || !r.quality || !r.format) throw Error("Confira os parâmetros externos.");
  const payload: Record<string, unknown> = {
    model: r.remoteModel,
    prompt: r.prompt,
    size: r.format,
    quality: r.quality,
    n: 1,
    output_format: "png",
  };
  const images = [];
  let original: PNG | undefined, mask: PNG | undefined;
  for (const ref of refs) {
    const bytes = await loadRef(rpc, ref);
    if (
      bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
      bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > 16e6
    )
      throw Error("Escolha uma referência PNG até 16 MP.");
    const img = PNG.sync.read(bytes);
    original ??= img;
    images.push(image(PNG.sync.write(img)));
  }
  if (images.length) payload.images = images;
  if (r.region && original) {
    const { width, height } = original;
    if (width + "x" + height !== r.format)
      throw Error("Use as dimensões da imagem base para proteger a área externa.");
    mask = new PNG({ width, height });
    mask.data.fill(255);
    for (const [l, t, right, bottom] of r.region) {
      for (let y = Math.floor(t * height); y < Math.floor(bottom * height); y++)
        for (let x = Math.floor(l * width); x < Math.floor(right * width); x++)
          mask.data[4 * (y * width + x) + 3] = 0;
    }
    if (!mask.data.some((v, i) => i % 4 === 3 && !v)) throw Error("Máscara vazia.");
    payload.mask = image(PNG.sync.write(mask));
  }
  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body) > 48 * 1024 * 1024) throw Error("Reduza as referências.");
  await confirm(
    "Enviar uma vez à OpenAI? Pode haver cobrança.",
    [
      r.remoteModel + " · " + r.format + " · " + r.quality + " · 1 PNG · api.openai.com",
      ...refs.map((i) => i.title + " · v" + i.version + " · " + i.hash.slice(0, 12)),
      mask ? "Máscara de edição incluída" : "Sem máscara",
      r.prompt,
    ].join("\n"),
    "Autorizar este envio",
  );
  guard();
  const token = await credentials();
  guard();
  await rpc({ action: "begin-send", id, revision });
  try {
    guard();
    const response = await fetch(url + "images/" + (images.length ? "edits" : "generations"), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(600000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        "X-Client-Request-Id": randomUUID(),
      },
      body,
    });
    if (!response.ok) throw Error("OpenAI · HTTP " + response.status);
    const json = (await response.json()) as { data?: { b64_json: string }[] };
    const png = Buffer.from(json.data?.[0]?.b64_json ?? "", "base64");
    if (png.length > 32 * 1024 * 1024 || png.readUInt32BE(16) * png.readUInt32BE(20) > 16e6)
      throw Error("Resposta inválida.");
    const result = PNG.sync.read(png);
    if (result.width + "x" + result.height !== r.format)
      throw Error("Resposta com formato diferente do escolhido.");
    if (mask && original) {
      if (result.width !== original.width || result.height !== original.height)
        throw Error("Ajuste o formato à base antes do retoque.");
      for (let i = 0; i < result.data.length; i += 4)
        if (mask.data[i + 3]) original.data.copy(result.data, i, i, i + 4);
    }
    return await rpc(
      { action: "finish-send", id, transferId: "new", receipt: response.headers.get("x-request-id") ?? "" },
      PNG.sync.write(result),
    );
  } catch (error) {
    await rpc({ action: "fail-send", id }).catch(() => {});
    throw error;
  }
}
