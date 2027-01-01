import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Store } from "../packages/agent-service/src/store";
import { AgentService } from "../packages/agent-service/src/service";
import { namespace } from "../packages/agent-service/src/security";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { CreationVault } from "../packages/agent-service/src/creation";
import { CreationExecutor, normalize } from "../packages/agent-service/src/creation-executor";
import {
  creationControls,
  creationRequest,
  engines,
  type CreationRequest,
  type CreationCommand,
} from "../packages/contracts/src/creation";
import { environmentGroups } from "../packages/agent-core/src/environment-profiles";
import { capabilityCatalog } from "../packages/agent-core/src/capability-discovery";

const assets = resolve("packages/agent-service/creation");
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iZ1sAAAAASUVORK5CYII=",
  "base64",
);
const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
class FixtureExecutor extends CreationExecutor {
  count = 0;
  override catalog(k?: keyof typeof engines) {
    return super.catalog(k).map((c) => ({ ...c, ready: true }));
  }
  override async run(r: CreationRequest, files: Record<string, string>, stage: string, signal: AbortSignal) {
    this.count++;
    mkdirSync(stage, { recursive: true });
    if (r.prompt === "block")
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    signal.throwIfAborted();
    if (r.engine === "ltx" && r.frames === 2160) {
      const outputs = [
        ...Array.from({ length: 18 }, (_, i) => "part-" + (i + 1) + ".mp4"),
        "sequence.json",
        "take.mp4",
      ].map((file) => {
        const content = file.endsWith(".json") ? "{}" : "fixture";
        writeFileSync(join(stage, file), content);
        return { file, title: file, digest: digest(content) };
      });
      writeFileSync(join(stage, "complete.json"), JSON.stringify(outputs));
      return;
    }
    writeFileSync(join(stage, "image.png"), png);
    if (r.engine === "slice") writeFileSync(join(stage, "clip.mp4"), "synthetic");
    writeFileSync(
      join(stage, "complete.json"),
      JSON.stringify([
        ...(r.engine === "slice"
          ? [{ title: "Trecho sem áudio", file: "clip.mp4", digest: digest("synthetic") }]
          : []),
        { title: "Imagem", file: "image.png", digest: digest(png) },
      ]),
    );
  }
}
function project(t: import("node:test").TestContext) {
  const root = mkdtempSync(join(tmpdir(), "art-test-"));
  const store = new Store(join(root, "test.db"));
  const executor = new FixtureExecutor(assets, root);
  const vault = new CreationVault(store, root, assets, executor);
  t.after(async () => {
    await vault.close();
    store.close();
    rmSync(root, { force: true, recursive: true });
  });
  const owner = { thread: "alpha", run: randomUUID(), message: randomUUID() };
  const rpc = (c: CreationCommand, scope = "a") =>
    vault.dispatch(scope, creationControls.parse(c), () => png, "user");
  const make = (props: Record<string, unknown> = {}, who = owner, op: string = randomUUID(), scope = "a") =>
    vault.invoke(
      scope,
      who,
      "artifact_generate",
      { title: "Cena", engine: "flux", prompt: "A wooden bridge", ...props },
      op,
      new AbortController().signal,
    );
  const item = async (id: string) => (await rpc({ action: "inspect", id })) as any;
  const review = async (id: string, state: "accepted" | "hold" | "discarded") => {
    const i = await item(id);
    return rpc({ action: "review", change: { state, ids: [id], expected: [i.revision] } });
  };
  return { store, owner, rpc, item, review, make, vault, executor, root };
}
test("artefatos · contrato e descoberta por resultado em todos os modos", () => {
  for (const environment of ["assistant", "creation", "game-design", "media"] as const) {
    const ids = new Set(["artifact_generate", "artifact_search", "creation_catalog", "ask_user"]);
    const groups = environmentGroups(environment, "").filter((g) => g.id === "creation" || g.id === "core");
    const graph = capabilityCatalog(groups, ids);
    assert.equal(graph.allows("artifact_generate", graph.active({}, [])), environment === "creation");
    assert.equal(
      graph.allows("artifact_generate", graph.active({ requiredEvidence: "artifact_effect" }, [])),
      true,
    );
  }
  assert.throws(() =>
    creationControls.parse({ action: "read", id: randomUUID(), offset: 0, length: 9000000 }),
  );
  assert.throws(() => creationRequest.parse({ engine: "flux", title: "ab", files: { base: "/etc/test" } }));
  assert.throws(() =>
    normalize(
      creationRequest.parse({ engine: "ltx", title: "Cena", prompt: "p", inputs: { guide: randomUUID() } }),
    ),
  );
});
test("artefatos · repetição, seleção, versão, retenção, isolamento e descarte", async (t) => {
  const { executor, vault, rpc, item, review, make, owner } = project(t);
  const op = randomUUID();
  const a = await make({}, owner, op);
  const id = a.ids![0]!;
  assert.deepEqual(a, await make({}, owner, op));
  assert.equal(executor.count, 1);
  const initial = await item(id);
  assert.equal(initial.state, "inbox");
  assert.equal(initial.id, id);
  assert.equal(initial.thread, owner.thread);
  await assert.rejects(rpc({ action: "inspect", id }, "b"));
  assert.deepEqual(await rpc({ action: "list", filter: {} }, "b"), { items: [], until: undefined });
  const who = { ...owner, thread: "beta", run: randomUUID() };
  await assert.rejects(make({ inputs: { base: id } }, who));
  await review(id, "accepted");
  assert.match(
    (
      await vault.invoke(
        "a",
        who,
        "artifact_search",
        { query: "Cena" },
        "search",
        new AbortController().signal,
      )
    ).detail,
    new RegExp(id),
  );
  const second = await make({ inputs: { base: id }, variationOf: id }, who);
  assert.equal((await item(second.ids![0]!)).version, 2);
  await review(id, "hold");
  await assert.rejects(make({ inputs: { base: id } }, who));
  await assert.rejects(rpc({ action: "review", change: { ids: [id], state: "accepted", expected: [1] } }));
  await rpc({ action: "attach", id, thread: who.thread });
  assert.equal(vault.bind("a", who).length, 1);
  assert.equal((await make({ inputs: { base: id } }, who)).ok, true);
  assert.equal((await item(id)).state, "hold");
  await assert.rejects(make({ inputs: { base: id } }, { ...who, run: randomUUID() }));
  await review(id, "discarded");
  await assert.rejects(rpc({ action: "read", id, offset: 0, length: 1024 }));
  assert.equal((await item(second.ids![0]!)).version, 2);
});
test("artefatos · guia autorizado somente no pedido e intervalo confirmados", async (t) => {
  const { rpc, vault, make, owner, review } = project(t);
  const { id } = (await rpc({
    action: "import",
    title: "Teste",
    kind: "video",
    transferId: "fake",
    thread: owner.thread,
  })) as any;
  const clip = { engine: "slice", start: 24, frames: 8, inputs: { clip: id } };
  await assert.rejects(make(clip));
  await rpc({ action: "guide", id, thread: owner.thread, start: 24, frames: 8 });
  vault.bind("a", owner);
  await assert.rejects(make({ ...clip, start: 0 }));
  const output = await make(clip);
  assert.equal(output.ids?.length, 2);
  assert.equal(new Set(output.ids).size, 2);
  const base = (await make()).ids![0]!;
  await review(base, "accepted");
  const move = { engine: "camera", frames: 8, inputs: { base, clip: output.ids![0] } };
  await assert.rejects(make(move), /câmera/);
  await rpc({ action: "guide", id, thread: owner.thread, start: 24, frames: 8, usage: "camera" });
  const run = { ...owner, run: randomUUID() };
  vault.bind("a", run);
  const other = await make(clip, run);
  const recut = other.ids![0]!;
  await assert.rejects(make({ engine: "depth", frames: 8, inputs: { clip: recut } }, run), /câmera/);
  const request = { ...move, inputs: { base, clip: recut } };
  assert.equal((await make(request, run)).ok, true);
  await rpc({ action: "revoke", id });
  await assert.rejects(make(request, run), /autorizado/);
  await assert.rejects(make(clip, { ...owner, run: randomUUID() }));
});
test("artefatos · revisão atômica e compartilhamento explícito", async (t) => {
  const { rpc, item, make, review } = project(t);
  const a = (await make()).ids![0]!,
    b = (await make({ seed: 3 })).ids![0]!;
  await assert.rejects(rpc({ action: "review", change: { ids: [a, b], state: "hold", expected: [1, 2] } }));
  assert.equal((await item(a)).state, "inbox");
  await assert.rejects(rpc({ action: "share", id: b }));
  await review(b, "accepted");
  await rpc({ action: "share", id: b });
  const shared = ((await rpc({ action: "shared" }, "b")) as any).items[0];
  assert.notEqual(shared.id, b);
  const copy = (await rpc({ action: "copy", id: shared.id }, "b")) as any;
  assert.notEqual(copy.id, shared.id);
  assert.equal(((await rpc({ action: "inspect", id: copy.id }, "b")) as any).hash, (await item(b)).hash);
});
test("artefatos · recuperação persistente, sem duplicar uma saída validada", async (t) => {
  const { store, make, vault, owner, executor, root, rpc } = project(t);
  const call = randomUUID(),
    completed = await make({}, owner, call);
  await vault.close();
  const other = new CreationVault(store, root, assets, executor);
  t.after(() => other.close());
  const receipt = await other.invoke(
    "a",
    owner,
    "artifact_generate",
    { title: "Cena", engine: "flux", prompt: "A wooden bridge" },
    call,
    new AbortController().signal,
  );
  assert.deepEqual(receipt.ids, completed.ids);
  assert.equal(executor.count, 1);
  assert.equal(((await rpc({ action: "list", filter: {} })) as any).items.length, 1);
});

