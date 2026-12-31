import { AcquisitionError, acquisitionFailure, stageTransfer, downloadArgs, requireAudioConsent, sourceURL } from "../desktop/audio-acquisition";
import { transientNavigationFailure, navigationFailure, references, resultsURL, searchResource } from "../desktop/youtube-results";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readdir,
  realpath,
  mkdir,
  writeFile,
  readFile,
  rename,
  rm,
  symlink,
  truncate,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Store } from "../packages/agent-service/src/store";
import { PersonalMemory } from "../packages/agent-service/src/personal-memory";
import { DesktopStateStore } from "../desktop/state-store";
import { MediaLibrary } from "../desktop/media-library";
import { type MediaTool, mediaTools, mediaRead, operationDescriptions } from "../packages/contracts/src/home";
import { AgentService } from "../packages/agent-service/src/service";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { Run, Registration } from "../packages/contracts/src/index";

test("cancel and missing consent are distinct and neither authorizes a transfer", () => {
  for (const checkboxChecked of [true, false])
    assert.throws(() => requireAudioConsent({ response: 1, checkboxChecked }), /Download cancelado/);
  assert.throws(() => requireAudioConsent({ response: 0, checkboxChecked: false }), /não foi confirmado/);
  assert.doesNotThrow(() => requireAudioConsent({ response: 0, checkboxChecked: true }));
});

async function fixture(t: test.TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), "home-media-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return realpath(dir);
}

test("migration freezes eligible ids and preserves moved, uncertain and new conversations", async (t) => {
  const d = await fixture(t),
    file = path.join(d, "state.json"),
    home = path.join(d, "work");
  const threads = ["old", "moved", "pending", "uncertain", "relative"].map((id) => ({
    id,
    messages: [],
    ...(id === "moved"
      ? { workspacePath: "/no-longer-present" }
      : id === "relative"
        ? { workspacePath: "moved" }
        : {}),
  }));
  await writeFile(file, JSON.stringify({ threads }));
  let state = await DesktopStateStore.open(file);
  await state.update({ openAiKeyStored: false });
  state = await DesktopStateStore.open(file);
  await state.initializeHome(home, ["pending", "uncertain"]);
  assert.equal(state.snapshot().workspacePath, home);
  assert.equal(
    state.snapshot().threads.some((t) => t.id === "old"),
    false,
  );
  const current = state.activeThread().id;
  await state.selectWorkspace("");
  const later = await state.createThread();
  state = await DesktopStateStore.open(file);
  await state.initializeHome(home, ["uncertain"]);
  assert.equal(state.activeThread().id, current);
  assert.deepEqual(
    state
      .snapshot()
      .threads.map((t) => t.id)
      .sort(),
    [later.id, current, "moved", "uncertain", "relative"].sort(),
  );
  assert.deepEqual(
    state.workspaceSnapshot().threads.map((t) => t.id),
    [current],
  );
  assert.ok(!("homeMigration" in state.workspaceSnapshot()));
});
test("personal branches share IDs with search, preserve edits, forget deleted sources and isolate installations", () => {
  const db = new Store(":memory:");
  try {
    const mem = new PersonalMemory(db);
    const facts = (["preference", "interest", "knowledge"] as const).map((kind) => ({
      kind,
      title: "Jazz",
      topic: "Música",
      summary: "Jazz moderno",
    }));
    mem.learn("one", "source", facts);
    const roots = mem.query("one", { mode: "overview" }).items;
    const hits = mem.query("one", { mode: "search", query: "jazz" }).items;
    assert.equal(hits.length, 3);
    for (const root of roots) {
      const topic = mem.query("one", { mode: "children", nodeId: root.id }).items[0]!;
      const fact = mem.query("one", { mode: "children", nodeId: topic.id }).items[0]!;
      assert(hits.some((i) => i.id === fact.id));
      assert.equal(mem.query("two", { mode: "get", nodeId: fact.id }).items.length, 0);
      assert.throws(() =>
        mem.edit("one", { id: fact.id, revision: 1, action: "edit", summary: "/Users/private" }),
      );
      mem.edit("one", { id: fact.id, revision: 1, action: "edit", summary: "Jazz latino" });
      mem.learn("one", "late", facts);
      assert.match(mem.context("one", "Jazz"), /latino/);
      assert.throws(() => mem.edit("one", { id: fact.id, revision: 1, action: "delete" }));
      mem.edit("one", { id: fact.id, revision: 2, action: "delete" });
    }
    mem.learn("one", "source", facts);
    mem.learn("one", "unsafe", [{ ...facts[0]!, summary: "/Users/private/token" }]);
    assert.equal(mem.context("one", "Jazz"), "");
    assert(mem.query("one", { mode: "overview" }).items.every((n) => !n.summary));
  } finally {
    db.db.close();
  }
});
test("offline catalog streams data, preserves originals, distinguishes duplicates, manual metadata and queue receipts", async (t) => {
  const dir = await fixture(t),
    root = path.join(dir, "home");
  await mkdir(root);
  const opts = { allowed: () => false, search: async () => assert.fail("unexpected browser") };
  let lib = new MediaLibrary(root, opts);
  const invoke = (name: MediaTool, input: unknown) => lib.invoke(name, input, randomUUID());
  const file = path.join(dir, "test.mp4");
  await writeFile(file, "synthetic bytes for storage testing");
  await assert.rejects(lib.importLocal(file, "copy"), /Formato/);
  await writeFile(file, "0000ftyp synthetic bytes for storage testing");
  const imported = await Promise.all([lib.importLocal(file, "copy"), lib.importLocal(file, "copy")]);
  assert.equal(imported.filter((r) => r.duplicate).length, 1);
  const id = imported[0]!.item.id;
  assert.notEqual((await lib.resolve(id)).file, file);
  const stream = (range?:string, method="GET") => lib.stream(id,new Request("companion-media://local/"+id,{method, headers:range?{range}:{}}));
  const bytes = await readFile(file);
  const head = await stream(undefined,"HEAD");
  assert.equal(head.headers.get("content-length"),String(bytes.length));
  assert.equal(head.body,null);
  for(const [range,start,end] of [["bytes=0-",0,bytes.length-1],["bytes=2-5",2,5],["bytes=-4",bytes.length-4,bytes.length-1],["bytes=7-999",7,bytes.length-1]] as const) {
    const response=await stream(range);
    assert.equal(response.status,206);
    assert.equal(response.headers.get("accept-ranges"),"bytes");
    assert.equal(response.headers.get("content-range"),"bytes "+start+"-"+end+"/"+bytes.length);
    assert.equal(response.headers.get("content-length"),String(end-start+1));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes.subarray(start,end+1));
  }
  for(const range of ["bytes=5-3","bytes=-0","bytes=1000-","bytes=0-1,5-6","bytes=-"]) {
    const response=await stream(range);
    assert.equal(response.status,416);
    assert.equal(response.headers.get("content-range"),"bytes */"+bytes.length);
  }
  const full=await stream();
  assert.equal(full.status,200);
  assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes);
  await (await stream()).body!.cancel();
  const linked = await lib.importLocal(file, "link");
  const moved = path.join(dir, "moved.mp4");
  await rename(file, moved);
  const lookup = async () => {
    const result=await invoke("media_get",{ids:[linked.item.id,id,linked.item.id,"unknown"]});
    assert.ok(result.ok);
    assert.ok(!JSON.stringify(result.data).includes(dir));
    return (result.data as {available?:boolean}[]).map(item=>item.available);
  };
  await assert.rejects(lib.resolve(linked.item.id));
  assert.deepEqual(await lookup(),[false,true,false]);
  await lib.importLocal(moved, "link", undefined, undefined, linked.item.id);
  assert.equal(
    (await lib.resolve(linked.item.id)).file,
    await import("node:fs/promises").then((f) => f.realpath(moved)),
  );
  assert.deepEqual(await lookup(),[true,true,true]);
  await assert.rejects(lib.remove(linked.item.id, true));
  const smart = (
    await invoke("media_collection", {
      action: "create",
      kind: "smart",
      title: "Favoritos",
      filters: { tag: "favorito" },
    })
  ).data as { id: string; count: number };
  assert.equal(smart.count, 0);
  const results = await invoke("media_search", { source: "library", query: "tes" });
  assert.equal((results.data as { items: unknown[] }).items.length, 2);
  await lib.invoke(
    "media_update",
    { itemId: id, revision: 1, patch: { tags: ["favorito"] } },
    "manual",
    true,
  );
  assert.equal(
    ((await invoke("media_collection", { action: "get", id: smart.id })).data as { count: number }).count,
    1,
  );
  await assert.rejects(invoke("media_update", { itemId: id, revision: 2, patch: { tags: ["other"] } }));
  await assert.rejects(invoke("media_search", { source: "youtube", query: "natureza" }), /Web/);
  const play = { action: "play", itemIds: [id, linked.item.id], expectedRevision: 0 };
  await assert.rejects(invoke("media_player", play), /confirmou/);
  let sent = 0;
  const send = async () => {
    sent++;
    return true;
  };
  await lib.invoke("media_player", play, "a", false, send);
  await lib.invoke("media_player", { action: "next", expectedRevision: 1 }, "b", false, send);
  lib.close();
  lib = new MediaLibrary(root, opts);
  await lib.invoke("media_player", { action: "next", expectedRevision: 1 }, "b", false, send);
  assert.equal(sent, 2);
  assert.equal(lib.queue().playing, false);
  assert.equal(lib.queue().index, 1);
  assert.match(await readFile(moved, "utf8"), /synthetic/);
  lib.close();
});
test("detached transport preserves duplicates, rejects stale requests and shares one queue with the agent", async (t) => {
  const dir = await fixture(t),
    root = path.join(dir, "catalog");
  await mkdir(root);
  const lib = new MediaLibrary(root, { allowed: () => false, search: async () => assert.fail("unexpected browser") });
  try {
    const file = path.join(dir, "fixture.mp4");
    await writeFile(file, "0000ftyp synthetic storage test");
    const { item } = await lib.importLocal(file, "link");
    const sent: number[] = [];
    const send = async (q: { index: number }) => {
      sent.push(q.index);
      return true;
    };
    const ids = [item.id, item.id, item.id];
    await lib.invoke(
      "media_player",
      { action: "play", expectedRevision: 0, itemIds: ids },
      "play",
      false,
      send,
    );
    const click = lib.transport("select", 1, 2, send);
    const stale = lib.invoke("media_player", { action: "next", expectedRevision: 1 }, "next", false, send);
    await click;
    await assert.rejects(stale, /fila mudou/);
    assert.equal(lib.queue().index, 2);
    assert.deepEqual(lib.queue().ids, ids);
    assert.equal(lib.playerView().tracks.length, 3);
    assert.ok(!JSON.stringify(lib.playerView()).includes(dir));
    await assert.rejects(lib.transport("select", 2, 3, send));
    await assert.rejects(lib.transport("select", 2, 0, async () => false));
    await lib.transport("select", 2, 1, send);
    lib.persist({ ...lib.queue(), position: 15 });
    await lib.transport("stop", 3, undefined, send);
    assert.deepEqual(sent, [0, 2, 1, 1]);
    assert.deepEqual(lib.queue(), { ids, index: 1, revision: 4, playing: false, position: 0 });
    await lib.invoke("media_player", {action:"play",expectedRevision:4,itemIds:ids},"again",false,send);
    assert.equal(lib.queue().completedCount,0);
    await lib.invoke("media_player",{action:"next",expectedRevision:5},"automatic",true,send,undefined,true);
    assert.equal(lib.queue().completedCount,1);
    await lib.invoke("media_player",{action:"next",expectedRevision:6},"skip",true,send);
    assert.equal(lib.queue().completedCount,undefined);
    assert.equal(lib.recordPosition(item.id,0,6,true,true),false);
    assert.equal(lib.recordPosition(item.id,0,7,true,true),true);
    assert.equal(lib.queue().completedCount,undefined);
    await lib.invoke("media_player",{action:"play",expectedRevision:8,itemIds:[item.id]},"single",false,send);
    assert.equal(lib.recordPosition(item.id,0,9,true,true),true);
    assert.equal(lib.queue().completedCount,1);
    assert.equal(lib.recordPosition(item.id,0,9,true,true),false);
    await lib.invoke("media_player",{action:"play",expectedRevision:10,itemIds:[item.id]},"error",false,send);
    assert.equal(lib.recordPosition(item.id,0,11,true,false),true);
    assert.equal(lib.queue().completedCount,undefined);
  } finally {
    lib.close();
  }
});

