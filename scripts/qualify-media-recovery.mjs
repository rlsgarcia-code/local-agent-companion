// Disposable desktop only. No provider, remote search, downloads or user catalog.
// Build the desktop and compile tests first. Uses local synthetic MP4 fixtures.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";

delete process.env.OPENAI_API_KEY;
const require = createRequire(import.meta.url);
const { MediaLibrary } = require("../dist-tests/desktop/media-library.js");
const { audioPrograms } = require("../dist-tests/desktop/media-diagnostics.js");
const { ffmpeg, ffprobe } = audioPrograms();
const bundle = path.resolve(process.argv[2] ?? "desktop-dist");
const root = await realpath(await mkdtemp(path.join(tmpdir(),"companion-media-test-")));
console.log("QUALIFICATION_ROOT", root);
const profile = path.join(root, "profile"), home = path.join(profile, "personal");
await mkdir(path.join(home,"media"),{recursive:true,mode:0o700});
const cases = ["first","wrongCodec","interrupted","cancel","long","oversize","wrongAudio","silent","partial","overHour"];
const ids = cases.map((_,i) => "fixture003"+i);
const source = i => "yt-"+ids[i];
const run = (bin,args) => execFileSync(bin,args,{timeout:60000,maxBuffer:1024*1024,encoding:"utf8"});
const input = i => path.join(root,cases[i]+".mp4");
for(const [i,name] of cases.entries()) {
  const duration = name==="overHour" ? 3601 : name==="long" ? 600 : 2;
  const speed = duration>2 ? 1 : 12;
  const size = duration>2 ? "16x16" : name==="oversize" ? "160x722" : "160x90";
  run(ffmpeg,["-v","error","-nostdin","-f","lavfi","-i","testsrc2=size="+size+":rate="+speed+":d="+duration,
    ...(name==="silent"?[]:["-f","lavfi","-i", duration>2 ? "anullsrc=r=16000:cl=mono:d="+duration :
      "sine=f="+(300+i*25)+":r=16000:d="+duration,"-c:a",name==="wrongAudio"?"libmp3lame":"aac"]),
    "-c:v",name==="wrongCodec"?"mpeg4":"libx264","-pix_fmt","yuv420p","-movflags","+faststart",input(i)]);
  if(name==="partial"){
    const bytes=await readFile(input(i));
    await writeFile(input(i),bytes.subarray(0,Math.floor(bytes.length*.7)));
  }
}
// Independent reference: decode the source and recovered copies, compare all
// decoded video frames and encoded audio data, excluding packaging/timestamps.
function fingerprint(file) {
  const flags=["-v","error","-protocol_whitelist","file","-format_whitelist","mov,mp4,m4a,3gp,3g2,mj2"];
  const {streams,format}=JSON.parse(run(ffprobe,[...flags,"-count_frames","-show_entries",
    "stream=codec_name,width,height,nb_read_frames,start_time:format=duration","-of","json",file]));
  assert.equal(streams.length,2);
  assert.equal(streams[0].codec_name,"h264");
  assert.equal(streams[1].codec_name,"aac");
  assert.ok(streams[0].height<=720);
  const digest = run(ffmpeg,[...flags,"-nostdin","-xerror","-i",file,"-map","0:v:0","-map","0:a:0",
    "-fps_mode","passthrough","-c:a","copy","-f","streamhash","-hash","sha256","pipe:1"]).trim();
  assert.match(digest,/0,v,SHA256=[a-f0-9]{64}\n1,a,SHA256=[a-f0-9]{64}/);
  return {frames:Number(streams[0].nb_read_frames),digest,
    start:Number(streams[0].start_time),duration:Number(format.duration)};
}
const lib=new MediaLibrary(home,{allowed:()=>true,search:async()=>ids.map((id,i)=>({id,title:cases[i]}))});
try {
  await lib.invoke("media_search",{source:"youtube",query:"offline"},"seed");
  const saved=await lib.invoke("media_import",{mode:"reference",sourceIds:ids.map((_,i)=>source(i))},"save");
  assert.equal(saved.data.added.length,ids.length);
} finally {lib.close();}
const observation={cases,failures:[],complete:false};
let app,page;
const tool=(tool,input)=>page.evaluate(async ({tool,input})=>(await window.companion.home("tool",{tool,input})).data,{tool,input});
const copy=i=>tool("media_acquire",{sourceId:source(i),format:"video"});
const state=()=>tool("media_player",{action:"state"});
const inventory=async()=> (await tool("media_search",{source:"library",query:""})).items.filter(i=>i.mode==="copy");
const audit=()=>app.evaluate(()=>globalThis.audit);
async function open(reopen=false) {
  app=await _electron.launch({executablePath:electron,args:[bundle,"--mute-audio","--user-data-dir="+profile],
    env:{...process.env,COMPANION_DEV_ENGINE_STATE_DIRECTORY:path.join(root,"service")}});
  await app.evaluate(({session,dialog},data)=>{
    globalThis.audit={requests:[],transfers:[],cancelReady:false};
    session.defaultSession.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*"]},(_,done)=>done({cancel:true}));
    dialog.showMessageBox=async(_,o)=>{
      const index=data.ids.findIndex(id=>o.detail?.includes("youtube.com/watch?v="+id));
      const valid=!data.reopen&&index>=0&&o.buttons[0]==="Baixar vídeo"&&o.checkboxChecked===false;
      audit.requests.push([index,valid]);
      return {response:valid?0:1,checkboxChecked:valid};
    };
    const cp=process.getBuiltinModule("node:child_process"),spawn=cp.spawn;
    cp.spawn=function(bin,args,opts) {
      if(!bin.endsWith("/yt-dlp"))return spawn(bin,args,opts);
      const index=data.ids.findIndex(id=>args.at(-1)==="https://www.youtube.com/watch?v="+id);
      if(data.reopen||index<0||!args.includes("--output")||!args.includes("--no-playlist")||
        !args[args.indexOf("--format")+1].startsWith("best[protocol=https][ext=mp4]"))throw Error("Outside fixture");
      audit.transfers.push(index);
      if(index===3){
        audit.cancelReady=true;
        return spawn("/bin/sleep",["15"],opts);
      }
      if(index===2 && audit.transfers.filter(i=>i===2).length===1){
        return spawn(data.node,["-e","process.stdout.write(Buffer.alloc(2048));process.stderr.write('Connection reset');process.exitCode=1"],opts);
      }
      return spawn("/bin/cat",[data.inputs[index]],opts);
    };
  },{ids,inputs:ids.map((_,i)=>input(i)),node:process.execPath,reopen});
  page=await app.firstWindow();
  page.setDefaultTimeout(18000);
  await page.locator("#workspace-label").filter({hasText:"Home"}).waitFor();
  if(!await page.isVisible("#home-library"))await page.click("#environment-media");
  await page.waitForSelector("#home-library");
  await page.evaluate(()=>{
    const v=document.querySelector("#home-video");
    v.muted=true;
    window.events=[];
    for(const type of ["playing","ended","error"]) v.addEventListener(type,()=>events.push({
      type,id:v.currentSrc.split("/").at(-1),frames:v.getVideoPlaybackQuality().totalVideoFrames}));
  });
}
try {
  await open();
  const check=await page.evaluate(()=>window.companion.home("audio-check"));
  assert.equal(check.videoBlocked,false);
  assert.equal(check.hasProbe,true);
  observation.versions={ffmpeg:check.ffmpeg,downloader:check.version};
  assert.equal((await inventory()).length,0);
  const first=await copy(0);
  for(const i of [1,5,6,7,8,9]){
    await assert.rejects(copy(i),error=>{
      const message=error.message.split("Error: ").at(-1);
      assert.match(message,i===9?/limites/:i===7||i===8?/trilhas|preparar/:/H.264/);
      observation.failures.push({name:cases[i],message});
      return true;
    });
    assert.deepEqual((await inventory()).map(x=>x.id),[first.itemId]);
    assert.deepEqual(await readdir(path.join(home,"staging")),[]);
  }
  const second=await copy(2);
  const pending=assert.rejects(copy(3),/cancelado/);
  for(let n=0;n<150&&!(await audit()).cancelReady;n++)await page.waitForTimeout(50);
  assert.ok((await audit()).cancelReady);
  await page.evaluate(()=>window.companion.home("cancel-import"));
  await pending;
  assert.equal((await inventory()).length,2);
  assert.deepEqual(await readdir(path.join(home,"staging")),[]);
  const long=await copy(4);
  assert.deepEqual((await state()).ids,[]);
  observation.audit=await audit();
  assert.deepEqual(observation.audit.transfers,[0,1,5,6,7,8,9,2,2,3,4]);
  assert.deepEqual(observation.audit.requests,[0,1,5,6,7,8,9,2,3,4].map(i=>[i,true]));
  const catalog=await inventory();
  assert.equal(catalog.length,3);
  assert.deepEqual(await readdir(path.join(home,"staging")),[]);
  const files=await readdir(path.join(home,"media"));
  const localCopies = new Map();
  assert.equal(files.length,3);
  const {createHash}=await import("node:crypto");
  observation.copies=[];
  for(const [i,result] of [[0,first],[2,second],[4,long]]) {
    const file=files.map(f=>path.join(home,"media",f)).find(f=>createHash("sha256").update("copy"+f).digest("hex")===result.itemId);
    assert.ok(file);
    localCopies.set(result.itemId,file);
    const original=fingerprint(input(i)),copy=fingerprint(file);
    const reference=path.join(root,cases[i]+"-reference.mp4");
    run(ffmpeg,["-v","error","-nostdin","-xerror","-protocol_whitelist","file",
      "-format_whitelist","mov,mp4,m4a,3gp,3g2,mj2","-i",input(i),"-map","0:v:0","-map","0:a:0",
      "-c","copy","-map_metadata","-1","-movflags","+faststart",reference]);
    const control=fingerprint(reference);
    assert.deepEqual(control,original);
    assert.equal(copy.frames,original.frames);
    assert.equal(copy.digest,original.digest);
    assert.ok(Math.abs(copy.start-original.start)<.01);
    // The AAC encoder has one 1024-sample priming frame at 16 kHz.
    assert.ok(Math.abs(copy.duration-original.duration)<.065);
    observation.copies.push({name:cases[i],original,copy,control});
  }
  const itemIds=[first.itemId,second.itemId];
  await tool("media_player",{action:"play",expectedRevision:(await state()).revision,itemIds});
  await page.waitForFunction(()=>events.filter(e=>e.type==="ended").length===2);
  observation.events=await page.evaluate(()=>events);
  assert.deepEqual(observation.events.map(e=>[e.type,e.id]),itemIds.flatMap(id=>[["playing",id],["ended",id]]));
  assert.deepEqual(observation.events.filter(e=>e.type==="ended").map(e=>e.frames),[24,24]);
  await page.waitForFunction(async()=>!(await window.companion.home("tool",{tool:"media_player",input:{action:"state"}})).data.playing);
  await app.close();app=undefined;
  await open(true);
  const q=await state();
  assert.deepEqual(q.ids,itemIds);
  assert.equal(q.index,1);
  assert.equal(q.playing,false);
  for(const [i,result] of [[0,first],[2,second],[4,long]])assert.deepEqual(await copy(i),{...result,duplicate:true});
  observation.reopened={queue:q,audit:await audit()};
  assert.deepEqual(observation.reopened.audit,{requests:[],transfers:[],cancelReady:false});
  // Seek well beyond the old corruption point using the actual player control.
  await tool("media_player",{action:"play",expectedRevision:q.revision,itemIds:[long.itemId]});
  await page.waitForFunction(()=>document.querySelector("#home-video").currentTime>.1 &&
    Number(document.querySelector("#home-position").max)>=600);
  observation.seek=await page.evaluate(async()=>{
    const video=document.querySelector("#home-video"), slider=document.querySelector("#home-position");
    const duration=video.duration;
    const ended=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("Video did not end after seeking")),12000);
      video.addEventListener("error",()=>reject(Error("Decoder error")),{once:true});
      video.addEventListener("ended",()=>{
        clearTimeout(timer);
        resolve({duration,at:video.currentTime,frames:video.getVideoPlaybackQuality().totalVideoFrames});
      },{once:true});
    });
    slider.value="597";
    slider.dispatchEvent(new Event("input",{bubbles:true}));
    return ended;
  });
  assert.ok(Math.abs(observation.seek.at-600)<.2 && observation.seek.frames>1);
  assert.deepEqual(await readdir(path.join(home,"staging")),[]);
  assert.deepEqual(await audit(),observation.reopened.audit);
  if (process.argv[3]==="--queue-probe") {
    // Move one fixture after the first track starts. The control uses the same
    // copies and checks availability in the saved order, including duplicate IDs.
    const middle=localCopies.get(second.itemId);
    assert.ok(middle);
    const missing=path.join(root,"temporarily-unavailable.mp4");
    const items=[first.itemId,second.itemId,first.itemId];
    await page.evaluate(()=>{ window.events=[]; });
    const play=ids=>state().then(q=>tool("media_player",{action:"play",expectedRevision:q.revision,itemIds:ids}));
    await play(items);
    await page.waitForFunction(()=>events.some(e=>e.type==="playing"));
    try {
      await rename(middle,missing);
      const available=await tool("media_search",{source:"library",query:""});
      const ids=new Set(available.items.filter(x=>x.available&&x.mode==="copy").map(x=>x.id));
      const reference=items.map((id,i)=>({index:i,available:ids.has(id)}));
      assert.deepEqual(reference.map(x=>x.available),[true,false,true]);
      await page.waitForFunction(()=>events.some(e=>e.type==="ended"));
      await page.waitForFunction(async()=>!(await window.companion.home("tool",{tool:"media_player",input:{action:"state"}})).data.playing);
      await page.waitForTimeout(500);
      const q=await state();
      const shown=await page.evaluate(()=>({
        events,now:document.querySelector("#home-now").textContent,
        status:document.querySelector("#home-status").textContent,
        forward:!document.querySelector("#home-next").disabled
      }));
      // Independent control. The test explicitly permits continuing in order
      // past an unavailable item. Decode only the already authorized local copies.
      const control=[];
      for (const [index,id] of items.entries()) {
        const file=localCopies.get(id);
        assert.ok(file);
        try {
          await readFile(file);
          control.push({index,id,frames:fingerprint(file).frames});
        } catch(error) {
          if(error.code!=="ENOENT")throw error;
          control.push({index,id,unavailable:true});
        }
      }
      assert.deepEqual(control.map(entry=>entry.frames),[24,undefined,24]);
      observation.gap={library:reference,shown,queue:q,control};
      console.log("QUEUE_PROBE",q.index,q.playing,shown.events.map(e=>e.type),shown.status.slice(0,140));
      assert.deepEqual(q.ids,items);
      assert.equal(q.playing,false);
      assert.deepEqual(await audit(),observation.reopened.audit);

      // Probe a real click and a fresh UI read. Keep normal player errors intact.
      const clickNext=async()=>{
        const marker=await page.evaluate(()=>{
          const notices=[];
          const el=document.querySelector("#home-status");
          const m=new MutationObserver(()=>notices.push(el.innerText));
          m.observe(el,{childList:true,subtree:true,characterData:true});
          const handle=window.probeHandle={m,notices,index:events.length};
          return handle.index;
        });
        const button=page.locator("#home-next");
        assert.ok(await button.isEnabled());
        await button.click({timeout:4000});
        await page.waitForFunction(start=>events.length>start || probeHandle.notices.some(x=>x.trim()),marker,{timeout:5000});
        await page.waitForTimeout(150);
        const view=await page.evaluate(()=>{
          const {m,notices,index}=probeHandle;
          m.disconnect();
          return {now:document.querySelector("#home-now").innerText,notice:document.querySelector("#home-status").innerText,
            events:events.slice(index),notices};
        });
        return {name:"next",view,queue:await state()};
      };
      const next=await clickNext();
      observation.gap.manual=next;
      // Keep local paths out of shared test reports and console logs.
      const summary=text=>text.split(root).join("[temporary profile]");
      next.view.notice=summary(next.view.notice);
      next.view.notices=next.view.notices.map(summary);
      console.log("MANUAL",next.queue.index,next.queue.playing,Boolean(next.view.notice));
      assert.deepEqual(next.queue,q);
      assert.deepEqual(next.view.events,[]);

      assert.deepEqual(await audit(),observation.reopened.audit);
    }finally{
      if((await readdir(root)).includes(path.basename(missing)))await rename(missing,middle);
    }
    // After the copy returns use the same Next control, keeping the original queue.
    assert.deepEqual((await state()).ids,items);
    await page.evaluate(()=>{window.events=[]});
    await page.locator("#home-next").click({timeout:4000});
    await page.waitForFunction(()=>events.some(e=>e.type==="playing"));
    await page.waitForFunction(()=>events.filter(e=>e.type==="ended").length>=2);
    await page.waitForFunction(async()=>!(await window.companion.home("tool",{tool:"media_player",input:{action:"state"}})).data.playing);
    observation.resumed={events:await page.evaluate(()=>events),queue:await state(),
      notice:await page.locator("#home-status").innerText(),now:await page.locator("#home-now").innerText()};
    console.log("RESUMED",observation.resumed.queue.index,observation.resumed.events.map(e=>e.type),observation.resumed.notice.slice(0,90));
    assert.deepEqual(observation.resumed.events.map(e=>e.type),["playing","ended","playing","ended"]);
    assert.deepEqual(observation.resumed.events.filter(e=>e.type==="ended").map(e=>e.id),items.slice(1));
    assert.deepEqual(observation.resumed.events.filter(e=>e.type==="ended").map(e=>e.frames),[24,24]);
    assert.deepEqual(observation.resumed.queue.ids,items);
    assert.equal(observation.resumed.queue.index,2);
    assert.equal(observation.resumed.queue.playing,false);
    assert.deepEqual(await audit(),observation.reopened.audit);
    await page.evaluate(()=>{window.events=[]});
    await play(items);
    await page.waitForFunction(()=>events.filter(e=>e.type==="ended").length===3);
    observation.restored=await page.evaluate(()=>events);
    assert.deepEqual(observation.restored.filter(e=>e.type==="ended").map(e=>e.id),items);
    assert.deepEqual(await audit(),observation.reopened.audit);
    console.log("RESTORED",observation.restored.map(e=>e.type));
  }
  observation.complete=true;
  console.log("MP4_RECOVERY_OK", observation.copies.map(c=>c.copy.frames));
} finally {
  if(app)await app.close();
  await writeFile(path.join(root,"report.json"),JSON.stringify(observation,null,2));
}