test("artefatos · interrupção entre validação e publicação, reabrir uma vez e rejeitar adulteração", async (t) => {
  const { store, owner, executor, root, make, vault } = project(t);
  const a = randomUUID(),
    b = randomUUID(),
    c = randomUUID();
  const operation = async (call: string) => {
    const result = await make({}, owner, call);
    const stage = join(root, "artifacts", digest("a"), "stage", result.job!);
    mkdirSync(stage, { recursive: true });
    writeFileSync(join(stage, "image.png"), png);
    writeFileSync(
      join(stage, "complete.json"),
      JSON.stringify([{ file: "image.png", title: "Imagem", digest: digest(call === b ? "bad" : png) }]),
    );
    store.db.prepare("DELETE FROM creation_items WHERE id=?").run(result.ids![0]!);
    store.db
      .prepare("UPDATE creation_jobs SET data=json_set(data,'$.status',?,'$.items',json('[]')) WHERE id=?")
      .run(call === c ? "cancelled" : "working", result.job!);
  };
  for (const call of [a, b, c]) await operation(call);
  await vault.close();
  const reopened = new CreationVault(store, root, assets, executor);
  t.after(() => reopened.close());
  reopened.recover();
  const repeat = (call: string) =>
    reopened.invoke(
      "a",
      owner,
      "artifact_generate",
      { title: "Cena", engine: "flux", prompt: "A wooden bridge" },
      call,
      new AbortController().signal,
    );
  const results = await Promise.all([repeat(a), repeat(a), repeat(b), repeat(c)]);
  assert.deepEqual(results[0]!.ids, results[1]!.ids);
  assert.equal(results[0]!.ids?.length, 1);
  assert.equal(results[2]!.ok, false);
  assert.equal(JSON.parse(results[3]!.detail).state, "cancelled");
  assert.equal(executor.count, 3);
});

