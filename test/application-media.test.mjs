import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { realpath, mkdtemp, rm, readFile, mkdir, copyFile, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const { AgentClient, CompanionInterfaceBroker, CompanionMediaError } = require("../release/sdk");
const { LocalServer } = require("../dist-tests/packages/agent-service/src/server");
const { AgentService } = require("../dist-tests/packages/agent-service/src/service");
const { Store } = require("../dist-tests/packages/agent-service/src/store");
const {
  ensureIdentity,
  ipcPath,
  createClientCredential,
} = require("../dist-tests/packages/agent-service/src/security");
const { MediaLibrary } = require("../dist-tests/desktop/media-library");
const { ApplicationMediaHost } = require("../dist-tests/desktop/application-media");
const { startInterfaceBroker } = require("../dist-tests/desktop/interface-broker");

const error = (code) => (e) => e instanceof CompanionMediaError && e.code === code;
const selection = { source: "youtube", query: "amostra autorizada" };
const idOf = (i) => "yt-" + String(i).padStart(11, "0");
const copy = (i) => ({ sourceId: idOf(i), format: "video", requestId: randomUUID() });
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function setup(t) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "companion-app-media-")));
  const file = path.join(root, "desktop.json");
  const flags = {
    permitted: true,
    online: true,
    enabled: true,
    allowed: true,
    dependency: true,
    allowCopy: true,
    accept: true,
  };
  const prompts = [],
    clients = [],
    transfers = [],
    queries = [];
  const application = new Store(path.join(root, "state.sqlite"));
  const { FakeToolCallingModel } = await import("langchain");
  const { executeGraph } = require("../dist-tests/packages/agent-core/src/index");
  // The editor drives the real graph via the SDK. Only the model decisions are scripted.
  const steps = [];
  const service = new AgentService(application, root, (spec, context) => {
    const model = new FakeToolCallingModel({
      toolCalls: [...steps.splice(0).map((step, i) => [{ ...step, id: "op-" + i }]), []],
    });
    return executeGraph(spec, { ...context, model });
  });
  const server = new LocalServer(service, root);
  let catalog, broker, host;
  t.after(async () => {
    for (const c of clients) c.close();
    await broker?.close();
    catalog?.close();
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const identity = await ensureIdentity(root);
  const example = await compileExample(root);
  const open = async (profile, product = "companion-app", reusing) => {
    const credential =
      reusing ??
      (await createClientCredential(root, {
        product,
        id: randomUUID(),
        workspace: "",
        providers: ["ollama"],
        hostTools: [],
        ...(product === "companion-app" ? example.registration(profile.endsWith("tinta") ? "tinta" : "orbita") : {}),
        profile,
      }));
    if (!reusing) application.register(credential);
    const client = new AgentClient({ address: ipcPath(root), certificate: identity.cert, credential });
    await client.connect();
    clients.push(client);
    return client;
  };
  const owner = await open("desktop", "companion-mac");
  const secret = randomUUID();
  await owner.bindDesktopHome(secret);
  const user = await open("org.example.tinta");
  const other = await open("org.example.orbita");
  const video = path.join(root, "clip.mp4");
  await mkdir(path.join(root, "media"), { recursive: true });
  await mkdir(path.join(root, "staging"), { recursive: true });
  // A synthetic moving pattern, with no sound track.
  execFileSync("ffmpeg", [
    "-nostdin",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=128x96:rate=12:d=2",
    "-an",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    video,
  ]);
  const source = await readFile(video);
  const ask = async (prompt) => {
    prompts.push(prompt);
    return flags.accept;
  };
  const activate = async () => {
    catalog = new MediaLibrary(root, {
      allowed: () => flags.allowed,
      search: async (q) => {
        queries.push(q);
        return Array.from({ length: 13 }, (_, i) => ({
          id: idOf(i).slice(3),
          title: "Tomada " + i,
          artist: "Arquivo",
          duration: "0:04",
        }));
      },
      acquire: async (item, dir, signal, consent, format) => {
        assert.equal(format, "video");
        await consent.authorize(
          format,
          async () => ({ response: flags.allowCopy ? 0 : 1, checkboxChecked: flags.allowCopy }),
          () => true,
        );
        transfers.push(item.id);
        consent.external.progress("Transferência em curso");
        if (item.id === idOf(4))
          await new Promise((resolve, reject) => {
            signal.addEventListener("abort", () => reject(Error("cancelled")), { once: true });
          });
        await copyFile(video, path.join(dir, "video.mp4"));
      },
    });
    host = new ApplicationMediaHost({
      root,
      catalog,
      identify: (ticket, audience) => owner.call("desktop.media.identify", { ticket, audience }),
      policy: () => flags,
      ready: async () => flags.dependency,
      ask,
      invoke: (name, input, key, consent) => catalog.invoke(name, input, key, false, undefined, consent),
    });
    broker = await startInterfaceBroker({
      descriptorPath: file,
      media: host,
      configuration: () => assert.fail(),
      configure: () => assert.fail(),
      leaseOpenAi: () => assert.fail(),
      openSettings: () => assert.fail(),
    });
  };
  await activate();
  const restart = async () => {
    await broker.close();
    catalog.close();
    await activate();
  };
  const link = (c) => CompanionInterfaceBroker.media(c, file);
  return {
    root,
    example,
    steps,
    link,
    file,
    flags,
    prompts,
    open,
    owner,
    user,
    other,
    source,
    application,
    queries,
    transfers,
    restart,
    get host() {
      return host;
    },
    get catalog() {
      return catalog;
    },
    stop: () => broker.close(),
  };
}

test("app broker · shipped TS SDK, registered apps, isolated permissions, pages, explicit copy, recovery, two frames and revocation", async (t) => {
  const f = await setup(t);
  const { registration, agentHandler, catalog } = f.example;
  assert.deepEqual(registration("tinta").hostTools, ["media_search", "media_acquire"]);
  assert.deepEqual(
    catalog.map((t) => t.effect),
    ["read", "external"],
  );
  const editor = await f.link(f.user),
    peer = await f.link(f.other);
  assert.equal((await editor.capabilities()).library, "permission_required");
  assert.equal((await peer.capabilities()).read, "per_item");
  await assert.rejects(editor.media_search({ source: "library", query: "" }), error("permission_required"));
  await assert.rejects(f.user.bindDesktopHome(randomUUID()));
  await assert.rejects(peer.media_search({ source: "library", query: "" }), error("permission_required"));
  await assert.rejects(f.link(f.owner), error("unauthorized"));
  const info = await f.user.engineInfo();
  assert.deepEqual(info.application.tools, registration("tinta").hostTools);
  assert.equal(info.product, "companion-app");
  f.flags.accept = false;
  await assert.rejects(editor.authorize("library"), error("declined"));
  f.flags.accept = true;
  await editor.authorize("library");
  await editor.authorize("youtube");
  assert.deepEqual((await editor.media_search({ source: "library", query: "" })).items, []);
  await assert.rejects(editor.media_search({ ...selection, path: "/private" }), error("invalid_request"));
  const calls = [];
  const adapter = agentHandler(
    editor,
    "run",
    async () => undefined,
    (page) => calls.push(page),
  );
  const proposal = { tool: "media_search", input: selection, callId: "public-query" };
  const projected = await adapter({ kind: "tool", payload: proposal });
  const page = calls[0];
  assert.equal(projected.items.length, page.items.length);
  assert.equal(projected.items[0].url, undefined);
  const attempt = { tool: "media_acquire", input: { sourceId: idOf(0), format: "video" }, callId: "copy" };
  assert.equal(await adapter({ kind: "approval", payload: attempt }), false);
  await assert.rejects(adapter({ kind: "tool", payload: attempt }), /Selecione/);
  assert.equal(f.transfers.length, 0);
  assert.equal(page.items.length, 10);
  assert.ok(page.next);
  assert.equal(page.items[0].advertisedDuration, "0:04");
  assert.equal(page.items[0].measuredDurationMs, undefined);
  assert.equal(page.items[0].id, idOf(0));
  assert.equal(page.items[0].url, "https://www.youtube.com/watch?v=00000000000");
  assert.equal(page.items[0].local, false);
  await peer.authorize("youtube");
  await assert.rejects(peer.media_search({ ...selection, cursor: page.next }), error("invalid_request"));
  const tail = await editor.media_search({ ...selection, cursor: page.next });
  assert.equal(tail.items.length, 3);
  assert.deepEqual(f.queries, [selection.query]);
  assert.equal(f.transfers.length, 0);
  assert.ok(!JSON.stringify(page).includes(f.root));
  await editor.authorize("acquire");
  await peer.authorize("acquire");
  await assert.rejects(peer.media_acquire(copy(0)), error("not_found"));
  f.flags.allowCopy = false;
  const denied = await editor.media_acquire(copy(1));
  assert.equal((await editor.wait(denied.requestId)).status, "declined");
  assert.equal(f.transfers.length, 0);
  assert.equal(page.items[1].url, "https://www.youtube.com/watch?v=00000000001");
  f.flags.allowCopy = true;
  const req = copy(0);
  const approved = agentHandler(
    editor,
    "test",
    async () => req,
    () => {},
  );
  const action = { ...attempt, callId: "approved" };
  assert.equal(await approved({ kind: "approval", payload: action }), true);
  const receipt = await approved({ kind: "tool", payload: action });
  assert.equal(receipt.status, "completed", JSON.stringify(receipt));
  const op = await editor.media_acquire(req);
  await assert.rejects(editor.media_acquire({ ...req, sourceId: idOf(1) }), error("invalid_request"));
  const done = await editor.wait(op.requestId);
  assert.equal(done.status, "completed", JSON.stringify(done));
  assert.equal(receipt.itemId, done.itemId);
  await assert.rejects(approved({ kind: "tool", payload: action }), /Selecione/);
  assert.ok(done.itemId);
  assert.deepEqual(f.transfers, [idOf(0)]);
  assert.equal((await editor.media_acquire(req)).itemId, done.itemId);
  await assert.rejects(peer.status(op.requestId), error("not_found"));
  const repeated = await editor.wait((await editor.media_acquire(copy(0))).requestId);
  assert.equal(repeated.duplicate, true, JSON.stringify(repeated));
  assert.equal((await editor.media_search(selection)).items[0].itemId, done.itemId);
  const peerPage = await peer.media_search(selection);
  assert.equal(peerPage.items[0].itemId, undefined);
  assert.equal(peerPage.items[0].local, false);
  assert.equal(peerPage.items[0].measuredDurationMs, undefined);
  const pending = await editor.media_acquire(copy(4));
  assert.ok(["pending", "transferring"].includes(pending.status));
  await editor.cancel(pending.requestId);
  assert.equal((await editor.wait(pending.requestId)).status, "cancelled");
  // Model a crash both before commit and between the library commit and the
  // broker's last update. Keep the actual library receipt intact.
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path.join(f.root, "application-media.sqlite"));
  try {
    const patch = db.prepare(
      "UPDATE transfers SET record=json_set(record,'$.status','transferring') WHERE json_extract(record,'$.requestId')=?",
    );
    assert.equal(patch.run(op.requestId).changes, 1);
    assert.equal(patch.run(pending.requestId).changes, 1);
  } finally {
    db.close();
  }
  await f.restart();
  const again = await f.open("org.example.tinta", "companion-app", f.user.options.credential);
  f.user.close();
  const reopened = await f.link(again);
  assert.equal((await reopened.status(op.requestId)).itemId, done.itemId);
  assert.equal((await reopened.media_acquire(req)).itemId, done.itemId);
  assert.equal((await reopened.status(pending.requestId)).status, "interrupted");
  assert.equal((await reopened.media_acquire({ ...copy(4), requestId: pending.requestId })).status, "interrupted");
  assert.equal(f.transfers.filter((s) => s === idOf(0)).length, 1);
  const list = await reopened.media_search({ source: "library", query: "Tomada" });
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].itemId, done.itemId);
  assert.ok(list.items[0].local);
  assert.equal(list.items[0].measuredDurationMs, 2000);
  assert.equal(list.items[0].advertisedDuration, "0:04");
  await assert.rejects(reopened.inspect(done.itemId), error("permission_required"));
  await reopened.authorize("read", done.itemId);
  const meta = await reopened.inspect(done.itemId);
  assert.equal(meta.size, f.source.length);
  assert.equal(meta.mime, "video/mp4");
  await assert.rejects(peer.inspect(done.itemId), error("permission_required"));
  f.flags.accept = false;
  await assert.rejects(peer.authorize("read", done.itemId), error("declined"));
  f.flags.accept = true;
  await peer.authorize("read", done.itemId);
  assert.deepEqual(await peer.read(meta, 16, 108), f.source.subarray(16, 124));
  const chunks = [];
  for await (const part of reopened.stream(meta)) chunks.push(part);
  const video = Buffer.concat(chunks);
  assert.deepEqual(sha(video), sha(f.source));
  const hashes = [0.2, 1.7].map((t) =>
    sha(
      execFileSync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-i",
          "pipe:0",
          "-ss",
          String(t),
          "-frames:v",
          "1",
          "-f",
          "image2pipe",
          "-vcodec",
          "png",
          "pipe:1",
        ],
        { input: video },
      ),
    ),
  );
  assert.notEqual(hashes[0], hashes[1]);
  console.log(
    "FRAME_PROOF",
    JSON.stringify({ hashes, bytes: video.length, transfers: f.transfers.length, stored: list.items.length }),
  );
  f.host.revoke(f.other.options.credential.registration.id, "read:" + done.itemId);
  await assert.rejects(peer.read(meta, 0, 10), error("permission_required"));
  await assert.rejects(reopened.read({ ...meta, version: "c".repeat(64) }, 0, 8), error("interrupted"));
  await assert.rejects(reopened.read(meta, 0, 262145), error("invalid_request"));
  assert.equal((await reopened.read(meta, 0, 10)).length, 10);
  const oldCursor = (await reopened.media_search(selection)).next;
  f.host.revoke(again.options.credential.registration.id, "youtube");
  await assert.rejects(reopened.media_search(selection), error("permission_required"));
  await reopened.authorize("youtube");
  await assert.rejects(reopened.media_search({ ...selection, cursor: oldCursor }), error("invalid_request"));
  await f.stop();
  await assert.rejects(reopened.capabilities(), error("desktop_unavailable"));
});

