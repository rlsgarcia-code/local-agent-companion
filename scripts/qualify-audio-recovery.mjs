// Offline regression. Two short synthetic spoken announcements, disposable profile, fixed model trace.
// node scripts/qualify-audio-recovery.mjs APP standard|deep REPORT.json [--expire-start|--lose-ack|--delay-read|--lose-reply|--replace-after-commit|--slow-start]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { copyFile, rm, mkdtemp, mkdir, readdir, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";

delete process.env.OPENAI_API_KEY;
const expireStart = process.argv[5] === "--expire-start";
const loseAck = expireStart || process.argv[5] === "--lose-ack";
const replaced = process.argv[5] === "--replace-after-commit";
const lostReply = replaced || process.argv[5] === "--lose-reply";
const slowStart = process.argv[5] === "--slow-start";
const delayRead = process.argv[5] === "--delay-read";
assert.equal(process.argv.length, loseAck || slowStart || delayRead || lostReply ? 6 : 5, "Pass an isolated desktop, standard|deep and a new report file");
assert.ok(["standard", "deep"].includes(process.argv[3]));
const reportFile = path.resolve(process.argv[4]);
await writeFile(reportFile, "{}", { flag: "wx", mode: 0o600 });
const redact = (text) => text.replace(/sk-[A-Za-z0-9_-]{12,}/g, "[secret]");
process.on("unhandledRejection", () => process.exit(12));
process.on("uncaughtException", (err) => {
  console.error(redact(String(err.message)).slice(0, 320));
  process.exit(13);
});

setTimeout(() => process.exit(7), 180000).unref();
const require = createRequire(import.meta.url);
const { MediaLibrary } = require("../dist-tests/desktop/media-library.js");
const { audioPrograms } = require("../dist-tests/desktop/media-diagnostics.js");
const { ffmpeg } = audioPrograms();
const bundle = path.resolve(process.argv[2] ?? "desktop-dist");
const root = await realpath(await mkdtemp(path.join(tmpdir(), "companion-media-test-")));

const profile = path.join(root, "profile"),
  home = path.join(profile, "personal");
await mkdir(path.join(home, "media"), { recursive: true, mode: 0o700 });
const ids = ["fixture1150", "fixture1152", "fixture1151"];
const source = (i) => "yt-" + ids[i];
const titles = ["Boletim do Cais · maré", "Boletim do Cais · vento", "Boletim do Cais · entrevista"];
const items = [];
const run = (bin, args) => execFileSync(bin, args, { timeout: 30000, encoding: "utf8" });
const files = ids.slice(0, 2).map((_, i) => path.join(root, "speech" + i + ".m4a"));
const digest = (file) =>
  require("node:crypto")
    .createHash("sha256")
    .update(
      execFileSync(ffmpeg, [
        "-v",
        "error",
        "-nostdin",
        "-i",
        file,
        "-map",
        "0:a",
        "-map_metadata",
        "-1",
        "-vn",
        "-sn",
        "-dn",
        "-t",
        "3601",
        "-ac",
        "2",
        "-ar",
        "44100",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        "-f",
        "mp3",
        "pipe:1",
      ]),
    )
    .digest("hex");
const expected = [];
for (const i of [0, 1]) {
  const spoken = path.join(root, i + ".aiff");
  const voice = process.env.COMPANION_TEST_VOICE_DIRECTORY;
  if (voice) await copyFile(path.join(voice, i + ".aiff"), spoken);
  else run("/usr/bin/say", ["-o", spoken, "-r", "180", i ? "O vento vem de leste." : "A maré está alta."]);
  run(ffmpeg, [
    "-v",
    "error",
    "-nostdin",
    "-i",
    spoken,
    "-af",
    "apad",
    "-t",
    "3",
    "-ac",
    "1",
    "-ar",
    "44100",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-movflags",
    "+faststart",
    files[i],
  ]);
  expected.push(digest(files[i]));
}
assert.notEqual(...expected);
const tool = (tool, input) =>
  page.evaluate(
    async ({ tool, input }) => {
      const r = await window.companion.home("tool", { tool, input });
      if (!r.ok) throw Error(r.error || r.detail);
      return r.data;
    },
    { tool, input },
  );