test("artefatos · envio individual com prévia vinculada e sem repetição após reinício", async (t) => {
  const { owner, make, store, executor, root, rpc, vault } = project(t);
  const req = {
    engine: "openai",
    remoteModel: creationRequest.shape.remoteModel.unwrap().options[0],
    format: "1024x1024",
    quality: "low",
  };
  await assert.rejects(make(req,owner),/Ative o modelo/);
  await rpc({action:"prefer",task:"create",model:req.remoteModel!});
  const result = await make(req, owner);
  assert.equal(result.ok, false);
  assert.equal(executor.count, 0);
  const id = result.job!;
  const { revision } = (await rpc({ action: "outbound", id })) as { revision: string };
  const send = { action: "begin-send" as const, id, revision };
  await assert.rejects(rpc({ ...send, revision: "x".repeat(64) }));
  await assert.rejects(rpc(send, "b"));
  await rpc(send);
  await assert.rejects(rpc(send));
  await vault.close();
  const other = new CreationVault(store, root, assets, executor);
  t.after(() => other.close());
  other.recover();
  await assert.rejects(other.dispatch("a", creationControls.parse(send)));
  assert.equal(executor.count, 0);
});

test("artefatos · recusar e cancelar repetição preserva a galeria local", async (t) => {
  const { rpc, make, owner } = project(t);
  const call = randomUUID();
  const r = {
    engine: "openai",
    remoteModel: creationRequest.shape.remoteModel.unwrap().options[0],
    format: "1024x1024",
    quality: "low",
  };
  await rpc({action:"prefer",task:"create",model:r.remoteModel!});
  const result = await make(r, owner, call);
  await rpc({ action: "cancel", id: result.job! });
  await assert.rejects(rpc({ action: "outbound", id: result.job! }));
  assert.equal((await make(r, owner, call)).ok, false);
  assert.equal(((await rpc({ action: "list", filter: {} })) as any).items.length, 0);
});

test("artefatos · perfil ausente preserva um pedido único e retoma após instalação explícita", async (t) => {
  const { rpc, make, owner, executor } = project(t);
  let installed = false;
  const versions = executor.catalog.bind(executor);
  executor.catalog = (k) => versions(k).map((c) => ({ ...c, ready: installed }));
  executor.install = async () => {
    installed = true;
  };
  const op = randomUUID();
  const pending = await make({}, owner, op);
  assert.equal(pending.ok, false);
  assert.equal(executor.count, 0);
  await assert.rejects(rpc({ action: "install", engine: "camera", source: "/fake", resume: pending.job! }));
  await rpc({ action: "install", engine: "flux", source: "/fake", resume: pending.job! });
  for (let i = 0; i < 30; i++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (((await rpc({ action: "jobs" })) as any).every((v: any) => v.status === "complete")) break;
  }
  const completed = await make({}, owner, op);
  assert.equal(completed.ok, true);
  assert.equal(pending.job, completed.job);
  assert.equal(executor.count, 1);
});

