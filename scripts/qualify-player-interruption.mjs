// Offline queue recovery. Run after compile:tests with an isolated developer
// bundle, an empty profile and a new output path. No provider or network.
// node scripts/qualify-player-interruption.mjs PATH_TO_APP REPORT.json
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, rm, realpath, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";

// The test opens a separate, uncredentialed desktop profile.
delete process.env.OPENAI_API_KEY;

const require = createRequire(import.meta.url);
const { MediaLibrary } = require("../dist-tests/desktop/media-library.js");
const { audioPrograms } = require("../dist-tests/desktop/media-diagnostics.js");
const { ffmpeg, ffprobe } = audioPrograms();
const bundle = path.resolve(process.argv[2] ?? "desktop-dist");
const root = await realpath(await mkdtemp(path.join(tmpdir(),"companion-media-test-")));

const profile = path.join(root, "profile"), home = path.join(profile, "personal");
await mkdir(path.join(home,"media"),{recursive:true,mode:0o700});
const run = (bin,args) => execFileSync(bin,args,{timeout:60000,maxBuffer:1024*1024,encoding:"utf8"});
const input = i => path.join(root,"pattern-"+i+".mp4");
for(const i of [0,2])run(ffmpeg,["-v","error","-nostdin","-f","lavfi","-i","testsrc2=size="+(i?"192x96":"160x90")+":rate=12:d=2","-c:v","libx264","-pix_fmt","yuv420p","-an",input(i)])
const lib=new MediaLibrary(home,{allowed:()=>false,search:async()=>{throw Error("offline")}})
const first=(await lib.importLocal(input(0),"copy")).item
const second=(await lib.importLocal(input(2),"copy")).item
lib.close()
const middle=path.join(home,'media',(await import("node:crypto")).createHash('sha256').update(await readFile(input(2))).digest('hex'))
const missing=path.join(root,"offline.mp4")
const items=[first.id,second.id,second.id,first.id]
const tool=(tool,input)=>page.evaluate(async ({tool,input})=>{const r=await window.companion.home("tool",{tool,input});if(!r.ok)throw Error(r.error||r.detail);return r.data},{tool,input})
const state=()=>tool("media_player",{action:"state"})
const play=ids=>state().then(q=>tool("media_player",{action:"play",expectedRevision:q.revision,itemIds:ids}))
assert.ok(process.argv[3], "Pass a fresh report path")
let app,page
try {
 console.log('OPEN')
 app=await _electron.launch({executablePath:electron,args:[bundle,"--mute-audio","--user-data-dir="+profile],timeout:50000,env:{...process.env,COMPANION_DEV_ENGINE_STATE_DIRECTORY:path.join(root,"service")}})
 console.log('LAUNCH')
 await app.evaluate(({session})=>session.defaultSession.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*"]},(_,done)=>done({cancel:true})))
 page=await app.firstWindow({timeout:15000})
 page.setDefaultTimeout(15000)
 await page.locator("#workspace-label").filter({hasText:"Home"}).waitFor()
 if(!await page.isVisible("#home-library"))await page.click("#environment-media")
 await page.waitForSelector("#home-library")
 await page.evaluate(()=>{
    const v=document.querySelector("#home-video")
    v.muted=true
    window.events=[]
    for(const type of ["playing","ended","error"]) v.addEventListener(type,()=>events.push({
      type,id:v.currentSrc.split("/").at(-1),frames:v.getVideoPlaybackQuality().totalVideoFrames}))
 })
 console.log("WINDOW"); await play(items)
    await page.waitForFunction(()=>events.some(e=>e.type==="playing"))
    await rename(middle,missing)
    await page.waitForFunction(()=>events.some(e=>e.type==="ended"))
    await page.waitForFunction(async()=>!(await window.companion.home("tool",{tool:"media_player",input:{action:"state"}})).data.playing)
    await page.waitForTimeout(550)
    const gapState=await state()

assert.deepEqual(gapState.ids,items)
const check=async()=>{
  const rows=await tool("media_get",{ids:[...new Set(items)]})
  return items.map(id=>rows.find(row=>row.id===id)?.available)
}
assert.deepEqual(await check(),[true,false,false,true])
assert.ok(!gapState.playing && gapState.index===0)
const note=page.locator('#home-interruption')
await note.waitFor({state:'visible',timeout:4000})
const problem=await note.innerText()
assert.match(problem,/2 de 4/)
assert.match(problem,/Avançar/)
assert.doesNotMatch(problem,/ENOENT|Users\/|private\/|[a-f0-9]{64}/)
assert.ok(await note.isVisible())
try {
  await page.click('#home-next')
  await page.waitForFunction(()=>document.querySelector("#home-status").textContent.includes("Arquivo indisponível"))
  const feedback=await page.locator('#home-status').textContent()
  assert.ok(feedback.includes('Arquivo indisponível'))
  assert.doesNotMatch(feedback,/ENOENT|Users\/|private\/|[a-f0-9]{64}/)
  assert.deepEqual(await state(),gapState)
  assert.equal(await note.innerText(),problem)
}finally{await rename(missing,middle)}
assert.deepEqual(await check(),[true,true,true,true])
await page.evaluate(()=>{window.events=[]})
await page.click('#home-next')
await page.waitForFunction(()=>events.some(e=>e.type==="playing"))
await page.waitForSelector("#home-interruption",{state:"hidden"})
await page.waitForFunction(()=>events.filter(e=>e.type==="ended").length>=3)
await page.waitForTimeout(450)
const final=await state()
assert.equal(final.playing,false)
assert.equal(final.index,3)
assert.deepEqual(final.ids,items)
const frames=await page.evaluate(()=>events.filter(e=>e.type==="ended"))
assert.deepEqual(frames.map(e=>items.indexOf(e.id)),[1,1,0])
const report={message:problem,stoppedAt:gapState.index+1,unchangedAfterRetry:true,resumed:frames.map(e=>({item:items.indexOf(e.id),frames:e.frames})),last:final.index+1,cleared:!(await note.isVisible()),offline:true}
assert.ok(report.cleared)
assert.ok(frames.every(e=>e.frames > 0))
await writeFile(process.argv[3],JSON.stringify(report,null,2),{flag:'wx'})
console.log(report)
} finally {
 if(app) await app.close()
 await rm(root,{recursive:true,force:true})
}