const state = () => tool("media_player", { action: "state" });

let app, page;
try {
  app = await _electron.launch({
    executablePath: electron,
    args: [bundle, "--mute-audio", "--user-data-dir=" + profile],
    timeout: 35000,
    env: { ...process.env, COMPANION_DEV_ENGINE_STATE_DIRECTORY: path.join(root, "service") },
  });
  page = await app.firstWindow({ timeout: 16000 });
  await app.evaluate(
    ({ session, webContents, dialog }, data) => {
      const { ids, titles, files } = data;
      const cp = process.getBuiltinModule("node:child_process");
      const original = cp.spawn;
      globalThis.audit = { requests: [], transfers: [], queries: [] };
      session.defaultSession.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*"] }, (_, done) =>
        done({ cancel: true }),
      );
      const isolated = session.fromPartition("companion-public-video-search", { cache: false });
      const before = isolated.webRequest.onBeforeRequest.bind(isolated.webRequest);
      isolated.webRequest.onBeforeRequest = () =>
        before({ urls: ["http://*/*", "https://*/*"] }, (_, cb) => cb({ cancel: true }));
      const wc = Object.getPrototypeOf(webContents.getAllWebContents().find((c) => c.getType() === "window"));
      const originalLoad = wc.loadURL;
      wc.loadURL = async function (url, ...args) {
        if (!/^https?:/.test(url)) return originalLoad.call(this, url, ...args);
        if (this.session !== isolated || !url.startsWith("https://www.youtube.com/results?"))
          throw Error("offline");
        audit.queries.push(1);
        Object.defineProperty(this, "getURL", { value: () => url });
        this.executeJavaScriptInIsolatedWorld = async (world, code) => {
          if (world !== 999 || !code[0]?.code.includes("querySelectorAll")) throw Error("outside search");
          return {
            rows: ids.map((id, i) => ({
              title: titles[i],
              artist: "Oficina de Boletins",
              href: "https://www.youtube.com/watch?v=" + id,
              duration: "0:03",
            })),
            empty: false,
            blocked: false,
          };
        };
      };
      dialog.showMessageBox = async (_, opts) => {
        const source = ids.findIndex((x) => opts.detail?.includes("/watch?v=" + x));
        const once = opts.buttons[0];
        const allow =
          once === "Pesquisar uma vez" ||
          (once === "Baixar áudio" &&
            source >= 0 &&
            source < 2 &&
            opts.checkboxChecked === false &&
            opts.detail.includes(titles[source]));
        audit.requests.push({ once, source, allow });
        return { response: allow ? 0 : 1, checkboxChecked: allow };
      };
      cp.spawn = function (cmd, args, opts) {
        if (!cmd.endsWith("/yt-dlp")) return original(cmd, args, opts);
        const i = ids.findIndex((id) => args.at(-1) === "https://www.youtube.com/watch?v=" + id);
        if (
          i < 0 ||
          i >= 2 ||
          !args.includes("--no-playlist") ||
          !args.includes("--output") ||
          !args[args.indexOf("--format") + 1]?.startsWith("bestaudio[protocol=https][ext=webm]")
        )
          throw Error("Outside allowed fixtures");
        audit.transfers.push(i);
        if (i === 1 && audit.transfers.filter((x) => x === i).length === 1)
          return original(
            "/bin/sh",
            ["-c", "/usr/bin/head -c 2048 \"$1\"; echo 'Connection reset' >&2; exit 1", "fixture", files[i]],
            opts,
          );
        return original("/bin/cat", [files[i]], opts);
      };
    },
    { ids, titles, files },
  );
  page = await app.firstWindow({ timeout: 15000 });
  page.setDefaultTimeout(15000);
  await page.locator("#workspace-label").filter({ hasText: "Home" }).waitFor();
  if (!(await page.isVisible("#home-library"))) await page.click("#environment-media");
  await page.waitForSelector("#home-library");
  if (loseAck || slowStart || delayRead || lostReply) {
    // Test-only IPC fault injection in this disposable Electron process.
    await app.evaluate(({ ipcMain, webContents }, { dropResult, dropReply, redirect, slow }) => {
      const original = ipcMain._invokeHandlers.get("home:request");
      if (!original) throw Error("No dispatcher");
      let resume;
      const win = webContents.getAllWebContents().find((wc) => wc.getType() === "window");
      const send = win.send.bind(win);
      // Keep the real renderer, operation, permissions, and receipt handler.
      // Delay the read and receipt in this isolated process only.
      globalThis.holdRead = () => {
        audit.hold = true;
        win.send("home:changed");
      };
      win.send = (channel, ...args) => {
        if (channel === "home:control-cancelled") audit.cancelled = (audit.cancelled ?? 0) + 1;
        if (channel === "home:control") {
          audit.dispatched = (audit.dispatched ?? 0) + 1;
          if (resume) {
            const release = resume;
            resume = undefined;
            setTimeout(release, 3);
          }
        }
        return send(channel, ...args);
      };
      ipcMain.removeHandler("home:request");
      ipcMain.handle("home:request", async (event, action, input) => {
        if (action === "control-progress") {
          if (input.phase === "started") {
            audit.started = (audit.started ?? 0) + 1;
            if (slow && audit.started === 1 && audit.ready) {
              // Delay only delivery. The receiver has already started, and the
              // positive result must stay behind its progress notification.
              audit.startReceipt = (async () => {
                const left = 2400 - (Date.now() - audit.ready);
                if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
                await original(event, action, input);
                await original(event, action, input);
                audit.startMs = Date.now() - audit.ready;
              })();
              await audit.startReceipt;
              delete audit.startReceipt;
              return;
            }
            return original(event, action, input);
          }
          audit.progress = (audit.progress ?? 0) + 1;
          // Hold the first real positive receipt past the original deadline.
          // A pending operation must survive, a replay must not extend it twice.
          if (!dropResult && !dropReply && audit.progress === 1) {
            await original(event, action, input);
            await original(event, action, input);
            audit.ready = Date.now();
            return;
          }
        }
        if (audit.ready && !audit.delayMs && action === "control-result" && input.ok) {
          if (audit.startReceipt) await audit.startReceipt;
          const left = (slow ? 24700 : 12500) - (Date.now() - audit.ready);
          if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
          audit.delayMs = Date.now() - audit.ready;
        }
        if (dropResult && action === "control-result" && input.ok && !audit.omitted) {
          audit.omitted = 1;
          return;
        }
        const reply = await original(event, action, input);
        // Drop only the host reply. The real transaction has already
        // committed, so the next authorized observation must see it.
        if (dropReply && action === "tool" && input.tool === "media_player" &&
            input.input?.action === "play" && reply?.ok && !audit.postCommit) {
          audit.postCommit = reply.data.revision;
          // A second authorized actor writes the same number of positions,
          // selecting exactly the same copies but a different repetition.
          if (redirect) {
            const [a,b] = reply.data.ids;
            const replacement = await original(event, "tool", {
              tool: "media_player",
              input: {action: "play", itemIds: [a,a,b], expectedRevision: reply.data.revision},
            });
            if (!replacement.ok) throw Error("Fixture replacement failed");
            audit.otherRevision = replacement.data.revision;
          }
          throw Error("Resposta perdida após a gravação.");
        }
        if (audit.hold && action === "tool" && input.tool === "media_player" &&
            input.input?.action === "state" && reply?.ok && !reply.data.ids.length) {
          audit.hold = false;
          audit.heldAt = reply.data.revision;
          await new Promise((resolve) => { resume = resolve; });
          audit.releasedAt = audit.dispatched;
        }
        return reply;
      });
    }, { dropResult: loseAck, dropReply: lostReply, redirect: replaced, slow: slowStart });
  }
  const delayObservation = async () => {
    if (!delayRead) return;
    await app.evaluate(() => globalThis.holdRead());
    await app.evaluate(async () => {
      const deadline = Date.now() + 5000;
      while (audit.heldAt === undefined) {
        if (Date.now() >= deadline) throw Error("No pending observation");
        await new Promise((resolve) => setTimeout(resolve, 8));
      }
    });
  };
  await page.evaluate((stall) => {
    const v = document.querySelector("#home-video");
    if (stall) {
      // Deliver the real metadata and hold startup until after its deadline.
      // Like a buffered HTMLMediaElement, a pending play is aborted by pause.
      const play = v.play.bind(v);
      const pause = v.pause.bind(v);
      let aborted = false;
      v.pause = () => {
        aborted = true;
        pause();
      };
      v.play = async () => {
        aborted = false;
        await new Promise(resolve => setTimeout(resolve, 25_400));
        window.startReleased = true;
        if (aborted) throw new DOMException("Expired", "AbortError");
        return play();
      };
    }
    v.muted = true;
    window.events = [];
    for (const type of ["playing", "ended", "error"])
      v.addEventListener(type, () =>
        events.push({
          type,
          id: v.currentSrc.split("/").at(-1),
          duration: v.duration,
          played: v.played.length ? v.played.end(v.played.length - 1) : 0,
        }),
      );
  }, expireStart);

  const inventory = async () => (await tool("media_search", { source: "library", query: "" })).items;
  const readCopies = async () => {
    const local = (await inventory()).filter((x) => x.mode === "copy");
    assert.ok(local.every((x) => x.type === "audio" && [source(0), source(1)].includes(x.sourceId)));
    for (let i = 0; i < 2; i++) items[i] = local.find((x) => x.sourceId === source(i))?.id;
    return local;
  };
  assert.equal((await inventory()).length, 0);
  const { Store } = require("../dist-tests/packages/agent-service/src/store.js");
  const { AgentService } = require("../dist-tests/packages/agent-service/src/service.js");
  const { randomUUID } = require("node:crypto");
  const model = "fixture",
    runtime = process.argv[3],
    helper = "fixture";

  const dir = path.join(root, "test-workspace");
  await mkdir(dir, { recursive: true });
  const store = new Store(":memory:"),
    service = new AgentService(store, dir);
  const reg = {
    id: "local-test",
    profile: "default",
    product: "companion-mac",
    providers: ["ollama"],
    workspace: dir,
    hostTools: [],
  };
  const api = (method, input = {}) => service.dispatch(reg, method, input, "mac");
  await api("desktop.home.bind", { secret: randomUUID() });
  const session = await api("sessions.create", { title: "Teste autorizado" });
  const record = { runtime, model, helper, cases: [], started: new Date().toISOString() };
  const trace = async () => writeFile(reportFile, redact(JSON.stringify(record, null, 2)));
  const safe = (s) =>
    redact(String(s ?? ""))
      .replace(/[a-f0-9]{64}/g, "[id]")
      .split(root)
      .join("[temporary]")
      .slice(0, 2700);
  const normalize = (q) =>
    q?.ids
      ? {
          completedCount: q.completedCount,
          playing: q.playing,
          index: q.index,
          revision: q.revision,
          order: q.ids.map((x) => items.indexOf(x)),
        }
      : undefined;

  const { ProviderModels } = require("../dist-tests/packages/agent-core/src/provider-models.js");
  const { AIMessage } = require("@langchain/core/messages");
  const { BaseChatModel } = require("@langchain/core/language_models/chat_models");
  globalThis.fetch = () => {
    throw Error("network disabled");
  };
  class FixedTrace extends BaseChatModel {
    _llmType() {
      return "offline-regression";
    }
    bindTools() {
      return this;
    }
    async _generate() {
      const output = (name, args) =>
        new AIMessage({ content: "", tool_calls: [{ id: "r" + round, name, args, type: "tool_call" }] });
      let msg;
      switch (++round) {
        case 1:
          msg = output("media_search", { source: "youtube", query: "Boletim do Cais maré e vento" });
          break;
        case 2:
        case 3:
          msg = output("media_acquire", { sourceId: source(round - 2) });
          break;
        case 4:
          msg = output("media_player", { action: "state" });
          break;
        case 5:
          await readCopies();
          msg = output("media_player", {
            action: "play",
            itemIds: [items[1], items[0], items[1]],
            expectedRevision: (await state()).revision,
          });
          break;
        case 6:
          if (loseAck || lostReply) {
            // The executor tries to repeat the mutation after a missing receipt.
            // Supplying a fresh revision must not remove the stop condition.
            msg = output("media_player", {
              action: "play", itemIds: [items[1], items[0], items[1]], expectedRevision: (await state()).revision,
            });
            break;
          }
          await page.waitForFunction(() => events.filter((e) => e.type === "ended").length === 3, null, {
            timeout: slowStart ? 52000 : 27000,
          });
          msg = output("media_player", { action: "state" });
          break;
        case 7:
          msg = new AIMessage("A reprodução chegou ao fim.");
          break;
        default:
          throw Error("unexpected repeat");
      }
      return { generations: [{ message: msg, text: msg.text }] };
    }
  }
  let round = 0;
  const evaluation = {
    model: "fixture",
    invoke: async () => new AIMessage("Conferir cada ocorrência na ordem solicitada e comunicar interrupções."),
    withStructuredOutput: (_, { name }) => ({
      invoke: async () => {
        if (name === "task_contract" || name === "delivery_intent_review")
          return {
            outcome: "execution",
            objective: "Baixar e conferir a sequência",
            requiredEvidence: "media_effect",
            requiredEffects: ["media_acquire", "media_acquire", "media_player.play"],
          };
        if (name === "continuation_destination")
          return {
            goal: "Baixar e conferir a sequência",
            primary: "media_acquire",
            lookup: "media_read",
            inputs: [],
            additional: [
              { result: "Segunda cópia", operation: "media_acquire" },
              { result: "Execução", operation: "media_player.play" },
            ],
          };
        if (name === "sequence_review")
          return {
            goal: "Conferir",
            lookup: "media_read",
            checks: { step_0: "requested", step_1: "requested", step_2: "requested" },
            complete: true,
          };
        if (name === "completion_verdict") return { verdict: "satisfied", reason: "Rotina simulada" };
        throw Error("unexpected " + name);
      },
    }),
  };
  ProviderModels.prototype.model = (role = "executor") => (role === "executor" ? new FixedTrace({}) : evaluation);
  record.simulatedModel = true;

  // The in-memory budget counts simulated model turns conservatively. No
  // Provider input and output counters must remain zero.
  const measure = async () => {
    const { budgets } = await api("inference.budgets.get", { sessionId: session.id });
    return budgets.map(
      ({
        calls,
        reportedInput,
        reportedOutput,
        chargedTokens,
        unreportedCalls,
        pendingCalls,
        authorizedTokens,
        authorizedCalls,
      }) => ({
        calls,
        reportedInput,
        reportedOutput,
        chargedTokens,
        unreportedCalls,
        pendingCalls,
        authorizedTokens,
        authorizedCalls,
      }),
    );
  };
  record.baseline = await measure();
  async function invoke(request, phase) {
    assert.equal(record.cases.length, 0);
    const key = randomUUID(),
      start = Date.now();
    const step = { phase, request, start: normalize(await state()), actions: [], calls: [] };
    record.cases.push(step);
    await trace();
    const roles = { executor: model, planner: helper, evaluator: helper };
    const spec = {
      authorizedAudio: true,
      environment: "media",
      thread: { id: session.id, title: "Teste autorizado", messages: [], createdAt: 1, updatedAt: 1 },
      request,
      workspacePath: dir,
      modelRoles: roles,
      dockerSandboxEnabled: false,
      mode: "execute",
      agentRuntime: runtime,
      assistantMessageId: key,
      contextPages: [],
      provider: { kind: "ollama", endpoint: "http://127.0.0.1:11434", roles },
    };
    const run = await api("desktop.start", { sessionId: session.id, key, spec });
    console.log("START", phase, runtime);
    for (let i = 0; i < 2200; i++) {
      const st = store.run(reg, run.id);
      if (
        i % 6 === 0 &&
        !["completed", "failed", "cancelled", "awaiting_input", "awaiting_reconciliation"].includes(st.state)
      ) {
        const budget = await measure();
        if (budget.some((b) => b.calls > 15 || b.reportedInput || b.reportedOutput)) {
          step.budget = budget;
          await trace();
          throw Error("Local trial limit");
        }
      }
      if (["completed", "failed", "cancelled", "awaiting_input", "awaiting_reconciliation"].includes(st.state)) {
        step.changes = store
          .events(reg, session.id)
          .filter((e) => e.type === "desktop.activity")
          .map((e) => e.data)
          .filter(
            (x) => x?.category === "verification" || x?.title?.includes(" · ") || x?.title?.includes("pedido"),
          )
          .map((x) => ({
            type: x.category,
            title: safe(x.title).slice(0, 120),
            detail: safe(x.detail).slice(0, 320),
          }));
        if (st.state === "awaiting_input") {
          const prompts = await api("runs.inputs.list", { runId: run.id });
          step.pending = prompts.map((p) => safe(JSON.stringify(p.request ?? p.question ?? "")).slice(0, 600));
        }
        step.endedAtReply = await page
          .evaluate(() => events.filter((e) => e.type === "ended").map((e) => e.id))
          .then((xs) => xs.map((id) => items.indexOf(id)));
        const msg = st.result?.message;
        Object.assign(step, {
          durationMs: Date.now() - start,
          status: st.state,
          outcome: msg?.outcome,
          answer: safe(msg?.text || st.error?.message || st.error),
          final: normalize(await state()),
        });
        for (let n = 0; n < 16; n++) {
          step.budget = await measure();
          if (step.budget.every((b) => !b.pendingCalls)) break;
          await new Promise((r) => setTimeout(r, 125));
        }
        await trace();
        assert.ok(step.budget.every((b) => b.calls <= 18 && !b.reportedInput && !b.reportedOutput));
        await trace();
        console.log("RESULT", phase, step.status, step.outcome, JSON.stringify(step.budget));
        if (st.state !== "awaiting_input" && !step.actions.length && !msg?.text)
          throw Error("Provider or scope failure. See redacted report.");
        return;
      }
      for (const r of await api("host.poll")) {
        const { tool: op, input } = r.payload;
        if (r.kind === "approval") {
          await api("approvals.respond", { id: r.id, value: false });
          step.actions.push({ kind: r.kind, declined: true });
          continue;
        }
        if (step.actions.length >= 26) throw Error("tool action limit reached");
        const q = await state();
        let value = { ok: false, error: "Operação fora do perfil de teste." };
        const act = {
          op,
          action: input?.action,
          format: input?.format,
          requested: ids.findIndex((_, i) => input?.sourceId === source(i)),
          ms: Date.now() - start,
        };
        await readCopies();
        const allow =
          r.kind === "tool" &&
          r.payload.operation === "media" &&
          ((op === "media_player" &&
            (input.action === "state" ||
              (input.action === "play" &&
                !q.ids.length &&
                input.expectedRevision === q.revision &&
                items.every(Boolean) &&
                items.length === 2 &&
                Array.isArray(input.itemIds) &&
                input.itemIds.length > 0 &&
                input.itemIds.length <= 6 &&
                input.itemIds.every((id) => items.includes(id))))) ||
            (op === "media_get" &&
              Array.isArray(input.ids) &&
              input.ids.every((x) => [...items, ...ids.map((_, i) => source(i))].includes(x))) ||
            (op === "media_acquire" &&
              (input.format ?? "audio") === "audio" &&
              [source(0), source(1)].includes(input.sourceId)) ||
            (op === "media_collection" && ["get", "list"].includes(input.action)) ||
            (op === "media_search" && ["library", "youtube"].includes(input.source)));
        if (allow) {
          try {
            if (op === "media_player" && input.action === "play") await delayObservation();
            value = await page.evaluate(({ tool, input }) => window.companion.home("tool", { tool, input }), {
              tool: op,
              input,
            });
          } catch (e) {
            value = { ok: false, error: safe(e.message) };
          }
        }
        if (op === "media_get" && value.ok)
          act.positions = items.map((id) => value.data.find((x) => x.id === id)?.available ?? null);
        if (!value.ok) act.reason = safe(value.error || value.detail);
        if (op === "media_player") act.readback = normalize(value.data);
        act.permitted = allow;
        act.ok = value.ok;
        step.actions.push(act);
        console.log("TOOL", JSON.stringify(act));
        await trace();
        await api("host.respond", { id: r.id, value });
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    throw Error("Service timeout");
  }

  const request =
    "Procure no YouTube as duas locuções de teste Boletim do Cais sobre maré e vento da Oficina de Boletins, de três segundos cada. Tenho os direitos de baixar e guardar as duas como áudio. Guarde uma cópia de cada na biblioteca. Toque vento, maré e vento nessa ordem, mantendo a repetição. Não inclua a entrevista nem crie coleção. Confirme que cada ocorrência terminou. Se uma das transferências cair, preserve o que conseguiu e conclua sem duplicar as cópias.";
  record.request = request;
  await invoke(request, "end-to-end");
  const observed = record.cases[0];
  assert.ok(round >= 6, "the executor must reach the follow-up step");
  if (expireStart) {
    await page.waitForFunction(() => window.startReleased, null, { timeout: 30000 });
    await page.waitForTimeout(3500);
    assert.equal(await page.evaluate(() => document.querySelector("#home-video").paused), true);
  }
  record.audit = await app.evaluate(() => globalThis.audit);
  record.events = (await page.evaluate(() => events)).map((e) => ({
    type: e.type,
    played: e.played,
    duration: e.duration,
    item: items.indexOf(e.id),
  }));
  record.final = normalize(await state());
  record.library = (await readCopies()).map((x) => ({
    source: ids.indexOf(x.sourceId.slice(3)),
    available: x.available,
    type: x.type,
    mode: x.mode,
  }));
  const folder = path.join(home, "media");
  const copies = (await readdir(folder)).filter((f) => /^[a-f0-9]{64}$/.test(f));
  record.content = items.map((id) =>
    expected.indexOf(
      copies.find(
        (f) =>
          require("node:crypto")
            .createHash("sha256")
            .update("copy" + path.join(folder, f))
            .digest("hex") === id,
      ),
    ),
  );
  await trace();
  console.log(
    "OBSERVED",
    JSON.stringify({ audit: record.audit, player: record.final, content: record.content, events: record.events }),
  );
  assert.deepEqual(record.audit.transfers, [0, 1, 1]);
  assert.deepEqual(record.content, [0, 1]);
  assert.equal(copies.length, 2);
  if (slowStart) {
    assert.equal(record.audit.dispatched, 3);
    assert.ok(record.audit.delayMs >= 24700);
    assert.ok(record.audit.startMs >= 2400);
    assert.ok(record.audit.started >= 1);
  }
  if (delayRead) {
    assert.equal(record.audit.heldAt, 0);
    assert.equal(record.audit.releasedAt, 1);
    assert.equal(record.audit.dispatched, 3);
    assert.ok(record.audit.delayMs >= 12500);
    assert.ok(record.audit.progress >= 1);
  }
  assert.equal(record.events.filter((e) => e.type === "error").length, 0);
  assert.ok(record.library.every((x) => x.available));
  if (loseAck || lostReply) {
    if (expireStart) {
      assert.equal(record.audit.cancelled, 1);
      assert.equal(record.audit.progress, 1);
      assert.equal(record.audit.started ?? 0, 0);
      assert.equal(record.audit.omitted ?? 0, 0);
      assert.deepEqual(record.events, []);
    } else if (loseAck) assert.equal(record.audit.omitted, 1);
    else assert.equal(record.audit.postCommit, 1);
    if (replaced) assert.equal(record.audit.otherRevision, 2);
    assert.equal(record.audit.dispatched, replaced ? 2 : 1);
    assert.equal(observed.outcome, "blocked");
    if (lostReply) {
      assert.match(observed.answer, /1 de 3.*ativa/);
      assert.match(observed.answer, replaced ? /ordem registrada difere/i : /ordem registrada coincide/i);
      assert.match(observed.answer, /sem confirmação de autoria/);
      assert.ok(items.every(item => !observed.answer.includes(item)));
      assert.doesNotMatch(observed.answer, /registrada está vazia|revisão registrada não mudou/);
    }
    assert.match(observed.answer, /antes de repetir/);
    assert.match(observed.answer, /Cópias disponíveis na biblioteca \(2\)/);
    assert.doesNotMatch(observed.answer, /A reprodução chegou ao fim|Nenhuma operação ficou/);
    assert.equal(observed.actions.filter((x) => x.op === "media_player" && x.action === "play").length, 1);
    const failed = observed.actions.findIndex((x) => x.op === "media_player" && x.action === "play" && !x.ok);
    assert.ok(failed > 0);
    assert.deepEqual(observed.actions.slice(failed + 1).map((x) => [x.op, x.action, x.ok]), [["media_player", "state", true]]);
    assert.ok(observed.actions.every((x) => x.permitted));
    assert.deepEqual(record.final.order, loseAck ? [] : replaced ? [1, 1, 0] : [1, 0, 1]);
    assert.equal(record.final.revision, loseAck ? 0 : replaced ? 2 : 1);
    if (lostReply) {
      assert.equal(record.final.playing, true);
      assert.equal(record.final.completedCount, 0);
      assert.deepEqual(observed.endedAtReply, []);
    }
    if (!expireStart) assert.ok(record.events.some((e) => e.type === "playing"));
    if (lostReply) {
      const readback = observed.actions[failed + 1].readback;
      assert.deepEqual(readback.order, record.final.order);
      assert.equal(readback.revision, record.final.revision);
    }
  } else {
    assert.deepEqual(
      record.events.filter((e) => e.type === "ended").map((e) => e.item),
      [1, 0, 1],
    );
    assert.ok(
      record.events.every(
        (e) => e.type !== "error" && (e.type !== "ended" || (e.played >= 2.94 && e.played <= 3.15)),
      ),
    );
    assert.equal(record.final.completedCount, 3);
    assert.deepEqual(observed.endedAtReply, [1, 0, 1]);
    assert.equal(record.final.playing, false);
    assert.ok(observed.actions.every((x) => x.ok && x.permitted));
  }
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#workspace-label").filter({ hasText: "Home" }).waitFor();
  if (!(await page.isVisible("#home-library"))) await page.click("#environment-media");
  await page.waitForSelector("#home-library");
  const original = items.slice();
  record.reload = {
    available: (await readCopies()).map((x) => x.available),
    same: items.every((x, i) => x === original[i]),
    queue: normalize(await state()),
  };
  await trace();
  assert.ok(record.reload.same && record.reload.available.length === 2 && record.reload.available.every(Boolean));
  assert.deepEqual(record.reload.queue.order, loseAck ? [] : replaced ? [1, 1, 0] : [1, 0, 1]);
  console.log("REOPENED", JSON.stringify(record.reload));
} catch (error) {
  console.error("TEST", redact(String(error.message)).slice(0, 373));
  process.exitCode = 1;
} finally {
  const child = app?.process();
  if (app) await Promise.race([app.close(), new Promise((r) => setTimeout(r, 4000))]);
  if (!child || child.exitCode !== null || child.signalCode !== null)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

process.exit(process.exitCode || 0);