test("artefatos · nenhuma instalação ou envio fora do perfil autorizado", async (t) => {
  const { make, owner, rpc } = project(t);
  await assert.rejects(rpc({ action: "install", engine: "openai", source: "/fake" }));
  const request = {
    engine: "openai",
    remoteModel: creationRequest.shape.remoteModel.unwrap().options[0],
    format: "1024x1024",
    quality: "low",
  };
  await rpc({action:"prefer",task:"create",model:request.remoteModel!});
  const id = (await make(request, owner)).job!;
  const { revision } = (await rpc({ action: "outbound", id })) as { revision: string };
  await assert.rejects(rpc({ action: "finish-send", id, transferId: "a", receipt: "stub" }));
  await rpc({ action: "begin-send", id, revision });
  const res = (await rpc({ action: "finish-send", id, transferId: "a", receipt: "stub" })) as {
    engine: string;
    state: string;
  };
  assert.equal(res.engine, "openai");
  assert.equal(res.state, "inbox");
  await assert.rejects(rpc({ action: "finish-send", id, transferId: "a", receipt: "stub" }));
});

test("artefatos · recibo pesquisável nas entradas da rodada, UUID exato e estados de revisão", async (t) => {
  const { vault, owner, make, review, item, executor } = project(t);
  const created = await make();
  const id = created.ids![0]!;
  const find = async (query: string, who = owner, scope = "a") => {
    const result = await vault.invoke(
      scope,
      who,
      "artifact_search",
      { query },
      randomUUID(),
      new AbortController().signal,
    );
    return JSON.parse(result.detail);
  };
  assert.equal(JSON.parse(created.detail).items[0].state, "inbox");
  assert.equal((await find(id))[0].state, "inbox");
  assert.equal((await find("Cena"))[0].id, id);
  assert.deepEqual(await find(id, { ...owner, run: randomUUID() }), []);
  assert.deepEqual(await find(id, { ...owner, thread: "beta" }), []);
  assert.deepEqual(await find(id, owner, "b"), []);
  assert.equal((await item(id)).state, "inbox");
  assert.equal(executor.count, 1);
  for (let n = 0; n < 21; n++) await make({ title: "Cenário " + n });
  assert.equal((await find(id))[0].id, id);
  await review(id, "accepted");
  assert.equal((await find(id, { ...owner, run: randomUUID() }))[0].state, "accepted");
  await review(id, "hold");
  assert.deepEqual(await find(id), []);
  await review(id, "discarded");
  assert.deepEqual(await find(id), []);
});

test("artefatos · LTX exige duas imagens selecionadas e distingue o vídeo guia", async (t) => {
  const { make, review } = project(t);
  const base = (await make()).ids![0]!;
  const endFrame = (await make()).ids![0]!;
  const shot = (engine: string, inputs: Record<string, string>) =>
    normalize(creationRequest.parse({ engine, title: "Cena", prompt: "bridge", inputs }));
  assert.deepEqual(shot("ltx", { base, endFrame }).inputs, { base, endFrame });
  assert.throws(() => shot("ltx", { endFrame }));
  assert.throws(() => shot("ltx", { base, endFrame, guide: randomUUID() }));
  assert.throws(() => shot("wan", { base, endFrame }));
  const video = { engine: "ltx", inputs: { base, endFrame } };
  await review(base, "accepted");
  await assert.rejects(make(video));
  await review(endFrame, "accepted");
  await assert.rejects(
    make({ engine: "ltx", inputs: { base, guide: endFrame }, roles: "p", cameraSource: "fixed" }),
    /endFrame/,
  );
  assert.equal((await make(video)).ok, true);
  await review(endFrame, "hold");
  await assert.rejects(make(video));
});