test("one-time app proof, domain, dependency, registration revocation and strict request shape", async (t) => {
  const f = await setup(t);
  const api = await f.link(f.user);
  const audience = "d".repeat(64);
  const { ticket } = await f.user.applicationMediaTicket(audience);
  await assert.rejects(f.user.call("desktop.media.identify", { ticket, audience }));
  await assert.rejects(f.owner.call("desktop.media.identify", { ticket, audience: "b".repeat(64) }));
  const identity = await f.owner.call("desktop.media.identify", { ticket, audience });
  assert.equal(identity.profile, "org.example.tinta");
  await assert.rejects(f.owner.call("desktop.media.identify", { ticket, audience }));
  await assert.rejects(f.owner.applicationMediaTicket(audience));
  await assert.rejects(f.user.call("app.media.ticket", { audience, profile: "org.example.orbita" }));
  f.flags.enabled = false;
  assert.equal((await api.capabilities()).youtube, "web_disabled");
  f.flags.enabled = true;
  f.flags.allowed = false;
  await assert.rejects(api.authorize("youtube"), error("domain_blocked"));
  f.flags.allowed = true;
  f.flags.dependency = false;
  assert.equal((await api.capabilities()).acquire, "missing_dependency");
  assert.equal(f.queries.length, 0);
  f.application.revoke(f.user.options.credential.registration.id);
  await assert.rejects(api.capabilities(), error("unauthorized"));
});

