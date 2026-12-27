// Offline verification of the disposable B28 880 Hz test pattern only.
// Usage: node scripts/qualify-media-video.mjs <isolated run with report.json and offline.json>
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, readdir, lstat } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

delete process.env.OPENAI_API_KEY;
const root = path.resolve(process.argv[2]);
const read = async name => JSON.parse(await readFile(path.join(root,name),"utf8"));
const report = await read("report.json"), offline = await read("offline.json");
const home = path.join(root,"profile","personal");
const hash = data => createHash("sha256").update(data).digest("hex");
const id = "bjUHXm9TVqA";
const { audit, before, after, final, samples, reviews } = report;
assert.deepEqual(audit.transfers,[id]);
assert.equal(audit.exits.length,1);
assert.equal(audit.exits[0][0],id);
assert.equal(audit.exits[0][1],0);
assert.ok(audit.exits[0][2]>0);
assert.deepEqual(audit.dialogs,[{name:"Pesquisar uma vez",valid:true},{name:"Baixar vídeo",valid:true}]);
assert.deepEqual(reviews.map(r=>r.ok),[true,true]);
assert.equal(final.outcome,"verified");
assert.equal(before.items.length,1);
const [item] = before.items;
assert.equal(item.mode,"copy");
assert.equal(item.type,"video");
assert.equal(item.sourceId,"yt-"+id);
assert.deepEqual(final.refs,["media_acquire","media_player.play"].map(operation=>({operation,id:item.id})));
assert.deepEqual(after.items,before.items);
for (const queue of [after.queue,offline.queue]) {
  assert.deepEqual(queue.ids,[item.id]);
  assert.equal(queue.playing,false);
}
assert.deepEqual(offline.counters,{transfer:0,request:0});
assert.deepEqual(offline.duplicate,{itemId:item.id,format:"video",sourceId:item.sourceId,duplicate:true});
assert.deepEqual(await readdir(path.join(home,"staging")),[]);
const files = await readdir(path.join(home,"media"));
assert.equal(files.length,1);
assert.match(files[0],/^[0-9a-f]{64}$/);
const file = path.join(home,"media",files[0]), stat = await lstat(file);
assert.ok(stat.isFile() && stat.size<2e6);
const bytes=await readFile(file);
assert.equal(hash(bytes),files[0]);
assert.equal(hash("copy"+file),item.id);
const flags=["-v","error","-protocol_whitelist","file","-format_whitelist","mov,mp4,m4a,3gp,3g2,mj2"];
const {streams}=JSON.parse(execFileSync("ffprobe",[...flags,"-count_frames","-show_entries",
  "stream=codec_type,codec_name,width,height,nb_read_frames,duration","-of","json",file],{timeout:10000}));
assert.equal(streams.length,2);
const [video,audio]=streams;
assert.equal(video.codec_name,"h264");
assert.equal(audio.codec_name,"aac");
assert.ok(Math.abs(Number(video.duration)-Number(audio.duration))<0.15);
const pcm=execFileSync("ffmpeg",[...flags,"-nostdin","-i",file,"-ss","2","-t","2","-ac","1","-ar","48000","-f","s16le","pipe:1"],{timeout:10000});
assert.equal(pcm.length,192000);
let cycles=0, low=false;
for(let i=0;i<pcm.length;i+=2) {
  const sample=pcm.readInt16LE(i);
  if(sample < -100) low=true;
  if(low && sample>100) {cycles++;low=false;}
}
const measuredHz=cycles/2;
assert.ok(measuredHz>0);
const first=samples.filter(e=>e[0]!=="timeupdate").map(e=>[e[0],e[5],e[6],e[1],e[7]]);
const browser=await chromium.launch({channel:"chrome",chromiumSandbox:true,args:["--mute-audio"]});
let independent;
try {
  const page=await browser.newPage({offline:true});
  independent=await page.evaluate(async data=>{
    const v=document.createElement("video");
    document.body.append(v);
    v.muted=true;
    const ended=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("playback timeout")),20000);
      v.onerror=()=>reject(Error("decode error"));
      v.onended=()=>{
        clearTimeout(timer);
        resolve([v.videoWidth,v.videoHeight,v.currentTime,v.getVideoPlaybackQuality().totalVideoFrames]);
      };
    });
    v.src="data:video/mp4;base64,"+data;
    await v.play();
    return ended;
  },bytes.toString("base64"));
} finally {await browser.close();}
for(const run of [first,offline.proof]) {
  assert.deepEqual(run.map(e=>e[0]),["playing","ended"]);
  assert.deepEqual(run[1].slice(1,3),[video.width,video.height]);
  assert.equal(run[1][4],Number(video.nb_read_frames));
  assert.deepEqual(independent.slice(0,2),run[1].slice(1,3));
  assert.ok(Math.abs(independent[2]-run[1][3])<.1);
  assert.equal(independent[3],run[1][4]);
}
console.log(JSON.stringify({case:"B28",config:report.config,prompt:report.prompt,answerMs:report.elapsed,
  final,audit,bytes:bytes.length,sha256:files[0],streams,measuredHz,accuracyPassed:Math.abs(measuredHz-880)<=1,
  first,firstReopenError:report.error,offline,independent},null,2));