test("vídeo · direção temporal por modelo e planejamento por passagem", async (t) => {
  const { vault, owner } = project(t);
  const catalog = await vault.invoke("a", owner, "creation_catalog", {}, randomUUID(), new AbortController().signal);
  const data = JSON.parse(catalog.detail);
  const focused = await vault.invoke("a", owner, "creation_catalog", { engine: "ltx" }, randomUUID(), new AbortController().signal);
  const [profile] = JSON.parse(focused.detail);
  assert.ok(profile.operations.controls.some((op: { fields: string[] }) => op.fields?.includes("keyframeAt")));
  assert.match(data.videoDirection, /segmentPrompts/);
  assert.match(data.available.find((p: { engine: string }) => p.engine === "ltx").guide, /beats/);
  const request = (args: Record<string, unknown>) =>
    normalize(creationRequest.parse({ engine: "ltx", title: "Tomada", prompt: "Stable camera.", frames: 97, ...args }));
  const beats = ["A figure stands up.", "The figure walks away."];
  const segmentPrompts = [...beats, "Empty room."];
  assert.deepEqual(request({ beats }).beats, beats);
  assert.throws(() => request({ beats: ["  ", "motion"] }));
  assert.throws(() => request({ beats, engine: "wan" }));
  assert.throws(() => request({ beats, frames: 121 }));
  assert.throws(() => request({ beats, frames: 48 }));
  assert.throws(() => request({ beats, inputs: { guide: randomUUID(), base: randomUUID() } }));
  assert.throws(() => request({ beats, prompt: "x".repeat(1800) }));
  assert.throws(() => request({ segmentPrompts, frames: 120 }));
  assert.throws(() => request({ engine: "depth", frames: 360, segmentPrompts }));
  assert.throws(() => request({ frames: 168, segmentPrompts }), /2 instruções/);
  for (const engine of ["ltx", "wan"]) {
    const planned = request({ engine, frames: 264, segmentPrompts });
    assert.deepEqual(planned.segmentPrompts, segmentPrompts);
    assert.equal(planned.steps, engine === "ltx" ? 8 : 12);
  }
});

test("vídeo · separar som, guia, pose e edição e rejeitar controles ignorados", () => {
  const shot = (options: Record<string, unknown>) =>
    normalize(creationRequest.parse({ engine: "ltx", title: "Versão", prompt: "A hand opens a door.", ...options }));
  const base = randomUUID(), guide = randomUUID(), keyframe = randomUUID(), clip = randomUUID();
  const controlled = { inputs: { base, guide }, cameraSource: "fixed", roles: "one figure at left" };
  assert.equal(shot({ ...controlled, controlStrength: 0.85 }).controlStrength, 0.85);
  assert.equal(shot({ inputs: { base, keyframe }, keyframeAt: 20 }).keyframeAt, 20);
  for (const motion of ["relative", "canny", "luminance"])
    assert.equal(shot({ engine: "depth", inputs: { clip }, motion }).motion, motion);
  assert.equal(shot({ nativeAudio: true, frames: 113 }).nativeAudio, true);
  assert.equal(shot({ engine: "a2v", inputs: { audio: randomUUID(), base }, start: 2, frames: 25 }).steps, 8);
  assert.equal(shot({ engine: "retake", inputs: { clip }, start: 8, frames: 32 }).start, 8);
  assert.equal(shot({ engine: "extend", inputs: { clip }, frames: 96 }).frames, 96);
  for (const invalid of [
    { nativeAudio: true, frames: 120 }, { ...controlled, nativeAudio: true },
    { ...controlled, roles: "  " }, { ...controlled, beats: ["start", "stop"] },
    { ...controlled, inputs: { base, guide, keyframe }, keyframeAt: 12 },
    { controlStrength: 0.4 }, { cameraSource: "fixed" }, { motion: "canny" },
    { inputs: { keyframe }, keyframeAt: 48 }, { keyframeStrength: 0.5 },
    { engine: "retake", inputs: { clip }, frames: 97 },
    { engine: "extend", inputs: { clip }, start: 1, frames: 32 },
    { engine: "extend", inputs: { clip }, frames: 49 },
    { engine: "a2v", inputs: {} }, { engine: "a2v", inputs: { audio: randomUUID() }, frames: 104 },
    { steps: 7 }, { guidance: 5 }, { negative: "blur" }, { strength: 0.1 },
  ]) assert.throws(() => shot(invalid), JSON.stringify(invalid));
});

test("vídeo · duração exata a 24 fps e limites de cada perfil", () => {
  const shot = (engine: string, frames: number) =>
    normalize(creationRequest.parse({ title: "Cena", engine, frames, prompt: "motion" }));
  for (const engine of ["ltx", "wan"]) {
    for (const frames of [49, 121, 145, 168, 240, 1440, 2160])
      assert.equal(shot(engine, frames).frames, frames);
    assert.throws(() => shot(engine, 2176));
    assert.throws(() => shot(engine, 151));
  }
  assert.equal(shot("wan", 148).frames, 148);
  assert.throws(() => shot("ltx", 148));
  assert.throws(() => shot("wan", 48));
  assert.throws(() => shot("flux", 2160));
  assert.throws(() => creationRequest.parse({ engine: "ltx", title: "Cena", sequencePart: true }));
});

