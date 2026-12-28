// Independent offline control over two synthetic local videos. No network, account,
// engine, catalog writes, extra approvals or source beyond the two supplied copies.
import { chromium } from "playwright-core";
import { readFile, writeFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

delete process.env.OPENAI_API_KEY;
const [a,b,output]=process.argv.slice(2);
if(process.argv.length!==5) throw Error("Usage: node scripts/qualify-media-gap-control.mjs A.mp4 B.mp4 REPORT.json");
const files=[a,b];
for(const file of files) assert.ok((await stat(file)).size<1024*1024);
const report={cases:[]};
const chrome=await chromium.launch({channel:"chrome",chromiumSandbox:true,args:["--mute-audio"]});
try{
  const videos=await Promise.all(files.map(f=>readFile(f)));
  report.sha256=videos.map(bytes=>createHash("sha256").update(bytes).digest("hex"));
  assert.notEqual(report.sha256[0],report.sha256[1]);
  report.browser=chrome.version();
  for(const policy of ["stop","continue","available"]){
    const c=await chrome.newContext({offline:true});
    try{
      const p=await c.newPage();
      const data=await p.evaluate(async ({policy,blobs})=>{
        const ids=[0,1,0],active=document.body.appendChild(document.createElement("video"));
        active.muted=true;
        const out=document.body.appendChild(document.createElement("p"));
        out.setAttribute("role","status");
        const steps=[];
        for (const [index,id] of ids.entries()){
          if(policy!=="available" && id===1){
            out.textContent="2/3 · Arquivo ausente. Restaure a cópia e tente de novo.";
            steps.push({id,index,status:"missing",notice:out.textContent});
            if(policy==="stop") break;
            continue;
          }
          const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(blobs[id]),ch=>ch.charCodeAt(0))],{type:"video/mp4"}));
          try{
            active.src=url;
            const ended=new Promise((resolve,reject)=>{
              active.onended=()=>resolve(active.getVideoPlaybackQuality().totalVideoFrames);
              active.onerror=()=>reject(Error("Unable to decode fixture"));
            });
            await active.play();
            const frames=await ended;
            steps.push({id,index,status:"ended",frames});
          }finally{URL.revokeObjectURL(url);}
        }
        return {policy,steps,notice:out.innerText};
      },{policy,blobs:videos.map(bytes=>bytes.toString("base64"))});
      const available=policy==="available";
      assert.equal(Boolean(data.notice),!available);
      assert.deepEqual(data.steps.map(x=>x.status),available?["ended","ended","ended"]:
        policy==="stop"?["ended","missing"]:["ended","missing","ended"]);
      assert.deepEqual(data.steps.map(x=>x.id),policy==="stop"?[0,1]:[0,1,0]);
      assert.ok(data.steps.filter(x=>x.status==="ended").every(x=>x.frames===24));
      report.cases.push(data);
      console.log(policy,data.steps.map(s=>s.status));
    }finally{await c.close();}
  }
  await writeFile(output,JSON.stringify(report,null,2)+"\n");
}finally{await chrome.close();}