async function compileExample(root) {
  const dir = path.join(root, "editor"),
    namespace = path.join(dir, "node_modules", "@companion");
  const { cp, symlink } = await import("node:fs/promises");
  const sdk = path.resolve("release/sdk");
  await cp(path.join(sdk, "integration", "media"), dir, { recursive: true });
  await mkdir(namespace, { recursive: true });
  await symlink(sdk, path.join(namespace, "client-sdk"));
  await symlink(path.resolve("node_modules/@types"), path.join(dir, "node_modules", "@types"));
  execFileSync(process.execPath, [path.resolve("node_modules/typescript/bin/tsc"), "-p", dir], { stdio: "inherit" });
  return require(path.join(dir, "build", "client.js"));
}

test(
  "registered editor agent reaches the broker through the public SDK and preserves author review",
  { timeout: 82000 },
  async (t) => {
    const f = await setup(t);
    const { catalog, agentHandler } = f.example;
    const api = await f.link(f.user);
    await api.authorize("library");
    await api.authorize("youtube");
    await api.authorize("acquire");
    const session = await f.user.call("sessions.create", { title: "Referências" });
    const sourceId = idOf(0);
    const scripted = [
      { name: "media_search", args: { source: "library", query: "Tomada" } },
      { name: "media_search", args: selection },
      { name: "media_acquire", args: { sourceId, format: "video" } },
    ];
    for (const accept of [false, true]) {
      f.steps.push(...scripted);
      const run = await f.user.startRun(session.id, randomUUID(), {
        provider: { kind: "ollama", endpoint: "http://127.0.0.1:11434/v1", roles: { executor: "fixture" } },
        runtime: "standard",
        mode: "review",
        systemPrompt: "Editor",
        tools: catalog,
        messages: [{ role: "user", content: "Pesquise e peça ao autor para escolher uma referência." }],
      });
      const pages = [],
        requests = [],
        selectionId = copy(0);
      const handler = agentHandler(
        api,
        run.id,
        async (key, selected) => {
          assert.ok(key.startsWith(run.id + ":"));
          assert.equal(selected, sourceId);
          assert.ok(pages[1]?.items.some((item) => item.id === selected));
          return accept ? selectionId : undefined;
        },
        (page) => pages.push(page),
      );
      const result = await f.user.waitForRun(
        run.id,
        session.id,
        () => {},
        async (req) => {
          requests.push([req.kind, req.payload.tool]);
          return handler(req);
        },
        AbortSignal.timeout(34000),
      );
      assert.deepEqual(
        requests,
        [
          ["tool", "media_search"],
          ["tool", "media_search"],
          ["approval", "media_acquire"],
          ...(accept ? [["tool", "media_acquire"]] : []),
        ],
        JSON.stringify([result.state, requests, result.error]),
      );
      assert.deepEqual(pages[0].items, []);
      assert.equal(pages[1].items[0].id, sourceId);
      assert.equal(f.transfers.length, Number(accept));
      assert.deepEqual(f.queries, Array(accept ? 2 : 1).fill(selection.query));
      if (accept) assert.equal((await api.status(selectionId.requestId)).status, "completed");
    }
  },
);