test("vídeo · uma sequência produz um recibo recuperável e não repete o trabalho", async (t) => {
  const { make, owner, executor } = project(t);
  const call = randomUUID();
  const input = { engine: "ltx", frames: 2160 };
  const first = await make(input, owner, call);
  const replay = await make(input, owner, call);
  assert.equal(first.ok, true);
  assert.deepEqual(first.ids, replay.ids);
  assert.equal(executor.count, 1);
  assert.equal(first.ids?.length, 20);
  assert.equal(JSON.parse(first.detail).frames, 2160);
  const receipt = JSON.parse(first.detail);
  assert.equal(receipt.finalVideoId, first.ids!.at(-1));
  assert.equal(receipt.items.at(-1).stage, "take.mp4");
});

test("direção · emenda condicionada, intervalo e concessão identificada",()=>{
 const inputs={base:randomUUID(),guide:randomUUID(),endFrame:randomUUID()};
 const preview={...example,concession:"O guia termina no meio",controls:[
   {effect:"motion",intent:"Curva",rule:"guide",input:"guide",interval:[0,25]},
   {effect:"arrival",intent:"Alcançar o fim",rule:"preserve",input:"endFrame",interval:[24,49]}]};
 const shot=(overrides:Record<string,unknown>={})=>normalize(creationRequest.parse({title:"Percurso",prompt:"Moving light",engine:"ltx",inputs,
   frames:49,width:192,height:128,handoffAt:24,handoffPrompts:["Rise","Settle"],cameraSource:"fixed",roles:"signal",brief:preview,...overrides}));
 assert.equal(shot().handoffAt,24);
 const edit=(extra:object={})=>normalize(creationRequest.parse({title:"Corte",engine:"camera",inputs:{base:inputs.base,endFrame:inputs.endFrame},cutAt:12,frames:24,...extra}));
 assert.equal(edit().cutAt,12);
 for(const args of [{cutAt:undefined},{cutAt:23},{engine:"wan"},{inputs:{base:inputs.base}},{inputs:{...inputs,clip:randomUUID()}}])assert.throws(()=>edit(args));
 assert.throws(()=>normalize(creationRequest.parse({title:"Corte",engine:"compose",inputs:{clip:inputs.base}})),/replacement/);
 for(const bad of [{handoffAt:20},{handoffAt:undefined},{handoffPrompts:["só um"]},{brief:example},
    {brief:{...preview,controls:[{...preview.controls[0],interval:[0,49]}]}},
    {engine:"wan"},{frames:161},{adapterScale:0},{nativeAudio:true}])assert.throws(()=>shot(bad));
});
const example = {
  summary:"Duas formas no horizonte",
  controls:[{effect:"light",intent:"Conservar o contraluz",rule:"preserve"}],
  recommendation:"Manter o plano aberto",
  stage:"preview",
};
test("direção · descobrir efeitos sem assumir conteúdo, tarefa, fornecedor ou prova",async t=>{
 const {vault,owner,rpc}=project(t);
 const catalog=async(input:unknown={},scope="a")=>JSON.parse((await vault.invoke(scope,owner,"creation_catalog",input,randomUUID(),new AbortController().signal)).detail);
 const initial=await catalog({effects:["motion","arrival","hdr","trajectory"]});
 assert.ok(initial.staged);
 assert.equal(initial.routes.find((x:any)=>x.goal==="hdr").candidates.length,0);
 assert.equal(initial.priority.create,"local");
 assert.ok(!JSON.stringify(initial).includes(creationRequest.shape.remoteModel.unwrap().options[0]!));
 assert.equal((await catalog({engine:"openai"})).length,0);
 const one=creationRequest.shape.remoteModel.unwrap().options[0]!;
 await rpc({action:"prefer",task:"edit",model:one});
 assert.deepEqual((await catalog()).priority,{create:"local",edit:one});
 assert.deepEqual((await catalog({engine:"openai"}))[0].guideVariants,[one]);
 assert.equal((await catalog({},"b")).priority.edit,"local");
 assert.equal((await catalog({effects:["still"]})).available.some((x:any)=>x.engine==="wan"),false);
});

test("direção · cena, conflito de revisão, reuso explícito e suspensão",async t=>{
 const {owner,vault,rpc,review,make,item}=project(t);
 const id=(await make({brief:example})).ids![0]!;
 const plan=(await item(id)).brief;
 const save={action:"direct" as const,thread:owner.thread,expected:0,plan};
 await assert.rejects(rpc({...save,source:id}));
 await review(id,"accepted");
 await rpc({...save,source:id});
 await assert.rejects(rpc(save));
 assert.equal(vault.direction("a",owner.thread).current.plan?.scene,plan.scene);
 assert.equal(vault.direction("a","else").current.plan,null);
 assert.equal(vault.direction("b",owner.thread).current.plan,null);
 await assert.rejects(make({brief:{...plan,stage:"final",decision:"qual versão?"}}));
 await rpc({...save,source:id,scopeOfChoice:"project"});
 assert.equal(vault.direction("a","else").project?.source,id);
 await review(id,"hold");
 assert.equal(vault.direction("a","else").project?.plan,null);
 assert.equal(vault.direction("a",owner.thread).current.plan,null);
 assert.equal(vault.direction("a",owner.thread).current.revision,1);
});