test("large import, cancellation, folder traversal and unsupported files", async (t) => {
  const dir = await fixture(t),
    root = path.join(dir, "library"),
    folder = path.join(dir, "files");
  await mkdir(root);
  await mkdir(folder);
  const lib = new MediaLibrary(root, { search: async () => assert.fail("unexpected browser"), allowed: () => false });
  try {
    const file = path.join(folder, "large.webm");
    await writeFile(file, Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    await truncate(file, 257 * 1024 * 1024);
    await symlink(root, path.join(folder, "forbidden"));
    await assert.rejects(lib.importLocal(file, "copy", AbortSignal.abort()));
    const result = await lib.importSelection([folder], "copy", new AbortController().signal, () => {});
    assert.deepEqual(result, { added: 1, failed: 0, duplicates: 0 });
    await assert.rejects(lib.importLocal(path.join(root, "catalog.sqlite"), "link"));
  } finally {
    lib.close();
  }
});
test("YouTube metadata only, no writes on search, no autoplay or arbitrary sources", async (t) => {
  const dir = await fixture(t);
  const calls: string[] = [];
  const library = new MediaLibrary(dir, {
    allowed: () => true,
    search: async query => {
      calls.push(query);
      return references([{href:"/watch?v=0123456789a&list=private",title:"Aula",artist:"Canal",duration:"1:00"}]);
    },
  });
  try {
    const resultPage = await library.invoke("media_search", { source: "youtube", query: "aula" }, "1");
    assert.deepEqual(calls, ["aula"]);
    assert.match(JSON.stringify(resultPage.data), /youtube.com\/watch/);
    assert.doesNotMatch(JSON.stringify(resultPage.data), /private/);
    assert.equal(
      (
        (await library.invoke("media_search", { source: "library", query: "" }, "2")).data as {
          items: unknown[];
        }
      ).items.length,
      0,
    );
    const sourceIds = ["yt-0123456789a", "unknown"];
    const result = await library.invoke("media_import", { mode: "reference", sourceIds }, "save");
    assert.deepEqual(result.data, { added: sourceIds.slice(0, 1), failed: ["unknown"], duplicates: [] });
    await assert.rejects(
      library.invoke(
        "media_player",
        { action: "play", expectedRevision: 0, itemIds: sourceIds.slice(0, 1) },
        "3",
      ),
    );
    assert.equal(library.queue().ids.length, 0);
    await library.invoke(
      "media_update",
      { itemId: sourceIds[0], revision: 1, patch: { tags: ["Minha nota"] } },
      "note",
      true,
    );
    const later = Date.now() + 31 * 86400000;
    t.mock.method(Date, "now", () => later);
    const cached = JSON.stringify((await library.invoke("media_get", { ids: sourceIds }, "after")).data);
    assert.match(cached, /Minha nota/);
    assert.doesNotMatch(cached,/available/);
    assert.doesNotMatch(cached, /Aula|Canal|PT1M/);
  } finally {
    library.close();
  }
});

test("public browser confines requests and returns unique canonical video IDs", () => {
  assert.equal(navigationFailure({code:"ERR_NAME_NOT_RESOLVED",url:"secret"}), "ERR_NAME_NOT_RESOLVED");
  assert.equal(navigationFailure({errno:-20}), "Chromium -20");
  assert.doesNotMatch(navigationFailure({code:"ERR_BAD https://secret", message:"secret"}), /secret/);
  const target = resultsURL("dicas & testes #1");
  assert.equal(new URL(target).searchParams.get("search_query"), "dicas & testes #1");
  assert.throws(() => resultsURL("  "));
  assert(searchResource(target, "mainFrame",target));
  assert(searchResource("https://www.youtube.com/s/player.js","script",target));
  for (const [url,type] of [
    ["https://www.youtube.com/watch?v=0123456789a","mainFrame"],
    ["https://www.youtube.com/video","media"],["https://www.youtube.com/youtubei/v1/player","xhr"],
    ["https://www.youtube.com.evil.invalid/path","script"],["http://localhost/","xhr"]
  ] as const) assert.equal(searchResource(url,type,target),false);
  const rows = references([
    {href:"/watch?v=0123456789a&list=foo",title:"Aula"},
    {href:"/watch?v=0123456789a",title:"duplicado"},
    {href:"https://invalid.example/watch?v=1123456789a",title:"estranho"},
    {href:"/shorts/2123456789a",title:"Curto"},
    {href:"/watch?v=1",title:"inválido"},
  ]);
  const duration = (duration:string) => references([{href:"/watch?v=0123456789a",title:"signal",duration}])[0]?.duration;
  assert.equal(duration("0:310:31"),"0:31");
  assert.equal(duration("2:14:07"),"2:14:07");
  assert.equal(duration("0:91"),undefined);
  assert.deepEqual(rows.map(row=>row.title), ["Aula","Curto"]);
});

for (const agentRuntime of ["standard", "deep"])
  for (const action of ["consumed-observation", "unacknowledged", "unobserved-change", "unclassified-error", "observed-gap", "observed-recheck", "observed-redirected", "observed-stop", "observed-progress", "observed-end", "wrong-source", "wrong-active", "resume-other", "resume-jump", "resume-valid", "resume-missing", "changed-order", "stale-receipt", "repeated-targets", "video", "wrong-format", "partial-video", "partial-play", "partial-denied", "partial-mismatch", "partial-copies", "only-copies", "restricted-copies", "redirect-copies", "extra-operation", "decline-play", "invalid-arguments", "choice", "continuation", "lookup-only", "batch", "search", "discovery", "regression", "blocked", "create", "decline", "audio", "cancel-download", "transfer-error", "plan-read", "ranked-page"])
    test(agentRuntime + " Home " + action + " via service and host", async (t) => {
      const transferError = action === "transfer-error";
      const cancelled = action === "cancel-download" || transferError;
      const refusedPlay = action === "decline-play";
      const ranked = action === "ranked-page";
      const mismatch = action === "partial-mismatch";
      const videoBatch = action === "partial-video";
      const playAvailable = videoBatch || action === "partial-play" || action === "partial-denied" || mismatch;
      const playApproved = videoBatch || action === "partial-play";
      const onlyCopies = action === "only-copies";
      const partial = onlyCopies || playAvailable || action === "partial-copies";
      const acquisitionIds: string[] = [];
      const restricted = action === "restricted-copies";
      const redirect = action === "redirect-copies";
      const copies = partial || restricted || redirect;
      const wrongFormat = action === "wrong-format";
      const wrongSource = action === "wrong-source";
      const resume = action.startsWith("resume-");
      const ambiguous = action === "unclassified-error" || action === "unacknowledged" || action === "unobserved-change";
      const badPlayback = ambiguous || (resume && action !== "resume-valid") || action === "changed-order" || action === "stale-receipt" || action === "wrong-active";
      const observations: Record<string,{revision:number;index:number;playing:boolean}> = {
        "observed-gap": {revision:7,index:0,playing:false},
        "observed-recheck": {revision:7,index:0,playing:false},
        "observed-redirected": {revision:7,index:0,playing:false},
        "observed-stop": {revision:7,index:0,playing:false},
        "observed-progress": {revision:8,index:1,playing:true},
        "observed-end": {revision:11,index:3,playing:false},
      };
      const gap = action==="observed-gap";
      const recheck = action==="observed-recheck", redirected = action==="observed-redirected";
      const inspect = gap || recheck || redirected;
      const observed = observations[action];
      const consumed = action === "consumed-observation";
      const repeated = action === "repeated-targets";
      const video = videoBatch || !!observed || action === "video" || wrongFormat;
      const selectedFormat = videoBatch ? { format:"video" } : {};
      const audio = consumed || wrongSource || repeated || resume || badPlayback || copies || video || action === "audio" || ranked || refusedPlay || cancelled;
      const sourceId = "yt-0123456789a";
      const itemId = "e".repeat(64);
      const steps: {name:string;args:Record<string,unknown>;data:Record<string,unknown>}[] = [
        { name: "media_search", args: { source: "youtube", query: "aula" }, data: { items: [{ id: sourceId, title: "Aula" }] } },
        { name: "media_acquire", args: { sourceId }, data: { itemId, duplicate: false, sourceId } },
        { name: "media_player", args: { action: "state" }, data: { revision: 3, index:0, playing: false, ids: [] } },
        { name: "media_player", args: { action: "play", expectedRevision: 3, itemIds: [itemId] },
          data: { revision: 4, ids: [itemId], index: 0, playing: true } },
      ];
      if (observed) {
        // Late read after a change. Duplicate occurrences have independent positions.
        const other = "a".repeat(64);
        const sequence = [itemId, other, other, itemId];
        steps[2]!.data = {revision:5,ids:[itemId,other],index:0,playing:false};
        steps[3]!.args.itemIds = sequence;
        steps[3]!.data = {revision:6, ids:sequence, index:0, playing:true, completedCount:0};
        steps[3]!.args.expectedRevision = 5;
        steps.push({name:"media_player",args:{action:"state"},data:{ids:sequence,...observed}});
        if (redirected) steps.at(-1)!.data.ids = [other,itemId,other,itemId];
        if (inspect) steps.push({name:"media_get",args:{ids:[itemId,other]},
          data:{items:[{id:other,available:false},{id:itemId,available:true}]}});
        if (recheck) steps.push({name:"media_get",args:{ids:[other]},data:{items:[{id:other,available:true}]}});
      }
      if (wrongSource) steps[1]!.data.sourceId = "yt-0123456789b";
      // The original read must not authorize a second command, even if the
      // executor can predict the next version from the first change.
      if (consumed) steps.push({name:"media_player",args:{action:"pause",expectedRevision:4},
        data:{revision:5,ids:[itemId],index:0,playing:false}});
      if (badPlayback || repeated) {
        const other = "a".repeat(64);
        steps[3]!.args.itemIds = [itemId, other, itemId];
        steps[3]!.data.ids = action === "changed-order" ? [itemId, itemId, other] : [itemId, other, itemId];
        if (action === "stale-receipt") steps[3]!.data.revision = 3;
        if (action === "wrong-active") steps[3]!.data.index = 2;
      }
      if (resume) {
        const other = "a".repeat(64), ids=[itemId,other,itemId];
        steps[2]!.data={revision:3,index:2,playing:false,ids};
        if (action === "resume-missing") steps[2]!.data = {revision:3};
        delete steps[3]!.args.itemIds;
        steps[3]!.data={revision:4,index:action==="resume-jump"?0:2,playing:true,
          ids:action==="resume-other"?[itemId,itemId,itemId]:ids};
      }
      if (video) {
        steps[1]!.args.format = "video";
        if (!wrongFormat) steps[1]!.data.format = "video";
      }
      const ids = ["a","b","c","d"].map(suffix => "yt-0123456789" + suffix);
      if (copies) {
        steps[0]!.data.items = ids.map(id => ({id,title:"Aula "+id}));
        steps.splice(1,3,...ids.slice(0,3).map((sourceId,i)=>({
          name:"media_acquire",args:{sourceId,...selectedFormat}, data:{itemId:String(i+1).repeat(64),duplicate:false,sourceId}
        })));
      }
      if (ranked) {
        steps.unshift({name:"media_search", args:{source:"youtube",query:"aula"},
          data:{items:[],next:"cursor-x"}});
        Object.assign(steps[1]!.args,{cursor:"cursor-x"});
      }
      const regression = action === "regression";
      const blocked = action === "blocked";
      const choice = action === "choice";
      let decisions = 0, resolved = false, premature = false;
      const batch = action === "batch";
      const continuation = action === "continuation";
      const queries: string[] = [];
      const discovery = batch || regression || blocked || action === "discovery";
      let scopes = 0, verdicts = 0;
      const items = Array.from({ length: 10 }, (_, i) => ({ id: "id" + i, title: "Aula " + i,
        url: "https://example.org/lesson/" + i, extra: "x".repeat(400) }));
      const initial = "Aulas " + items.map(item => item.url).join(" ");
      const lookupOnly = action === "lookup-only";
      const searching = discovery || lookupOnly || action === "search" || action === "plan-read";
      let reviewed = false;
      const directory = await fixture(t),
        store = new Store(":memory:"),
        service = new AgentService(store, directory);
      const reg: Registration = {
        id: "home-test",
        profile: "default",
        product: "companion-mac",
        providers: ["ollama"],
        workspace: directory,
        hostTools: [],
      };
      const api = (method: string, input: unknown = {}) => service.dispatch(reg, method, input, "mac");
      let calls = 0, stalled = false;
      class Executor extends BaseChatModel {
        _llmType() {
          return "home-fixture";
        }
        bindTools() {
          return this;
        }
        async _generate(_messages: BaseMessage[]) {
          if (lookupOnly) {
            assert.match(_messages.filter(m => m.getType() === "system").map(m => m.text).join(" "), /filtered lookup/);
          }
          if (continuation) {
            const context = _messages.filter(m => m.getType() === "system").map(m => m.text).join(" ");
            assert.match(context,/consultar identificadores/);
            assert.match(context,/usar dados já salvos/);
            assert.match(context,/Criar coleção/);
          }
          if (lookupOnly && _messages.some(m => m.name === "media_search")) {
            const result = JSON.parse(_messages.find(m => m.name === "media_search")!.text);
            assert.equal(result.coverage.scope, "literal_filter");
            assert.deepEqual(result.coverage.inventoryRequest, {source:"library",query:""});
          }
          if (lookupOnly && !_messages.some(m => m.text.includes("No successful lookup"))) {
            const message = new AIMessage("Uma resposta sem consultar a fonte.");
            return {generations:[{message,text:message.text}]};
          }
          if (lookupOnly && _messages.some(m => m.text.includes("Only filtered matches")) &&
              !_messages.some(m => m.name === "media_search" && JSON.parse(m.text).coverage.scope === "inventory")) {
            const message = new AIMessage({content:"",tool_calls:[{name:"media_search",id:"list02",type:"tool_call",
              args:{source:"library",query:""}}]});
            return {generations:[{message,text:message.text}]};
          }
          if (action === "extra-operation" && !resolved) {
            resolved=true;
            const message=new AIMessage({content:"",tool_calls:[{name:"media_import",id:"extra",args:{sourceIds:[sourceId],mode:"reference"},type:"tool_call"}]});
            return {generations:[{message,text:""}]};
          }
          if(action==="extra-operation" && !calls) assert.match(_messages.at(-1)!.text,/outside the confirmed scope/);
          if (action === "invalid-arguments" && !resolved) {
            resolved=true;
            const message = new AIMessage({content:"",tool_calls:[1,2,3].map(i => ({
              name:"media_collection", args:{action:"create",members:42}, id:"bad"+i, type:"tool_call" as const
            }))});
            return {generations:[{message,text:message.text}]};
          }
          if (action === "invalid-arguments" && !calls) {
            const failures = _messages.filter(m => m.name === "media_collection");
            assert.equal(failures.length,3);
            for (const failure of failures) assert.match(failure.text,/members/);
          }
          if (choice && !decisions) {
            const message = new AIMessage({content:"",tool_calls:[{name:"ask_user",id:"choice",type:"tool_call",
              args:{prompt:"Qual título?", options:[{label:"Aulas",description:"Material de estudo"},{label:"Outro",description:"Outro título"}]}}]});
            return {generations:[{message,text:""}]};
          }
          if (audio && !premature) {
            premature = true;
            const message = new AIMessage({content:"",tool_calls:[{name:"media_acquire",id:"premature",args:{sourceId},type:"tool_call"}]});
            return {generations:[{message,text:""}]};
          }
          if (audio) {
            if (!calls) assert.match(_messages.at(-1)!.text,/required lookup first/);
            if (ranked && calls === 1) {
              if (!stalled) {
                stalled = true;
                const result = JSON.parse(_messages.find(m=>m.name==="media_search")!.text);
                assert.deepEqual(result.coverage.nextRequest,steps[1]!.args);
                const message = new AIMessage("Resultado ausente na primeira página.");
                return {generations:[{message,text:message.text}]};
              }
              assert.match(_messages.at(-1)!.text,/ranked search is partial/);
            }
            if (playAvailable && calls >= 2) {
              // An early answer, a missing state read, an unrelated item, a stale
              // revision and a repeated play must not dispatch additional writes.
              const sequence = [
                undefined,
                { action:"play", expectedRevision:0, itemIds:acquisitionIds },
                { action:"state" },
                { action:"play", expectedRevision:0, itemIds:[...acquisitionIds,itemId] },
                { action:"play", expectedRevision:1, itemIds:acquisitionIds },
                { action:"play", expectedRevision:0, itemIds:acquisitionIds },
                { action:"play", expectedRevision:0, itemIds:acquisitionIds },
              ];
              const args=sequence[calls++ - 2];
              const message=args ? new AIMessage({content:"",tool_calls:[{
                name:"media_player",args,id:"player"+calls,type:"tool_call"
              }]}) : new AIMessage("Concluído.");
              return {generations:[{message,text:message.text}]};
            }
            if (copies && calls) {
              const selected = calls===1 ? ids.slice(0,3) : calls===2 && !onlyCopies ? [ids[1],ids[3]] : [];
              const message = selected.length ? new AIMessage({content:"",tool_calls:selected.map((sourceId,i) => ({
                name:"media_acquire", args:{sourceId,...selectedFormat}, id:"select"+calls+i, type:"tool_call" as const
              }))}) : new AIMessage("Tudo pronto.");
              calls++;
              return {generations:[{message,text:message.text}]};
            }
            if (observed && calls===5) {
              const context=_messages.filter(m => m.getType()==="system").map(m=>m.text).join(" ");
              assert.match(context, /"latestObservation":/);
              assert.match(context, /"outstanding":\[\]/);
            }
            if (inspect && calls===6) {
              const context=_messages.filter(m => m.getType()==="system").map(m=>m.text).join(" ");
              if (redirected) assert.doesNotMatch(context,/"prerequisites":/);
              else assert.match(context,/"unavailable":\[2,3\]/);
            }
            if (recheck && calls===7) {
              const context=_messages.filter(m => m.getType()==="system").map(m=>m.text).join(" ");
              assert.match(context,/"unavailable":\[\],"unavailableCount":0,"unknown":2/);
            }
            const step = (cancelled || wrongFormat || wrongSource) && calls >= 2 ? undefined : steps[calls++];
            const message = step ? new AIMessage({
              content: "",
              tool_calls: [{ name: step.name, args: step.args, id: "audio" + calls, type: "tool_call" }],
            }) : new AIMessage(observed ? "A sequência segue em reprodução." : "Aula salva e em reprodução.");
            return { generations: [{ message, text: message.text }] };
          }
          const message =
            ++calls === 1
              ? new AIMessage({
                  content: "",
                  tool_calls: batch ? Array.from({length:10}, (_, i) => ({
                    name:"media_search", args:{source:"youtube",query:"test"+i}, id:"batch"+i, type:"tool_call" as const,
                  })) : [
                    {
                      name: searching ? "media_search" : "media_collection",
                      args:
                        searching
                          ? { source: discovery ? "youtube" : "library", query: "aula" }
                          : { action: "create", kind: "fixed", title: "Aulas", members: [] },
                      id: "call01",
                      type: "tool_call",
                    },
                  ],
                })
              : new AIMessage(
                  searching
                    ? regression ? (calls === 2 ? initial : "Confira a lista.") : blocked ? "Acesso indisponível" : "Uma aula encontrada."
                    : action === "create" || action === "invalid-arguments" || action === "extra-operation" || continuation || choice
                      ? "Coleção Aulas criada."
                      : "Criação recusada.",
                );
          return { generations: [{ message, text: message.text }] };
        }
      }
      const evaluator = {
        withStructuredOutput: (_: unknown, { name }: { name: string }) => ({
          invoke: async (messages: BaseMessage[]) => {
            if (lookupOnly && name === "completion_verdict") assert.match(JSON.stringify(messages), /filtered or paginated/);
            if (lookupOnly && ["task_contract","delivery_intent_review"].includes(name))
              return {outcome:"execution",objective:"incorrect import",requiredEvidence:"media_effect",requiredEffects:["media_import"]};
            if (lookupOnly && name === "continuation_destination") {
              assert.doesNotMatch(JSON.stringify(messages), /incorrect import/);
              resolved=true;
              return {goal:"Encontrar aula", coverage:"inventory", primary:"information",lookup:"media_read",additional:[],inputs:[]};
            }
            if (onlyCopies && name === "continuation_destination")
              return {goal:"Baixar",lookup:"media_read",primary:"media_acquire",inputs:[],
                additional:["segunda", "terceira"].map(result => ({result,operation:"media_acquire"}))};
            if (audio && name === "sequence_review") {
              const { proposals } = JSON.parse(messages.at(-1)!.text);
              assert.equal(proposals.step_0.name, "media_acquire");
              if (playAvailable) {
                assert.deepEqual(Object.values<{name:string;occurrence:number;of:number}>(proposals).map(v=>[v.name,v.occurrence,v.of]),[
                  ["media_acquire",1,3],["media_acquire",2,3],["media_acquire",3,3],["media_player.play",1,1]
                ]);
                return {goal:"Baixar e ouvir",lookup:"media_read",checks:{
                  step_0:"requested",step_1:"requested",step_2:"requested",step_3:"requested"
                },complete:true};
              }
              assert.equal(proposals.step_1.name, "media_player.play");
              return {goal:"Baixar e ouvir",lookup:"media_read", checks:{step_0:"requested",step_1:"requested"},complete:true};
            }
            if ((action === "invalid-arguments" || action === "extra-operation" || action === "decline") && name === "continuation_destination") return {goal:"Criar coleção",primary:"media_collection.create",lookup:"media_read",inputs:[],additional:[]};
            if (choice && ["task_contract","delivery_intent_review"].includes(name))
              return {outcome:"plan", objective:"Consultar",requiredEvidence:"none"};
            if (choice && name === "continuation_destination") {
              assert.match(JSON.parse(messages.at(-1)!.text).userDirection,/Aulas/);
              resolved=true;
              return {goal:"Criar coleção Aulas",primary:"media_collection.create",lookup:"media_read",inputs:[],additional:[]};
            }
            if (choice && name === "completion_verdict")
              assert.match(JSON.stringify(JSON.parse(messages.at(-1)!.text).directions),/Aulas/);
            if (continuation && ["task_contract","delivery_intent_review"].includes(name))
              return {outcome:agentRuntime === "deep" ? "plan" : "execution", objective:"Consultar", requiredEvidence:"media_read"};
            if (continuation && name === "completion_verdict") {
              const contract = JSON.parse(messages.at(-1)!.text).contract;
              assert.equal(contract.outcome,"execution");
              assert.deepEqual(contract.requiredEffects,["media_collection.create"]);
            }
            if (continuation && name === "continuation_destination") {
              const context=JSON.parse(messages.at(-2)!.text);
              assert.deepEqual(context.previousResults,[]);
              assert.match(context.history[0].content,/Crie a coleção/);
              return {goal:"Criar coleção",primary:"media_collection.create",lookup:"media_read",additional:[],inputs:[
                {result:"usar dados já salvos",role:"existing_input"},
                {result:"consultar identificadores",role:"prerequisite"}
              ]};
            }
            if (action === "create" && name === "task_contract")
              return { outcome: "workspace_change", objective: "incorrect file owner", requiredEvidence: "none" };
            if (action === "create" && name === "delivery_intent_review") {
              assert.doesNotMatch(JSON.stringify(messages), /incorrect file owner/);
              assert.match(JSON.stringify(messages), /media_collection.create/);
              return { outcome: "answer", objective: "wrong text scope", requiredEvidence: "media_read" };
            }
            if (name === "continuation_destination" && (discovery || action === "plan-read"))
              return {goal:"Procurar",primary:"information",lookup:"media_read",additional:[],inputs:[]};
            if (name === "continuation_destination") {
              assert.match(JSON.stringify(messages), new RegExp(itemId));
              assert.doesNotMatch(JSON.stringify(messages), /wrong text scope/);
              return searching ? { goal: "Procurar", primary:"information",lookup:"media_read",additional:[],inputs:[] }
                : { goal: "Criar coleção", primary:"media_collection.create",lookup:"media_read",inputs:[],additional:[] };
            }
            if (videoBatch && ["task_contract","delivery_intent_review"].includes(name)) {
              assert.match(JSON.stringify(messages), /self-contained observable result or question/);
              assert.doesNotMatch(JSON.stringify(messages), /Number acceptanceCriteria/);
            }
            if (onlyCopies && ["task_contract","delivery_intent_review"].includes(name))
              return {outcome:"execution",objective:"Baixar",requiredEvidence:"media_effect",
                requiredEffects:["media_acquire","media_acquire","media_acquire"]};
            if (playAvailable && name === "task_contract")
              return {outcome:"execution",objective:"Baixar e ouvir",requiredEvidence:"media_effect",
                requiredEffects:["media_acquire","media_player.play"]};
            if (audio && name === "task_contract") {
              return { outcome: agentRuntime === "deep" ? "plan" : "answer", objective: "incorrect written hypothesis", requiredEvidence: "none" };
            }
            if (audio && name === "delivery_intent_review") {
              assert.doesNotMatch(JSON.stringify(messages), /incorrect written hypothesis/);
              assert.match(JSON.stringify(messages), /media_player.play/);
              assert.match(JSON.stringify(messages), observed ? /Confira se a sequência continua/ :
                video ? /Baixe e reproduza o vídeo autorizado/ : /Baixe e toque/);
              assert.match(JSON.stringify(messages), /media_acquire/);
              return { outcome: "execution", objective: observed ? "Iniciar e conferir a sequência das aulas" : "Baixar e ouvir a aula", requiredEvidence: "media_effect",
                requiredEffects: playAvailable ? ["media_acquire","media_acquire","media_acquire","media_player.play"]
                  : ["media_acquire", "media_player.play"] };
            }
            if (discovery && ["task_contract", "delivery_intent_review"].includes(name)) {
              assert.match(JSON.stringify(messages), /media_read/);
              return { outcome:"answer", objective:"Buscar uma aula", requiredEvidence:"none", validationCriteria:["c1"] };
            }
            if (discovery && name === "evidence_scope_review") {
              assert.match(JSON.stringify(messages), /media_read/);
              reviewed = true;
              if (regression && ++scopes === 1)
                return { delivery:"independent_check", objective:"Consultar", validationCriteria:[], acceptanceCriteria:["Consultar"] };
              return { delivery:"media_read", objective:"Pesquisar aula", validationCriteria:["c1"], acceptanceCriteria:["Título e link", "extraneous biography"] };
            }
            if (name === "task_contract" || name === "delivery_intent_review")
              return searching
                ? { outcome: action === "plan-read" ? "plan" : "answer", objective: "Encontrar aula", requiredEvidence: "media_read" }
                : { outcome: "execution", objective: "Criar coleção", requiredEvidence: "media_effect" };
            if (name === "completion_verdict" && batch) {
              const evidence = JSON.parse(messages.at(-1)!.text);
              assert.equal(evidence.omittedOperations, 0);
              assert.deepEqual(evidence.executionEvidence.map((e:{detail:string}) => JSON.parse(e.detail).input.query), queries.slice(1));
            }
            if (name === "completion_verdict" && regression) {
              const evidence = JSON.parse(messages.at(-1)!.text);
              assert.doesNotMatch(JSON.stringify(evidence), /extraneous biography/);
              assert.match(JSON.stringify(evidence.toolEvidence), /lesson\/9/);
              if (++verdicts === 1) return { verdict:"needs_work", reason:"Clarify" };
              assert.equal(evidence.previousDraft, initial);
              assert.equal(evidence.draftAnswer, "Confira a lista.");
              return { verdict:"satisfied", selectedDraft:"previous", reason:"Supported references" };
            }
            if (name === "completion_verdict" && !observed && !audio)
              assert.ok(!messages.some(m=>m.text.startsWith("Ordered work:")));
            // Scripted review deliberately challenges the executor's optimistic
            // draft. This checks the graph's evidence transport, not model skill.
            if (name === "completion_verdict" && observed) {
              const instructions=messages.filter(m=>m.text.startsWith("Ordered work:"));
              assert.equal(instructions.length,1);
              assert.doesNotMatch(instructions[0]!.text, new RegExp(itemId));
              const proof=JSON.parse(messages.at(-1)!.text);
              const trace=proof.executionEvidence.flatMap((e:{progress?:unknown})=>e.progress ? [e.progress] : []);
              const details={available:2,unavailable:[2,3],unavailableCount:2,unknown:0};
              assert.deepEqual(trace.slice(0,3), [
                {revision:5,position:1,total:2,active:false,remaining:1},
                {revision:6,position:1,total:4,active:true,remaining:3,sameSequence:true,completed:0},
                {revision:observed.revision,position:observed.index+1,total:4,active:observed.playing,sameSequence:!redirected,
                  remaining:3-observed.index}
              ]);
              assert.equal(trace.length,recheck ? 5 : gap ? 4 : 3);
              const latest=trace.at(-1)!;
              if (gap || recheck) assert.deepEqual(trace[3],{...trace[2],prerequisites:details});
              if (recheck) assert.deepEqual(latest,{...trace[2],
                prerequisites:{available:2,unavailable:[],unavailableCount:0,unknown:2}});
              assert.deepEqual(JSON.parse(instructions[0]!.text.slice(instructions[0]!.text.indexOf("{"))),
                {lastChange:trace[1],latestObservation:latest});
              assert.match(proof.currentRequest,/Confira se a sequência continua/);
              assert.match(proof.draftAnswer,/em reprodução/);
              if (gap) return {verdict:"blocked",reason:"Sequência inativa no item 1 de 4. Itens 2 e 3 indisponíveis na consulta."};
              if (latest.remaining && !latest.active)
                return {verdict:"blocked",reason:"Sequência inativa no item 1 de 4. Verifique o próximo item para continuar."};
              if (latest.remaining)
                return {verdict:"satisfied",requestedStage:"progress",reportedStage:"progress",reason:"Em andamento, sem prova de conclusão."};
              return {verdict:"blocked",reason:"O último item foi selecionado. O estado atual não confirma a reprodução completa nem uma sequência ativa."};
            }
            if (name === "completion_verdict")
              return { verdict: "satisfied", reason: "Catálogo observado", acceptedChecks: [], requestedStage:"start", reportedStage:"start" };
            return {
              frontId: null,
              frontTitle: "Estudo",
              title: "Aula",
              summary: "Consulta",
              records: [],
              personal: [
                { scope:"this_task", kind:"interest", topic:"Som", title:"Só nesta rodada", summary:"Preferência temporária", evidence:"Gosto de jazz moderno" },
                {
                  scope:"lasting", kind: "interest",
                  topic: "Som",
                  title: "Jazz",
                  summary: "Jazz moderno",
                  evidence: "Gosto de jazz moderno",
                },
                {
                  scope:"lasting", kind: "interest",
                  topic: "Arte",
                  title: "Pintura",
                  summary: "Pintura",
                  evidence: "Gosto de pintura",
                },
              ],
            };
          },
        }),
      };
      t.mock.method(ProviderModels.prototype, "model", (role = "executor") =>
        role === "executor" ? new Executor({}) : evaluator,
      );
      try {
        await assert.rejects(api("desktop.home.query", { mode: "overview" }));
        const secret = randomUUID();
        await api("desktop.home.bind", { secret });
        await assert.rejects(
          service.dispatch(
            { ...reg, product: "companion-vscode" },
            "desktop.home.bind",
            { secret: randomUUID() },
            "editor",
          ),
        );
        const session = (await api("sessions.create", { title: "test" })) as { id: string };
        const run = (await api("desktop.start", {
          sessionId: session.id,
          key: "test",
          spec: {
            thread: { id: "test", title: "test", messages: continuation ? [
              {id:"u",createdAt:1,role:"user",text:"Crie a coleção Aulas."},
              {id:"a",createdAt:2,role:"assistant",text:"Posso consultar primeiro?"}
            ] : action === "create" || action === "search" ? [
              { id: "result", createdAt: 0, role: "assistant", outcome: "verified", text: "Objeto salvo",
                outputs: { report: { references: [{ operation: "media_collection.create", id: itemId }] } } }
            ] : [], createdAt: 0, updatedAt: 0 },
            ...(audio ? { authorizedAudio: true } : {}),
            ...(video ? { authorizedVideo: true } : {}),
            request:
              (observed ? "Baixe o vídeo autorizado da primeira aula. Use também a segunda, já salva. Inicie na ordem primeira, segunda, segunda, primeira. Confira se a sequência continua." :
                continuation ? "Pode." : onlyCopies ? "Baixe as três primeiras aulas autorizadas." : videoBatch ? "Baixe e reproduza o vídeo autorizado de cada uma das três aulas, mesmo se só algumas estiverem disponíveis." : playAvailable ? "Baixe e toque as três primeiras aulas autorizadas, mesmo se só algumas estiverem disponíveis." : copies ? "Baixe e toque as três primeiras aulas autorizadas." : video ? "Baixe e reproduza o vídeo autorizado da minha aula." : audio ? "Baixe e toque minha aula autorizada." : discovery ? "Pesquise vídeos sobre jazz." : searching ? "Procure aula na biblioteca." : "Crie a coleção Aulas.") +
              " Gosto de jazz moderno.",
            workspacePath: directory,
            modelRoles: { executor: "fixture" },
            dockerSandboxEnabled: false,
            mode: mismatch ? "execute" : "review",
            agentRuntime,
            assistantMessageId: "fixture",
            contextPages: [],
          },
        })) as Run;
        const {RunMediaConsent} = await import("../desktop/media-consent");
        const consent = new RunMediaConsent(() => true, () => {});
        let prompts = 0;
        if (partial) await mkdir(path.join(directory,"media"), {recursive:true});
        const lib = partial ? new MediaLibrary(directory, {
          allowed: () => true,
          search: async () => references(ids.map(id => ({href:"/watch?v="+id.slice(3),title:"Aula "+id,
            ...(videoBatch ? {duration:"0:31"} : {})}))),
          acquire: async (source, folder, _signal, grant, format) => {
            assert.equal(format, videoBatch ? "video" : "audio");
            await grant!.authorize(format,async () => {
              prompts++;
              return {response:2,checkboxChecked:true};
            },()=>true);
            await writeFile(path.join(folder,videoBatch ? "video.mp4" : "audio.mp3"),
              Buffer.concat([Buffer.from((videoBatch ? "0000ftypisom" : "ID3")+source.id),Buffer.alloc(1024)]));
            if (source.id === ids[1]) throw new AcquisitionError(videoBatch ? "conversion" : "unavailable");
          },
        }) : undefined;
        if (lib) t.after(()=>lib.close());
        let observations = 0;
        let hosts = 0,
          approvals = 0;
        for (let i = 0; i < 350; i++) {
          if (choice && store.run(reg,run.id).state === "awaiting_input") {
            const [question] = await api("runs.inputs.list",{runId:run.id}) as {interruptId:string}[];
            decisions++;
            await api("runs.inputs.respond",{runId:run.id,interruptId:question!.interruptId,response:{kind:"freeform",text:"Aulas"}});
          }
          const waiting = (await api("host.poll")) as {
            id: string;
            kind: string;
            payload: { tool: string; input: { source?:string }; mediaOperation?: string; mediaFormat?: string };
          }[];
          if (batch) assert.ok(waiting.length <= 1);
          for (const w of waiting) {
            if (w.kind === "approval") {
              approvals++;
              if (playAvailable && approvals === (mismatch ? 1 : 4)) {
                assert.match(JSON.stringify(w.payload),/disponíveis/);
                if (videoBatch) assert.match(JSON.stringify(w.payload), /duração anunciada 0:31/);
                assert.equal(w.payload.mediaOperation, undefined);
                await api("approvals.respond",{id:w.id,value:playApproved || mismatch});
                continue;
              }
              if (video && (approvals===1 || videoBatch)) assert.equal(w.payload.mediaFormat,"video");
              assert.equal(w.payload.mediaOperation, audio && (copies || approvals === 1) ? "media_acquire" : undefined);
              await api("approvals.respond", { id: w.id, value: redirect && approvals===2
                ? {approved:false,guidance:"Pare após a primeira aula."}
                : action !== "decline" && !(refusedPlay && approvals===2) });
              continue;
            }
            if (audio) {
              // A stopped operation may inspect prerequisites between two
              // observations. None of these reads can dispatch a change.
              if ((action==="observed-stop" || action==="observed-end") && hosts===steps.length && w.payload.tool==="media_get") {
                assert.equal(observations,1);
                const other = "a".repeat(64);
                assert.deepEqual(w.payload.input,{ids:action==="observed-end" ? [itemId] : [itemId,other]});
                await api("host.respond",{id:w.id,value:{ok:true,data:[
                  ...(action==="observed-stop" ? [{id:other,available:false}] : []),{id:itemId,available:true}
                ],detail:"inspected"}});
                continue;
              }
              if (badPlayback && hosts===4) {
                assert.equal(w.payload.tool,"media_player");
                assert.deepEqual(w.payload.input,{action:"state"});
                assert.equal(++observations,1);
                const data = action==="unobserved-change" ? {...steps[3]!.data} : steps[2]!.data;
                await api("host.respond",{id:w.id,value:{ok:true,data,detail:"observed"}});
                continue;
              }
              if (w.payload.tool === "media_player" &&
                  (w.payload.input as {action?:string}).action === "state" &&
                  (consumed && hosts === 4 || hosts === steps.length && steps.at(-1)?.args.action === "play" ||
                   (observed?.playing || action==="observed-stop" || action==="observed-end") && hosts === steps.length ||
                   playAvailable && hosts === 6)) {
                assert.deepEqual(w.payload.input, {action:"state"});
                assert.ok(++observations <= (action==="observed-stop" || action==="observed-end" ? 2 : 1));
                const data = consumed ? steps[3]!.data : playAvailable ? lib!.queue() : steps.at(-1)!.data;
                await api("host.respond",{id:w.id,value:{ok:true,data,detail:"inspected"}});
                continue;
              }
              if (playAvailable && hosts >= 4) {
                assert.equal(w.payload.tool,"media_player");
                assert.deepEqual(w.payload.input, hosts++ === 4 ? {action:"state"} :
                  {action:"play",expectedRevision:0,itemIds:acquisitionIds});
                const value = await lib!.invoke("media_player",w.payload.input,w.id,false,async queue=>{
                  assert.deepEqual(queue.ids, acquisitionIds);
                  return true;
                },consent);
                const reply = mismatch && hosts === 6
                  ? {...value,data:{...(value.data as object),ids:[...acquisitionIds].reverse()}} : value;
                await api("host.respond",{id:w.id,value:reply});
                continue;
              }
              if (consumed) assert.ok(hosts < 4, "second command without an intervening observation");
              if (action === "resume-missing") assert.ok(hosts < 3, "Unobserved change dispatched");
              const step = steps[hosts++];
              assert.ok(step, "Unexpected media operation");
              assert.equal(w.payload.tool, step.name);
              assert.deepEqual(w.payload.input, step.args);
              if (lib) {
                const value = await lib.invoke(step.name as MediaTool,step.args,w.id,false,undefined,consent).catch(error => {
                  if (!(error instanceof AcquisitionError) || !consent.canSkipTarget(error.code,videoBatch ? "video" : "audio")) throw error;
                  return {ok:false,code:error.code,recovery:"skip_target",error:error.message,data:undefined};
                });
                if (step.name==="media_acquire" && value.ok) acquisitionIds.push((value.data as {itemId:string}).itemId);
                await api("host.respond",{id:w.id,value});
                continue;
              }
              const value = action==="unclassified-error" && hosts===4
                ? {ok:false,code:"unknown",error:"diagnostic should not leak"}
                : ambiguous && hosts===4
                ? {ok:false,error:"diagnostic should not leak"}
                : restricted && hosts===3
                ? {ok:false,code:"restricted",recovery:"skip_target",error:"Falha de teste"}
                : cancelled && step.name === "media_acquire"
                ? transferError ? {ok:false, code:"transport", recovery:"inspect_only", error:"Conexão interrompida"}
                  : { ok: false, error: "Download cancelado. Nenhuma cópia foi feita." }
                : { ok: true, data: step.name==="media_get" ? step.data.items : step.data, detail: step.name };
              await api("host.respond", { id: w.id, value });
              continue;
            }
            assert.equal(w.payload.tool, searching ? "media_search" : "media_collection");
            if (discovery) assert.equal(w.payload.input.source, "youtube");
            hosts++;
            if (batch) {
              queries.push((w.payload.input as {query:string}).query);
              if (hosts === 1) {
                await api("host.respond", {id:w.id,value:{ok:false,code:"busy_before_dispatch",error:"occupied"}});
                continue;
              }
            }
            if (action === "create") {
              service.disconnect("mac");
              await service.dispatch(reg, "desktop.home.bind", { secret: randomUUID() }, "other");
              await assert.rejects(service.dispatch(reg, "runs.resume", { id: run.id }, "other"));
              assert.deepEqual(await service.dispatch(reg, "host.poll", {}, "other"), []);
              await api("desktop.home.bind", { secret });
              await api("runs.resume", { id: run.id });
              assert.deepEqual(await api("host.poll"), [w]);
            }
            await api("host.respond", {
              id: w.id,
              value: blocked ? {ok:false, error:"ERR_CONNECTION_RESET"} : {
                ok: true,
                data:
                  searching
                    ? { items: regression ? items : [{ title: "Aula" }] }
                    : { id: "123", title: "Aulas", members: [], revision: 1 },
                detail: searching ? "Aula encontrada" : "Coleção criada",
              },
            });
          }
          const state = store.run(reg, run.id);
          if ((copies || blocked || cancelled || wrongFormat || wrongSource || badPlayback || (observed && action !== "observed-progress") || refusedPlay || action === "decline") && state.state === "failed") break;
          if (action === "invalid-arguments") assert.notEqual(state.state, "awaiting_reconciliation");
          assert.notEqual(state.state, "failed", JSON.stringify(state.result ?? state.error));
          if (
            state.state === "completed" &&
            ((await api("desktop.home.query", { mode: "search", query: "jazz" })) as { items: unknown[] })
              .items.length
          )
            break;
          await new Promise((r) => setTimeout(r, 10));
        }
        if (lookupOnly) assert.ok(resolved);
        if (ranked) assert.ok(stalled);
        if (choice) { assert.equal(decisions,1); assert.equal(resolved,true); }
        assert.equal(reviewed, discovery);
        assert.equal(approvals, mismatch ? 1 : playAvailable ? 4 : copies ? partial ? 3 : 2 : cancelled || wrongFormat || wrongSource || action==="resume-missing" ? 1 : audio ? 2 : searching ? 0 : 1);
        if (batch) {
          assert.equal(queries[0],queries[1]);
          assert.equal(new Set(queries).size,10);
        }
        assert.equal(hosts,consumed ? 4 : action==="resume-missing" ? 3 :  playAvailable ? (playApproved || mismatch ? 6 : 5) : copies ? partial ? 4 : redirect ? 2 : 3 : batch ? 11 : lookupOnly || cancelled || wrongFormat || wrongSource ? 2 : refusedPlay ? 3 : audio ? steps.length : action === "decline" ? 0 : 1);
        const final = store.run(reg, run.id);
        const message = (final.result as {message:import("../packages/contracts/src/desktop").DesktopMessage}).message;
        // One activity per host call, even when the stream says "finished"
        // after the application reports a failure.
        const events = store.events(reg, session.id).filter(e => e.type === "desktop.activity")
          .map(e => e.data as { id: string; status: string; title: string; detail?: string });
        if (blocked || searching || audio) {
          const search = events.filter(a => a.title === "Pesquisar na biblioteca ou no YouTube");
          assert.deepEqual(search.map(a => a.status), Array.from({length:batch ? 10 : lookupOnly || ranked ? 2 : 1}, () => ["active", blocked ? "failed" : "complete"]).flat());
          assert.equal(search[0]!.id, search[1]!.id);
          assert.ok(!events.some(a => a.title === "Media search" && a.status === "complete"));
          if (blocked) assert.match(search[1]!.detail!, /ERR_CONNECTION_RESET/);
        }
        if (copies) {
          assert.equal(message.outcome,"blocked");
          const delivery = playApproved || onlyCopies
            ? { available: 2, skipped: 1, playbackStarted: playApproved } : undefined;
          assert.deepEqual(message.outputs?.report?.partialBatch, delivery);
          if (delivery) {
            assert.match(message.text, /^2 de 3 itens disponíveis/);
            const file = path.join(directory, "history.json");
            const state = await DesktopStateStore.open(file);
            await state.initializeHome(directory, []);
            await state.appendMessage(state.activeThread().id, message);
            const restored = (await DesktopStateStore.open(file)).activeThread().messages.at(-1);
            assert.equal(restored?.status, "failed");
            assert.deepEqual(restored?.outputs?.report?.partialBatch, delivery);
          }
          if (lib) {
            assert.equal(prompts,1);
            assert.deepEqual(consent.snapshot(),{search:0, audio:videoBatch ? 0 : 2, video:videoBatch ? 2 : 0});
            assert.equal(new Set(acquisitionIds).size,2);
            assert.match(message.text,/Aula yt-0123456789b/);
            const saved = message.text.split("Cópias disponíveis na biblioteca (2)")[1]!;
            if (videoBatch) assert.equal(saved.match(/duração anunciada 0:31/g)?.length,2);
            assert.match(saved,/Aula yt-0123456789a/);
            assert.match(saved,/Aula yt-0123456789c/);
            assert.doesNotMatch(saved,/Aula yt-0123456789[bd]/);
            assert.deepEqual(await readdir(path.join(directory,"staging")),[]);
          } else assert.match(message.text, redirect ? /Operação recusada/ : /Falha de teste/);
          const expected = (partial ? acquisitionIds : ["1".repeat(64)]).map(id => ({operation:"media_acquire",id}));
          if (playApproved) {
            expected.push({operation:"media_player.play",id:acquisitionIds[0]!});
            assert.match(message.text,/Reprodução iniciada/);
          } else assert.doesNotMatch(message.text,/Reprodução iniciada/);
          assert.deepEqual(message.outputs?.report?.references, expected);
          if (mismatch) {
            assert.match(message.text,/não confirmou a fila/);
            assert.equal(observations,1);
            assert.match(message.text,/antes de repetir/);
          }
          if (playAvailable) assert.deepEqual(lib!.queue().ids,playApproved || mismatch ? acquisitionIds : []);
          else assert.equal(calls,onlyCopies ? 3 : 4);
          return;
        }
        if (refusedPlay) {
          assert.equal(message.outcome,"blocked");
          assert.match(message.text,/Operação recusada.*media_player.play/);
          assert.match(message.text,/confirmadas.*media_acquire/);
          assert.doesNotMatch(message.text,/Nenhuma alteração/);
          assert.deepEqual(message.outputs?.report?.references,[{operation:"media_acquire",id:itemId}]);
          return;
        }
        if (action === "resume-missing") {
          assert.equal(hosts,3);
          assert.equal(message.outcome,"blocked");
          assert.deepEqual(message.outputs?.report?.references,[{operation:"media_acquire",id:itemId}]);
          return;
        }
        if (consumed) {
          assert.equal(approvals,2);
          assert.equal(hosts,4);
          assert.equal(steps.length,5);
          assert.ok(calls >= 5);
          assert.deepEqual(message.outputs?.report?.references,[
            {operation:"media_acquire",id:itemId},{operation:"media_player.play",id:itemId}
          ]);
          return;
        }
        if (observed) {
          assert.equal(hosts,steps.length);
          assert.equal(observations,action==="observed-progress"?1:action==="observed-stop" || action==="observed-end" ? 2 : 0);
          assert.equal(approvals,2);
          assert.deepEqual(message.outputs?.report?.references,[
            {operation:"media_acquire",id:itemId},{operation:"media_player.play",id:itemId}
          ]);
          if (action==="observed-stop" || inspect) {
            if (gap || action==="observed-stop") assert.match(message.text,/2 e 3/);
            assert.equal(message.outcome,"blocked");
            assert.match(message.text,/1 de 4/);
            assert.doesNotMatch(message.text,/A sequência segue em reprodução/);
          } else if (action==="observed-end") {
            assert.equal(message.outcome,"blocked");
            assert.match(message.text,/último item/i);
          } else assert.equal(final.state,"completed");
          return;
        }
        if (badPlayback) {
          assert.equal(final.state,"failed");
          assert.equal(message.outcome,"blocked");
          assert.deepEqual(message.outputs?.report?.references,[{operation:"media_acquire",id:itemId}]);
          assert.match(message.text,ambiguous ? /não confirmou a operação/ : /não confirmou a fila/);
          assert.equal(observations,1);
          assert.doesNotMatch(message.text,/Nenhuma operação ficou|diagnostic should not leak|Aula salva e em reprodução/);
          assert.match(message.text,/antes de repetir/);
          if (action==="unacknowledged" || action==="unclassified-error") assert.match(message.text,/registrada está vazia/);
          if (action==="unobserved-change") {
            assert.match(message.text,/ativa.*revisão mudou/i);
            assert.match(message.text,/ordem registrada coincide/i);
          }
          if (action==="unacknowledged" || action==="unclassified-error") assert.match(message.text,/ordem registrada difere/i);
          assert.equal(events.filter(e=>e.id==="audio4").at(-1)?.status,"failed");
          return;
        }
        if (wrongFormat || wrongSource) {
          assert.equal(final.state, "failed");
          assert.equal(message.outcome,"blocked");
          assert.equal(message.outputs?.report?.references,undefined);
          assert.match(message.text,wrongSource ? /não confirmou uma cópia de áudio/ : /não confirmou uma cópia de vídeo/);
          return;
        }
        if (cancelled) {
          assert.equal(final.state, "failed");
          assert.equal(message.outcome, "blocked");
          assert.equal(message.outputs?.report?.references, undefined);
          assert.match(message.text, transferError ? /Conexão interrompida/ : /Download cancelado/);
          assert.match(message.text,/Item selecionado · Aula/);
          const transfer = events.filter(a => a.id === "audio2");
          assert.equal(transfer.at(-1)?.status, "failed");
          assert.ok(!transfer.some(a => a.status === "complete"));
          assert.ok(!events.some(a => a.title === "Media acquire" && a.status === "complete"));
          return;
        }
        if (audio) assert.deepEqual(message.outputs?.report?.references, [
          { operation: "media_acquire", id: itemId }, { operation: "media_player.play", id: itemId }
        ]);
        if (searching || action === "decline") assert.equal(message.outputs?.report?.references, undefined);
        if (action === "decline" || blocked) {
          assert.equal(final.state, "failed");
          assert.equal(message.outcome, "blocked");
          if (blocked) {
            assert.match(message.text, /ERR_CONNECTION_RESET/);
            const metric = store.db.prepare("SELECT value FROM receipts WHERE run=? AND id LIKE ?")
              .get(run.id, "private:" + run.id + ":tool-time:%") as {value:string};
            assert.equal(JSON.parse(metric.value).failed, true);
          }
          return;
        }
        assert.equal(final.state, "completed");
        if (regression) {
          assert.equal(scopes, 2);
          assert.equal(verdicts, 2);
          assert.equal(message.text, initial);
        }
        const profile = JSON.stringify(await api("desktop.home.query", { mode: "overview" }));
        assert.match(profile, /Jazz moderno/);
        assert.doesNotMatch(profile, /Pintura|Só nesta rodada|Preferência temporária/);
        const projectB = { ...reg, workspace: path.join(directory, "second") };
        await service.dispatch(projectB, "desktop.home.bind", { secret }, "second");
        const otherProject = await service.dispatch(
          projectB,
          "desktop.home.query",
          { mode: "overview" },
          "second",
        );
        assert.equal(JSON.stringify(otherProject), profile);
        assert.doesNotMatch(profile, /Aulas|Consulta|fixture/);
      } finally {
        await service.close();
      }
    });

test("authorized audio only accepts known IDs and commits a playable item with a durable receipt", async t => {
  const dir = await fixture(t);
  await mkdir(path.join(dir,"media"));
  let count = 0, allowed = true;
  const opts = {
    allowed: () => allowed,
    search: async () => references([{href:"/watch?v=0123456789a",title:"Entrevista",artist:"Equipe"}]),
    acquire: async (_source: unknown, folder: string) => {
      count++;
      await writeFile(path.join(folder,"audio.mp3"),Buffer.concat([Buffer.from("ID3"),Buffer.alloc(1024)]));
    }
  };
  let lib = new MediaLibrary(dir, opts);
  const input = {sourceId:"yt-0123456789a"};
  const acquire = (id: string) => lib.invoke("media_acquire",input,id);
  try {
    await assert.rejects(acquire("unknown"),/referência/);
    await lib.invoke("media_search",{source:"youtube",query:"Entrevista"},"q");
    await assert.rejects(lib.invoke("media_acquire",{...input,url:"https://example.org"},"url"));
    await assert.rejects(lib.invoke("media_acquire",{sourceId:"--config"},"cli"));
    allowed = false;
    await assert.rejects(acquire("denied"),/permitido/);
    assert.equal(count,0);
    allowed = true;
    await lib.invoke("media_import",{mode:"reference",sourceIds:[input.sourceId]},"bookmark");
    lib.clearSearch();
    const first = acquire("request");
    const replay = acquire("request");
    await assert.rejects(acquire("concurrent"),/andamento/);
    const reply = await first;
    assert.deepEqual(await replay,reply);
    const id = (reply.data as {itemId:string}).itemId;
    assert.match(id,/^[0-9a-f]{64}$/);
    assert.equal((await lib.resolve(id)).mime,"audio/mpeg");
    assert.deepEqual(lib.queue().ids,[]);
    assert.equal(count,1);
    lib.close();
    lib = new MediaLibrary(dir,opts);
    assert.deepEqual(await acquire("request"),reply);
    assert.deepEqual((await acquire("again")).data,{itemId:id,duplicate:true,...input});
    assert.equal(count,1);
    const local = await lib.invoke("media_get",{ids:[id]},"get");
    assert.match(JSON.stringify(local.data),/Entrevista/);
    assert.doesNotMatch(JSON.stringify(local.data),/https|audio\.mp3/);
    await assert.rejects(lib.invoke("media_player",{action:"play",itemIds:[id],expectedRevision:0},"no-player"),/confirmou/);
    assert.equal(lib.queue().playing,false);
    const result = await lib.invoke("media_player",{action:"play",itemIds:[id],expectedRevision:0},"play",false,async q=>q.ids[0]===id);
    assert.ok(result.ok && lib.queue().playing);
  } finally {lib.close();}
});

test("cancelled, refused and malformed acquisitions leave no files, queue or catalog items", async t => {
  const dir = await fixture(t);
  await mkdir(path.join(dir,"media"));
  let stage = 0;
  const lib = new MediaLibrary(dir,{
    allowed:()=>true,
    search: async()=>references([{href:"/watch?v=0123456789a",title:"Test"}]),
    acquire:async (_source, folder, signal) => {
      if (stage===0) throw Error("Sem autorização");
      await writeFile(path.join(folder,"audio.mp3"),Buffer.alloc(920));
      if (stage===1) {
        assert.ok((await lib.invoke("media_player",{action:"state"},"during")).ok);
        lib.cancelAcquisition();
        assert.ok(signal.aborted);
      }
    }
  });
  try {
    await lib.invoke("media_search",{source:"youtube",query:"Test"},"s");
    for (const error of [/autorização/,/cancelado/,/MP3/]) {
      await assert.rejects(lib.invoke("media_acquire",{sourceId:"yt-0123456789a"},"op"+stage),error);
      stage++;
    }
    assert.equal(lib.queue().ids.length,0);
    assert.deepEqual((await lib.invoke("media_search",{source:"library",query:""},"list")).data,{items:[],next:undefined});
    for (const sub of ["staging","media"]) assert.deepEqual(await readdir(path.join(dir,sub)),[]);
  } finally {lib.close();}
});

test("download command is limited to a single anonymous public video", () => {
  const args = downloadArgs("yt--123456789_", "node:/app/bin/node");
  assert.deepEqual(args.slice(-2), ["--", "https://www.youtube.com/watch?v=-123456789_"]);
  for (const flag of ["--no-playlist", "--ignore-config", "--no-plugin-dirs", "--no-remote-components", "--max-filesize"])
    assert.ok(args.includes(flag));
  assert.ok(!args.some(arg => arg.includes("cookies")));
  assert.equal(args[args.indexOf("--break-match-filters")+1], "!is_live & duration <= 3600");
  assert.ok(!args.includes("--match-filters"));
  for (const bad of ["https://example.org", "yt-12345678901&list=9", "yt-12345678901/../../", "--exec"])
    assert.throws(() => sourceURL(bad));
});

test("only a clean, empty filter rejection can release the transfer lane as a known limit", () => {
  const filtered = acquisitionFailure("", 101, 0);
  assert.equal(filtered.code, "limit");
  assert.match(filtered.message, /até uma hora/);
  for (const exit of [0,1,null,undefined]) assert.equal(acquisitionFailure("",exit,0).code,"unknown");
  assert.equal(acquisitionFailure("",101,1).code,"unknown");
  assert.equal(acquisitionFailure("",101).code,"unknown");
  assert.equal(acquisitionFailure("unknown diagnostic",101,0).code,"unknown");
  assert.equal(acquisitionFailure("HTTP Error 403",101,0).code,"restricted");
});

test("interleaved cursors stay bound to each query until cleared", async t => {
  const library = new MediaLibrary(await fixture(t), {
    allowed: () => true,
    search: async query => references(Array.from({length:12},(_,i) => ({
      href:"/watch?v="+String(i).padStart(11,"0"),title:query+i,artist:"Canal",duration:"1:00",
    }))),
  });
  const search = async (query:string,cursor?:string) => (await library.invoke("media_search",
    {source:"youtube",query,cursor},randomUUID())).data as {next:string;items:{title:string}[]};
  try {
    const a = await search("alpha"), b = await search("beta");
    assert.ok(a.next && b.next);
    await assert.rejects(search("beta",a.next),/expirada/);
    assert.equal((await search("alpha",a.next)).items[0]?.title,"alpha10");
    await assert.rejects(search("alpha",a.next),/expirada/);
    library.clearSearch();
    await assert.rejects(search("beta",b.next),/expirada/);
  } finally { library.close(); }
});

test("only typed transient navigation errors are eligible for a fresh read", () => {
  assert.equal(transientNavigationFailure({code:"ERR_CONNECTION_RESET"}), true);
  for (const failure of [new Error("ERR_CONNECTION_RESET"), {code:"ERR_ABORTED"},
    {code:"ERR_BLOCKED_BY_CLIENT"}, {code:"ERR_CERT_INVALID"}, undefined, null]) {
    assert.equal(transientNavigationFailure(failure), false);
  }
});

test("playlist atomically saves confirmed live references in order, including across replay", async t => {
  const dir = await fixture(t);
  const ids = ["yt-0123456789a", "yt-0123456789b"];
  let consent = 0;
  const lib = new MediaLibrary(dir, {
    allowed: () => true,
    search: async () => ids.map(id => ({id:id.slice(3),title:id})),
    confirmReferences: async (title, items) => {
      consent++;
      assert.equal(title,"Seleção");
      assert.deepEqual(items.map(i=>i.id),[ids[1],ids[0]]);
      return true;
    }
  });
  try {
    const input = {action:"create",kind:"playlist",title:"Seleção",members:[ids[1],...ids]};
    await lib.invoke("media_search",{source:"youtube",query:"test"},"query");
    const [created,replay] = await Promise.all(["save","save"].map(id=>lib.invoke("media_collection",input,id)));
    const value = created!.data as {id:string;members:string[];items:{mode:string}[]};
    assert.deepEqual(value.members,[ids[1],ids[0]]);
    assert.deepEqual(value.items.map(i=>i.mode),["reference","reference"]);
    assert.deepEqual(replay!.data,{id:value.id,revision:1,replayed:true});
    assert.equal(consent,1);
    lib.clearSearch();
    const saved = await lib.invoke("media_collection",{action:"get",id:value.id},"check");
    assert.deepEqual(JSON.parse(JSON.stringify(saved.data)),JSON.parse(JSON.stringify(created!.data)));
    await assert.rejects(lib.invoke("media_player",{action:"play",itemIds:ids,expectedRevision:0},"play"),/local item IDs/);
    assert.deepEqual(lib.queue().ids,[]);
  } finally { lib.close(); }
});

test("unknown, declined or revoked playlist references never leave partial results", async t => {
  const dir = await fixture(t);
  let consent = 0;
  const lib = new MediaLibrary(dir,{
    allowed:()=>true, search:async()=>[{id:"0123456789a",title:"Teste"}],
    confirmReferences:async()=>{ if (++consent === 1) return false; lib.clearSearch(); return true; }
  });
  try {
    const input = {action:"create",kind:"playlist",title:"Teste",members:["yt-0123456789a"]};
    await lib.invoke("media_search",{source:"youtube",query:"test"},"q");
    await assert.rejects(lib.invoke("media_collection",{...input,members:[...input.members,"yt-0123456789b"]},"x"),/indisponível/);
    assert.equal(consent,0);
    await assert.rejects(lib.invoke("media_collection",input,"a"),/cancelada/);
    await assert.rejects(lib.invoke("media_collection",input,"b"),/seleção mudou/);
    assert.deepEqual((await lib.invoke("media_collection",{action:"list"},"list")).data,[]);
    assert.deepEqual((await lib.invoke("media_search",{source:"library",query:""},"l")).data,{items:[],next:undefined});
    await assert.rejects(lib.invoke("media_collection",{...input,members:[]},"empty"),/Selecione/);
    assert.ok((await lib.invoke("media_collection",{...input,members:[]},"manual",true)).ok);
  } finally { lib.close(); }
});

test("downloader exposes only closed failure categories, including through library cleanup", async t => {
  const dir = await fixture(t);
  for (const [text,code] of [
    ["HTTP Error 403: Forbidden, timed out","restricted"],["Video unavailable","unavailable"],
    ["requested format is not available","unavailable"],["HTTP Error 503","transport"],
    ["no supported JavaScript runtime","dependency"],["maximum file size","limit"],["unexpected","unknown"]
  ]) {
    const e=acquisitionFailure(text+" https://example.invalid/?token=secret /private/test");
    assert.equal(e.code,code);
    assert.doesNotMatch(e.message,/secret|private|example/);
  }
  const error=acquisitionFailure("HTTP Error 403");
  const library = new MediaLibrary(dir,{allowed:()=>true,search:async()=>[{id:"0123456789a",title:"Demo"}],
    acquire:async()=>{ throw error; }});
  try {
    await library.invoke("media_search",{source:"youtube",query:"Demo"},"q");
    await assert.rejects(library.invoke("media_acquire",{sourceId:"yt-0123456789a"},"x"),e=>e===error);
    assert.deepEqual(await readdir(path.join(dir,"staging")),[]);
  } finally { library.close(); }
});

test("source restrictions retain a safe explanation without retrying or exposing provider data", async () => {
  for (const [diagnostic, expected] of [
    ["HTTP Error 429: Too Many Requests. timed out", "HTTP 429"],
    ["HTTP Error 401: Unauthorized", "HTTP 401"],
    ["HTTP Error 403: Forbidden", "HTTP 403"],
    ["Sign in to confirm", "autenticação"],
    ["Login required", "autenticação"],
    ["Private video. Sign in", "privado"],
    ["Members-only", "membros"],
    ["Video not available in your country", "regional"],
    ["Sign in to confirm. Age-restricted", "idade"],
    ["DRM protected", "DRM"],
  ] as const) {
    const error = acquisitionFailure(diagnostic + " https://example.invalid/?token=secret /private/test");
    assert.equal(error.code, "restricted");
    assert.ok(error.message.includes(expected));
    assert.match(error.message, /Biblioteca → Importar/);
    assert.doesNotMatch(error.message, /example|secret|private|https:/);
    let attempts = 0;
    await assert.rejects(stageTransfer(new AbortController().signal,
      async () => { attempts++; throw error; }, async () => assert.fail("No retry")),
      cause => cause === error);
    assert.equal(attempts, 1);
  }
});

test("staging retries one transient transfer only after discard, never a refusal or abort", async () => {
  for(const code of ["restricted","unknown","unavailable","dependency","conversion","limit","cancelled","transport"] as const) {
    const events:string[]=[];
    await assert.rejects(stageTransfer(new AbortController().signal,async()=>{
      events.push("attempt");throw new AcquisitionError(code);
    },async()=>{events.push("discard");}),AcquisitionError);
    assert.deepEqual(events,code==="transport"?["attempt","discard","attempt"]:["attempt"]);
  }
  const controller=new AbortController();
  let count=0;
  await assert.rejects(stageTransfer(controller.signal,async()=>{
    count++;throw new AcquisitionError("transport");
  },async()=>controller.abort()),{name:"AbortError"});
  assert.equal(count,1);
});

test("failed receipt rolls back both playlist and new references", async t => {
  const dir = await fixture(t);
  const lib = new MediaLibrary(dir, {
    allowed:()=>true, search:async()=>[{id:"0123456789a",title:"Demo"}],confirmReferences:async()=>true,
  });
  const {DatabaseSync}=await import("node:sqlite");
  const db=new DatabaseSync(path.join(dir,"catalog.sqlite"));
  try {
    db.exec("CREATE TRIGGER refuse BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT, 'receipt failure'); END");
    await lib.invoke("media_search",{source:"youtube",query:"Demo"},"query");
    const input={action:"create",kind:"playlist",title:"Teste",members:["yt-0123456789a"]};
    await assert.rejects(lib.invoke("media_collection",input,"save"),/receipt failure/);
    for(const table of ["operations","entries","collections","search_items"])
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM "+table).get()!.n,0);
    db.exec("DROP TRIGGER refuse");
    assert.equal((await lib.invoke("media_collection",input,"save")).ok,true);
  } finally { db.close(); lib.close(); }
});

test("agent batches do not authorize manual actions or count redeliveries and existing copies", async t => {
  const { RunMediaConsent } = await import("../desktop/media-consent");
  const dir = await fixture(t);
  await mkdir(path.join(dir, "media"));
  const run = new RunMediaConsent(() => true, () => {});
  let prompts = 0, manual = 0;
  const ask = async () => { prompts++; return { response:2, checkboxChecked:true }; };
  const lib = new MediaLibrary(dir, {
    allowed: () => true,
    search: async (_, grant) => {
      if (grant) await grant.authorize("search", ask, () => true);
      else manual++;
      return references(["a","b","c"].map(id => ({href:"/watch?v=0123456789"+id,title:"test "+id})));
    },
    acquire: async (source, folder, _signal, grant) => {
      if (grant) await grant.authorize("audio", ask, () => true);
      else manual++;
      await writeFile(path.join(folder,"audio.mp3"), Buffer.concat([Buffer.from("ID3"+source.id),Buffer.alloc(1024)]));
    },
  });
  try {
    for (const id of ["a","b","c"]) {
      const byHand = id === "c";
      await lib.invoke("media_search", {source:"youtube",query:"s"+id}, "s"+id, byHand, undefined, run);
      const copy = (key:string) => lib.invoke("media_acquire", {sourceId:"yt-0123456789"+id}, key, byHand, undefined, run);
      await copy(id);
      await copy(id);
      await copy(id+"-cached");
    }
    assert.equal(prompts, 2);
    assert.equal(manual, 2);
    assert.deepEqual(run.snapshot(), { search:3, audio:3, video:0 });
  } finally { lib.close(); }
});

test("a failed transfer counts once in a five-item grant, preserves other receipts and cannot authorize the sixth", async t => {
  const { RunMediaConsent } = await import("../desktop/media-consent");
  const dir = await fixture(t);
  await mkdir(path.join(dir, "media"));
  const run = new RunMediaConsent(() => true, () => {});
  const refs = references(Array.from("abcdef", id => ({ href: "/watch?v=0123456789" + id, title: "Signal " + id })));
  let searches = 0, reviews = 0;
  const attempts: string[] = [];
  const lib = new MediaLibrary(dir, {
    allowed: () => true,
    search: async (_, grant) => {
      await grant!.authorize("search", async () => {
        searches++;
        return { response: 3, checkboxChecked: false };
      }, () => true);
      return refs;
    },
    acquire: async (source, folder, _signal, grant) => {
      await grant!.authorize("audio", async () => ({
        response: ++reviews === 1 ? 2 : 1, checkboxChecked: true,
      }), () => true);
      attempts.push(source.id);
      await writeFile(path.join(folder, "audio.mp3"), Buffer.concat([Buffer.from("ID3" + source.id), Buffer.alloc(1024)]));
      if (source.id === "yt-0123456789c") throw new AcquisitionError("restricted");
    },
  });
  try {
    const ids: string[] = [];
    for (const suffix of "abcdef") {
      await lib.invoke("media_search", { source: "youtube", query: "Signal " + suffix }, "q-" + suffix, false, undefined, run);
      const copy = () => lib.invoke("media_acquire", { sourceId: "yt-0123456789" + suffix }, "copy-" + suffix, false, undefined, run);
      if (suffix === "c") await assert.rejects(copy(), (e: unknown) => e instanceof AcquisitionError && e.code === "restricted");
      else if (suffix === "f") await assert.rejects(copy(), /cancelado/);
      else {
        const saved = await copy();
        assert.deepEqual(await copy(), saved);
        ids.push((saved.data as {itemId: string}).itemId);
      }
    }
    assert.deepEqual([searches, reviews], [1, 2]);
    assert.deepEqual(attempts, Array.from("abcde", id => "yt-0123456789" + id));
    assert.deepEqual(run.snapshot(), { search: "all", audio: 0, video: 0 });
    assert.deepEqual(await readdir(path.join(dir, "staging")), []);
    assert.equal((await readdir(path.join(dir, "media"))).length, 4);
    const reply = await lib.invoke("media_player", { action: "play", itemIds: ids, expectedRevision: 0 },
      "play", false, async queue => { assert.deepEqual(queue.ids, ids); return true; });
    assert.ok(reply.ok && lib.queue().playing);
    assert.equal(lib.queue().ids.length, 4);
  } finally { run.close(); lib.close(); }
});

test("one reference can have both formats, with independent grants, replays and local reuse after restart",async t=>{
  const dir=await fixture(t);
  await mkdir(path.join(dir,"media"));
  const sourceId="yt-0123456789a";
  const calls:string[]=[];
  let allow=true;
  function create() {
    return new MediaLibrary(dir,{
      allowed:()=>allow,
      search:async()=>references([{href:"/watch?v=0123456789a",title:"Sinal",artist:"Laboratório"}]),
      acquire:async(_,folder,signal,consent,format)=>{
        calls.push(format);
        signal.throwIfAborted();
        const video=format==="video";
        await writeFile(path.join(folder,video?"video.mp4":"audio.mp3"),
          Buffer.concat([Buffer.from(video?"0000ftypisom":"ID3"),Buffer.alloc(1024)]));
      }
    });
  }
  let lib=create();
  const copy=(id:string, format?:string)=>lib.invoke("media_acquire",{sourceId,format},id);
  try {
    await lib.invoke("media_search",{source:"youtube",query:"Sinal"},"search");
    await assert.rejects(copy("bad","movie"));
    const movie=copy("movie","video");
    await assert.rejects(copy("movie","audio"),/andamento/);
    const result=await movie;
    const video=result.data as {itemId:string;format:string};
    assert.equal(video.format,"video");
    assert.equal((await lib.resolve(video.itemId)).mime,"video/mp4");
    await assert.rejects(copy("movie","audio"),/incompatível/);
    const audio=(await copy("sound")).data as {itemId:string};
    assert.notEqual(video.itemId,audio.itemId);
    assert.equal((await lib.resolve(audio.itemId)).mime,"audio/mpeg");
    await assert.rejects(copy("sound","video"),/incompatível/);
    lib.close();lib=create();
    assert.deepEqual(await copy("movie","video"),result);
    assert.deepEqual((await copy("another","video")).data,{...video,duplicate:true});
    assert.deepEqual((await copy("another-sound","audio")).data,{...audio,duplicate:true});
    assert.deepEqual(calls,["video","audio"]);
    allow=false;
    await assert.rejects(copy("denied","video"),/permitido/);
    assert.deepEqual(await readdir(path.join(dir,"staging")),[]);
  } finally {lib.close();}
});

test("video download only selects one directly multiplexed H264/AAC MP4 with the same restrictions",()=>{
  const video=downloadArgs("yt-0123456789a","node:/app/bin/node","video");
  const audio=downloadArgs("yt-0123456789a","node:/app/bin/node");
  const at=video.indexOf("--format")+1;
  assert.equal(video[at],"best[protocol=https][ext=mp4][vcodec^=avc1][acodec^=mp4a][height<=720]");
  assert.deepEqual(video.map((v,i)=>i===at ? audio[i] : v),audio);
});

test("planner and executor see the same effects for every state-changing player action", () => {
  const actions = mediaTools.media_player.shape.action;
  const changes = actions.options.filter(action => !mediaRead("media_player", {action}));
  const effects = operationDescriptions.media_player!;
  assert.deepEqual(Object.keys(effects).sort(), changes.sort());
  assert.deepEqual(JSON.parse(actions.description!),effects);
  assert.equal(new Set(Object.values(effects)).size, changes.length);
  assert.match(effects.next!,/one position/);
  assert.match(effects.play!,/CURRENT position/);
});

test("lost replies reconcile only the original committed control, including detached playback", async t => {
  const dir = await fixture(t);
  const root = path.join(dir, "catalog");
  await mkdir(root);
  const lib = new MediaLibrary(root, { allowed: () => false, search: async () => assert.fail("unexpected browser") });
  t.after(() => lib.close());
  const file = path.join(dir, "test.mp4");
  await writeFile(file, "0000ftyp synthetic storage test");
  const { item } = await lib.importLocal(file, "link");
  const input = { action: "play", expectedRevision: 0, itemIds: [item.id] };
  const control = (id: string, ok = true) => async (q: import("../desktop/media-library").Queue) => {
    lib.identifyControl(q, id);
    return ok;
  };
  await assert.rejects(lib.invoke("media_player", input, "rejected", false, control("first", false)));
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(path.join(root, "catalog.sqlite"));
  try {
    db.exec("CREATE TRIGGER refuse BEFORE INSERT ON operations BEGIN SELECT RAISE(ABORT, 'receipt failure'); END");
    await assert.rejects(lib.invoke("media_player", input, "rollback", false, control("rolled-back")), /receipt failure/);
    assert.equal(lib.queue().revision, 0);
    assert.equal(await lib.confirmsControl("rolled-back"), false);
    db.exec("DROP TRIGGER refuse");
  } finally {
    db.close();
  }
  await lib.invoke("media_player", input, "accepted", false, control("second"));
  assert.equal(await lib.confirmsControl("rolled-back"), false);
  assert.equal(await lib.confirmsControl("first"), false);
  assert.equal(await lib.confirmsControl("second"), true);
  await lib.invoke("media_player", input, "accepted", false, control("replay"));
  assert.equal(await lib.confirmsControl("replay"), false);
  await lib.transport("select", 1, 0, control("third"));
  assert.equal(await lib.confirmsControl("second"), false);
  assert.equal(await lib.confirmsControl("third"), true);
  await lib.transport("pause", 2, undefined, control("pause"));
  assert.equal(await lib.confirmsControl("third"), false);
  assert.equal(await lib.confirmsControl("pause"), true);
  lib.persist({ ...lib.queue(), playing: true, revision: 4 });
  assert.equal(await lib.confirmsControl("pause"), false);
});