test("direção · a imagem remota volta a exigir um pedido após desligar e ligar",async t=>{
 const {rpc,make}=project(t);
 const request={engine:"openai",remoteModel:creationRequest.shape.remoteModel.unwrap().options[0]!,format:"1024x1024",quality:"low"};
 await rpc({action:"prefer",task:"create",model:request.remoteModel});
 const job=(await make(request)).job!;
 const {revision}=await rpc({action:"outbound",id:job}) as {revision:string};
 await rpc({action:"prefer",task:"create",model:null});
 await assert.rejects(rpc({action:"outbound",id:job}));
 await rpc({action:"prefer",task:"create",model:request.remoteModel});
 await assert.rejects(rpc({action:"begin-send",id:job,revision}));
});

test("direção · validar papéis, operação, intervalo e decisão pendente",()=>{
 const clip=randomUUID(),audio=randomUUID();
 const plan={engine:"finish",title:"Marcação",inputs:{clip,audio},region:[[.1,.1,.25,.25]],frames:72,finish:{operation:"timing",event:"last"}};
 const submit=(r:object)=>normalize(creationRequest.parse({...plan,...r}));
 assert.equal(submit({}).finish?.event,"last");
 for(const r of [
  {region:[]}, {inputs:{clip}}, {start:2159},
  {finish:{operation:"trajectory",points:[[0,0],[1,1]]}},
  {brief:{...example,decision:"Confirmar?",stage:"final"}},
  {brief:{...example,controls:[{...example.controls[0],input:"guide"}]}},
  {brief:{...example,controls:[{...example.controls[0],interval:[9,8]}]}},
 ])assert.throws(()=>submit(r));
});

test("editor · escopo da conversa, versão e máscara fixadas no envio",async t=>{
  const {vault,owner,make,item,executor,review}=project(t);
  const id=(await make()).ids![0]!;
  const source=await item(id);
  const selection={
    id,hash:source.hash,revision:source.revision,usage:"edit" as const,width:1,height:1,
    start:0,frames:1,margin:0,feather:0,invert:false,
    strokes:[{tool:"box" as const,protect:false,radius:.02,keys:[{at:0,points:[[0,0],[1,1]] as [number,number][]}]}],
  };
  const user={...owner,run:randomUUID()};
  assert.throws(()=>vault.bind("b",user,selection));
  assert.throws(()=>vault.bind("a",user,{...selection,hash:"0".repeat(64)}));
  const context=vault.bind("a",user,selection);
  assert.match(JSON.stringify(context),/editSelection/);
  assert.doesNotMatch(JSON.stringify(context),/points|strokes|[0-9a-f]{64}/);
  const edit={editSelection:true,inputs:{base:id}};
  await assert.rejects(make({inputs:{base:id}},user));
  await assert.rejects(make({...edit,engine:"openai"},user));
  await assert.rejects(make({...edit,region:[[0,0,1,1]]},user));
  await assert.rejects(make(edit,{...user,run:randomUUID()}));
  await assert.rejects(make({...edit,selection},user));
  selection.margin=2;
  assert.throws(()=>vault.bind("a",user,selection));
  const out=await make(edit,user);
  const result=await item(out.ids!.at(-1)!);
  assert.equal(result.version,source.version+1);
  assert.equal(result.request.selection.margin,0);
  assert.equal(result.request.selection.hash,source.hash);
  assert.equal(executor.count,2);
  await review(id,"hold");
  await assert.rejects(make(edit,user));
  assert.throws(()=>vault.bind("a",{...user,run:randomUUID()},selection));
});
test("editor · gramática de máscara, limites do trecho e autorização de guia",async t=>{
  const {vault,owner,make,rpc,item}=project(t);
  const id=(await make()).ids![0]!;
  const info=await item(id);
  const selection={
    id,hash:info.hash,revision:info.revision,usage:"edit",width:1,height:1,start:0,frames:1,
    margin:0,feather:0,invert:false,strokes:[{tool:"box",protect:false,radius:.02,keys:[{at:0,points:[[0,0],[1,1]]}]}]
  };
  const parse=(m:unknown)=>creationControls.parse({action:"editor-preview",thread:owner.thread,op:randomUUID(),selection:m,operation:"sd",prompt:"cinza"});
  assert.throws(()=>parse({...selection,strokes:[{...selection.strokes[0],protect:true}]}));
  assert.throws(()=>parse({...selection,start:2159,frames:2}));
  assert.throws(()=>parse({...selection,strokes:[{...selection.strokes[0],keys:[{at:1,points:[[0,0],[1,1]]}]}]}));
  const preview=creationControls.parse({action:"editor-mask",thread:owner.thread,at:0,selection});
  await assert.rejects(rpc(preview,"b"));
  await assert.rejects(rpc(creationControls.parse({...preview,at:7})));
  assert.throws(()=>creationControls.parse({...preview,path:"/tmp/example"}));
  const command=parse(selection);
  assert.ok(await rpc(command));
  assert.equal((await rpc(command) as any).id,(await rpc(command) as any).id);
  const imported=(await rpc({action:"import",title:"Guia",kind:"video",transferId:"original",thread:owner.thread})) as any;
  const ref=await item(imported.id);
  await assert.rejects(rpc({action:"editor-frame",id:ref.id,thread:owner.thread,revision:ref.revision,at:0}));
  await assert.rejects(rpc({action:"editor-contour",id:ref.id,thread:owner.thread,hash:ref.hash,
    revision:ref.revision,width:128,height:128,at:0,until:10,box:[[0,0],[.8,.8]]}));
  assert.throws(()=>vault.bind("a",owner,{...selection,id:ref.id,revision:ref.revision,hash:ref.hash,frames:16} as any));
});


test("editor · a rodada de chat recebe a referência fixada e a próxima não herda autorização", async t=>{
  const folder = mkdtempSync(join(tmpdir(),"companion-visual-"));
  const store = new Store(join(folder,"metadata.sqlite"));
  const service = new AgentService(store,folder);
  const registration = {id:"visual",product:"companion-mac" as const,profile:"fixture",
    workspace:folder,providers:["ollama" as const],hostTools:[]};
  const scope=namespace(registration);
  const vault = new CreationVault(store,folder,assets);
  const api=(method:string,input:unknown={})=>service.dispatch(registration,method,input,"fixture");
  const seen:string[]=[];
  class EditorModel extends BaseChatModel {
    _llmType(){return "editor-fixture"}
    bindTools(){return this}
    async _generate(messages: BaseMessage[]){
      seen.push(messages.map(m=>m.text).join("\n"));
      const message=new AIMessage("Posso alterar o centro da seleção e preservar o restante da imagem.");
      return {generations:[{message,text:message.text}]};
    }
  }
  const evaluator={withStructuredOutput:(_schema:unknown,{name}:{name:string})=>({
    invoke:async()=>name==="completion_verdict"?{verdict:"satisfied",reason:"Resposta informativa."}:
      {outcome:"answer",objective:"Descrever a seleção",requiredEvidence:"none"},
  })};
  t.mock.method(ProviderModels.prototype,"model",(role="executor")=>role==="executor"?new EditorModel({}):evaluator);
  try {
    const ref=await vault.dispatch(scope,{action:"import",title:"Área local",kind:"image",
      thread:"a",transferId:"original"},()=>png,"owner") as any;
    const source=await vault.dispatch(scope,{action:"inspect",id:ref.id}) as any;
    const selection={
      id:source.id,hash:source.hash,revision:source.revision,usage:"edit",width:1,height:1,
      start:0,frames:1,margin:0,feather:0,invert:false,
      strokes:[{tool:"box",protect:false,radius:.05,keys:[{at:0,points:[[.11,.12],[.7,.9]]}]}]
    };
    const send=async(id:string,marked:boolean)=>{
      const session=await api("sessions.create",{title:id}) as {id:string};
      const request="Quais regiões estão marcadas neste pedido?";
      const run=await api("desktop.start",{sessionId:session.id,key:id,spec:{
        thread:{id,title:id,messages:[],createdAt:0,updatedAt:0}, environment:"creation",
        request,userQuestion:request,workspacePath:folder,modelRoles:{executor:"fixture"},
        dockerSandboxEnabled:false,mode:"review",agentRuntime:"standard",assistantMessageId:id,contextPages:[],
        ...(marked?{visualSelection:selection}:{})
      }}) as {id:string};
      for(let i=0;i<500;i++){
        const status=store.run(registration,run.id).state;
        if(status==="completed")return;
        assert.notEqual(status,"failed");
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      assert.fail("A execução de leitura não terminou");
    };
    await send("a",true);
    assert.ok(seen.some(s=>s.includes(source.id) && s.includes("[11,12,70,90]")));
    assert.ok(seen.every(s=>!s.includes(source.hash) && !s.includes('"strokes":')));
    seen.length=0;
    await send("b",false);
    assert.ok(seen.length && seen.every(s=>!s.includes(source.id)));
  }finally{
    await vault.close();
    await service.close();
    rmSync(folder,{recursive:true,force:true});
  }
});
