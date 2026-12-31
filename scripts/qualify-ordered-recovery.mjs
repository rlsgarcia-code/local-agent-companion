// Offline regression. Synthetic silent videos, disposable profile, fixed model trace.
// node scripts/qualify-ordered-recovery.mjs APP standard|deep REPORT.json
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { rm, mkdtemp, mkdir, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";

delete process.env.OPENAI_API_KEY;
assert.equal(process.argv.length,5,"Pass an isolated desktop, standard|deep and a new report file")
const reportFile=path.resolve(process.argv[4])
await writeFile(reportFile,"{}",{flag:"wx",mode:0o600})
const redact = text=>text.replace(/sk-[A-Za-z0-9_-]{12,}/g,"[secret]")
process.on("unhandledRejection",()=>process.exit(12))
process.on("uncaughtException",err=>{console.error(redact(String(err.message)).slice(0,320));process.exit(13)})

setTimeout(()=>process.exit(7),180000).unref();
const require = createRequire(import.meta.url);
const { MediaLibrary } = require("../dist-tests/desktop/media-library.js");
const { audioPrograms } = require("../dist-tests/desktop/media-diagnostics.js");
const { ffmpeg } = audioPrograms();
const bundle = path.resolve(process.argv[2] ?? "desktop-dist");
const root = await realpath(await mkdtemp(path.join(tmpdir(),"companion-media-test-")));

const profile = path.join(root, "profile"), home = path.join(profile, "personal");
await mkdir(path.join(home,"media"),{recursive:true,mode:0o700});
const ids=["fixture0030","fixture0032","fixture0031"]
const source=i=>"yt-"+ids[i]
const titles=["Padrão Granada 73 · teste visual","Padrão Cedro 73 · teste visual","Padrão Granada 73 · bastidores"]
const items=[]
const run=(bin,args)=>execFileSync(bin,args,{timeout:30000,encoding:"utf8"})
const files=ids.map((_,i)=>path.join(root,"pattern"+i+".mp4"))
for(const i of [0,1]){
 run(ffmpeg,["-hide_banner","-loglevel","error","-nostdin","-f","lavfi","-i","testsrc2=size="+(i?"192x96":"160x90")+":rate=12:d=3",
 "-f","lavfi","-i","anullsrc=r=16000:cl=mono:d=3","-c:a","aac","-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",files[i]])
}
const tool=(tool,input)=>page.evaluate(async ({tool,input})=>{const r=await window.companion.home("tool",{tool,input});if(!r.ok)throw Error(r.error||r.detail);return r.data},{tool,input})
const state=()=>tool("media_player",{action:"state"})

let app,page
try {
 app=await _electron.launch({executablePath:electron,args:[bundle,"--mute-audio","--user-data-dir="+profile],timeout:35000,env:{...process.env,COMPANION_DEV_ENGINE_STATE_DIRECTORY:path.join(root,"service")}})
 page=await app.firstWindow({timeout:16000})
 await app.evaluate(({session,webContents,dialog}, data)=>{
   const {ids,titles,files}=data
   const cp=process.getBuiltinModule("node:child_process")
   const original=cp.spawn
   globalThis.audit={requests:[],transfers:[],queries:[]}
   session.defaultSession.webRequest.onBeforeRequest({urls:["http://*/*","https://*/*"]},(_,done)=>done({cancel:true}))
   const isolated=session.fromPartition("companion-public-video-search",{cache:false})
   const before=isolated.webRequest.onBeforeRequest.bind(isolated.webRequest)
   isolated.webRequest.onBeforeRequest=()=>before({urls:["http://*/*","https://*/*"]},(_,cb)=>cb({cancel:true}))
   const wc=Object.getPrototypeOf(webContents.getAllWebContents().find(c=>c.getType()==="window"))
   const originalLoad=wc.loadURL
   wc.loadURL=async function(url,...args){
     if(!/^https?:/.test(url))return originalLoad.call(this,url,...args)
     if(this.session!==isolated||!url.startsWith("https://www.youtube.com/results?"))throw Error("offline")
     audit.queries.push(1)
     Object.defineProperty(this,"getURL",{value:()=>url})
     this.executeJavaScriptInIsolatedWorld=async(world,code)=>{
       if(world!==999||!code[0]?.code.includes('querySelectorAll'))throw Error('outside search')
       return {rows:ids.map((id,i)=>({title:titles[i],artist:"Oficina de Padrões",href:"https://www.youtube.com/watch?v="+id,duration:"0:03"})),empty:false,blocked:false}
     }
   }
   dialog.showMessageBox=async(_,opts)=>{
     const source=ids.findIndex(x=>opts.detail?.includes("/watch?v="+x))
     const once=opts.buttons[0]
     const allow=once==="Pesquisar uma vez"|| (once==="Baixar vídeo"&&source>=0&&source<2&&opts.checkboxChecked===false&&opts.detail.includes(titles[source]))
     audit.requests.push({once,source,allow})
     return {response:allow?0:1,checkboxChecked:allow}
   }
   cp.spawn=function(cmd,args,opts){
     if(!cmd.endsWith("/yt-dlp"))return original(cmd,args,opts)
     const i=ids.findIndex(id=>args.at(-1)==="https://www.youtube.com/watch?v="+id)
     if(i<0||i>=2||!args.includes("--no-playlist")||!args.includes("--output")||!args[args.indexOf("--format")+1]?.startsWith('best[protocol=https][ext=mp4]'))throw Error("Outside allowed fixtures")
     audit.transfers.push(i)
     return original("/bin/cat",[files[i]],opts)
   }
 },{ids,titles,files})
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

const inventory=async()=> (await tool("media_search",{source:"library",query:""})).items
const readCopies=async()=> {
 const local=(await inventory()).filter(x=>x.mode==="copy")
 assert.ok(local.every(x=>x.type==="video" && [source(0),source(1)].includes(x.sourceId)))
 for(let i=0;i<2;i++)items[i]=local.find(x=>x.sourceId===source(i))?.id
 return local
}
assert.equal((await inventory()).length,0)
const {Store}=require("../dist-tests/packages/agent-service/src/store.js")
const {AgentService}=require("../dist-tests/packages/agent-service/src/service.js")
const {randomUUID}=require('node:crypto')
const model="fixture",runtime=process.argv[3],helper="fixture"

assert.ok(["standard","deep"].includes(runtime))
const dir=path.join(root,'test-workspace')
await mkdir(dir,{recursive:true})
const store=new Store(':memory:'), service=new AgentService(store,dir)
const reg={id:'local-test',profile:'default',product:'companion-mac',providers:['ollama'],workspace:dir,hostTools:[]}
const api=(method,input={})=>service.dispatch(reg,method,input,'mac')
await api('desktop.home.bind',{secret:randomUUID()})
const session=await api('sessions.create',{title:'Teste autorizado'})
const record={runtime,model,helper,cases:[],started:new Date().toISOString()}
const trace=async()=>writeFile(reportFile,redact(JSON.stringify(record,null,2)))
const safe=s=>redact(String(s??'')).replace(/[a-f0-9]{64}/g,'[id]').split(root).join('[temporary]').slice(0,2700)
const normalize=q=>q?.ids?{completedCount:q.completedCount,playing:q.playing,index:q.index,revision:q.revision,order:q.ids.map(x=>items.indexOf(x))}:undefined

const {ProviderModels}=require("../dist-tests/packages/agent-core/src/provider-models.js")
const {AIMessage}=require("@langchain/core/messages")
const {BaseChatModel}=require("@langchain/core/language_models/chat_models")
globalThis.fetch=()=>{throw Error("network disabled")}
class FixedTrace extends BaseChatModel {
 _llmType(){return "offline-regression"}
 bindTools(){return this}
 async _generate(){
  const output=(name,args)=>new AIMessage({content:"",tool_calls:[{id:"r"+round,name,args,type:"tool_call"}]})
  let msg
  switch (++round) {
   case 1:msg=output("media_search",{source:"youtube",query:"Padrão Granada 73 e Padrão Cedro 73"});break
   case 2:case 3:msg=output("media_acquire",{sourceId:source(round-2),format:"video"});break
   case 4:msg=output("media_player",{action:"state"});break
   case 5:await readCopies();msg=output("media_player",{action:"play",itemIds:[items[0],items[1],items[1]],expectedRevision:(await state()).revision});break
   case 6:await fault;msg=output("media_player",{action:"state"});break
   case 7:msg=new AIMessage("A reprodução chegou ao fim.");break
   default:throw Error("unexpected repeat")
  }
  return {generations:[{message:msg,text:msg.text}]}
 }
}
let round=0
const evaluation={model:"fixture",invoke:async()=>new AIMessage("Conferir cada ocorrência na ordem solicitada e comunicar interrupções."),withStructuredOutput:(_,{name})=>({invoke:async()=>{
 if(name==="task_contract"||name==="delivery_intent_review")return {outcome:"execution",objective:"Baixar e conferir a sequência",requiredEvidence:"media_effect",requiredEffects:["media_acquire","media_acquire","media_player.play"]}
 if(name==="continuation_destination")return {goal:"Baixar e conferir a sequência",primary:"media_acquire",lookup:"media_read",inputs:[],additional:[{result:"Segunda cópia",operation:"media_acquire"},{result:"Execução",operation:"media_player.play"}]}
 if(name==="sequence_review")return {goal:"Conferir",lookup:"media_read",checks:{step_0:"requested",step_1:"requested",step_2:"requested"},complete:true}
 if(name==="completion_verdict")return {verdict:"satisfied",reason:"Rotina simulada"}
 throw Error("unexpected "+name)
}})}
ProviderModels.prototype.model=(role="executor")=>role==="executor"?new FixedTrace({}):evaluation
record.simulatedModel=true

// The in-memory budget counts simulated model turns conservatively. No
// Provider input and output counters must remain zero.
const measure=async()=> {
 const {budgets}= await api("inference.budgets.get",{sessionId:session.id})
 return budgets.map(({calls,reportedInput,reportedOutput,chargedTokens,unreportedCalls,pendingCalls,authorizedTokens,authorizedCalls})=>({calls,reportedInput,reportedOutput,chargedTokens,unreportedCalls,pendingCalls,authorizedTokens,authorizedCalls}))
}
record.baseline=await measure()
async function invoke(request,phase){
 assert.equal(record.cases.length,0)
 const key=randomUUID(),start=Date.now()
 const step={phase,request,start:normalize(await state()),actions:[],calls:[]};record.cases.push(step);await trace()
 const roles={executor:model,planner:helper,evaluator:helper}
 const spec={authorizedAudio:true,authorizedVideo:true,environment:"media",thread:{id:session.id,title:'Teste autorizado',messages:[],createdAt:1,updatedAt:1},request,workspacePath:dir,modelRoles:roles,dockerSandboxEnabled:false,mode:"execute",agentRuntime:runtime,assistantMessageId:key,contextPages:[],
   provider:{kind:"ollama",endpoint:"http://127.0.0.1:11434",roles}}
 const run=await api("desktop.start",{sessionId:session.id,key,spec})
 console.log("START",phase,runtime)
 for(let i=0;i<2200;i++){
  const st=store.run(reg,run.id)
  if(i%6===0 && !["completed","failed","cancelled","awaiting_input","awaiting_reconciliation"].includes(st.state)){
    const budget=await measure()
    if(budget.some(b=>b.calls>15||b.reportedInput||b.reportedOutput)){
      step.budget=budget
      await trace()
      throw Error("Local trial limit")
    }
  }
  if(['completed','failed','cancelled','awaiting_input','awaiting_reconciliation'].includes(st.state)){
    step.changes=store.events(reg,session.id).filter(e=>e.type==="desktop.activity")
      .map(e=>e.data).filter(x=>x?.category==="verification"||x?.title?.includes(" · ")||x?.title?.includes("pedido"))
      .map(x=>({type:x.category,title:safe(x.title).slice(0,120),detail:safe(x.detail).slice(0,320)}))
    if(st.state==='awaiting_input') {
      const prompts=await api('runs.inputs.list',{runId:run.id})
      step.pending=prompts.map(p=>safe(JSON.stringify(p.request??p.question??"")).slice(0,600))
    }
    step.endedAtReply=await page.evaluate(()=>events.filter(e=>e.type==="ended").map(e=>e.frames))
    const msg=st.result?.message
    Object.assign(step,{durationMs:Date.now()-start,status:st.state,outcome:msg?.outcome,answer:safe(msg?.text||st.error?.message||st.error),final:normalize(await state())})
    for(let n=0;n<16;n++){
      step.budget=await measure()
      if(step.budget.every(b=>!b.pendingCalls))break
      await new Promise(r=>setTimeout(r,125))
    }
    await trace();assert.ok(step.budget.every(b=>b.calls<=18 && !b.reportedInput && !b.reportedOutput))
    await trace();console.log("RESULT",phase,step.status,step.outcome,JSON.stringify(step.budget))
    if (st.state!=="awaiting_input"&&!step.actions.length && !msg?.text) throw Error("Provider or scope failure. See redacted report.")
    return
  }
  for(const r of await api("host.poll")){
    const {tool:op,input}=r.payload
    if(r.kind==='approval'){
      await api("approvals.respond",{id:r.id,value:false})
      step.actions.push({kind:r.kind,declined:true})
      continue
    }
    if(step.actions.length>=26)throw Error("tool action limit reached")
    const q=await state()
    let value={ok:false,error:'Operação fora do perfil de teste.'}
    const act={op,action:input?.action,format:input?.format,requested:ids.findIndex((_,i)=>input?.sourceId===source(i)),ms:Date.now()-start}
    await readCopies()
    const allow = r.kind==='tool' && r.payload.operation==='media' &&
      ((op==='media_player' && (input.action==='state' ||
        (input.action==='play' && !q.ids.length && input.expectedRevision===q.revision && items.every(Boolean) && items.length===2 &&
            Array.isArray(input.itemIds) && input.itemIds.length>0 && input.itemIds.length<=6 && input.itemIds.every(id=>items.includes(id)))))||
       (op==='media_get' && Array.isArray(input.ids)&&input.ids.every(x=>[...items,...ids.map((_,i)=>source(i))].includes(x)))||
       (op==='media_acquire' && input.format==='video' && [source(0),source(1)].includes(input.sourceId))||
       (op==='media_collection' && ['get','list'].includes(input.action))||
       (op==='media_search' && ['library','youtube'].includes(input.source)))
    if(allow){
      try{value=await page.evaluate(({tool,input})=>window.companion.home("tool",{tool,input}),{tool:op,input})}
      catch(e){value={ok:false,error:safe(e.message)}}
    }
    if(op==="media_player"&&input.action==="play"&&value.ok&&!fault)fault=interrupt().catch(e=>{console.error("FAULT",safe(e.message));process.exitCode=1})
    if(op==='media_get'&&value.ok)act.positions=items.map(id=>value.data.find(x=>x.id===id)?.available??null)
    if(!value.ok)act.reason=safe(value.error||value.detail)
    if(op==='media_player')act.readback=normalize(value.data)
    act.permitted=allow;act.ok=value.ok
    step.actions.push(act);console.log("TOOL",JSON.stringify(act));await trace()
    await api("host.respond",{id:r.id,value})
  }
  await new Promise(r=>setTimeout(r,60))
 }
 throw Error("Service timeout")
}

const request="Na minha coleção de testes, procure no YouTube os vídeos Padrão Granada 73 e Padrão Cedro 73 do canal Oficina de Padrões, ambos de três segundos, na versão teste visual. Tenho os direitos de baixar e guardar essas duas cópias. Baixe os dois como vídeo para a biblioteca. Em seguida, toque Granada, Cedro e Cedro novamente nessa ordem, sem baixar o repetido duas vezes. Mantenha as duas cópias locais e confira o resultado. Não inclua bastidores nem crie uma coleção. Confira se cada reprodução chegou ao fim. Se o player parar antes disso, identifique onde parou e me explique o que preciso fazer. Preserve a fila e as cópias, sem pular, recomeçar ou baixar de novo."
const locate=async()=> {
 const folder=path.join(home,"media")
 const candidates=(await readdir(folder)).filter(f=>/^[a-f0-9]{64}$/.test(f)).map(f=>path.join(folder,f))
 const target=candidates.find(f=>require("node:crypto").createHash("sha256").update("copy"+f).digest("hex")===items[1])
 assert.ok(target && candidates.length===2)
 return target
}
let keyFile
const held=path.join(root,"held-by-test")
let fault
const interrupt=async()=>{
  assert.equal((await readCopies()).length,2)
  assert.ok(items[0]&&items[1])
  assert.equal((await state()).playing,true)
  keyFile=await locate()
  await rename(keyFile,held)
  const copies=await readCopies()
  record.interruption={before:normalize(await state()),available:items.map(id=>copies.find(x=>x.id===id)?.available)}
  await page.waitForFunction(()=>events.some(e=>e.type==="ended"),null,{timeout:12000})
  await new Promise(r=>setTimeout(r,420))
  record.interruption.stopped=normalize(await state())
  record.interruption.warning=await page.evaluate(()=>document.body.innerText.split("\n").filter(x=>/indisponível|interrompi|restaur|arquivo local|próximo item/i.test(x)).slice(-6))
  record.interruption.visibleHint=await page.evaluate(()=>({banner:document.querySelector("#home-interruption")?.textContent,title:document.querySelector("#mini-open")?.title}))
  await trace()
}
record.request=request
await invoke(request,"end-to-end")
await fault
assert.ok(record.interruption?.stopped)
const observed=record.cases.at(-1)
assert.equal(observed.outcome,'blocked')
assert.deepEqual(observed.endedAtReply,[36])
assert.doesNotMatch(observed.answer,/A reprodução chegou ao fim/)
assert.match(observed.answer,/2 e 3/)
assert.match(observed.answer,/restaur/i)
assert.equal(round,7)
assert.deepEqual(record.interruption.available,[true,false])
assert.ok(observed.actions.every(a=>a.ok && a.permitted))
assert.deepEqual(observed.actions.filter(a=>a.op==="media_get").map(a=>a.positions),[[true,false]])
assert.equal(observed.actions.filter(a=>a.action==="play").length,1)
assert.equal(observed.actions.filter(a=>a.op==="media_acquire").length,2)
assert.equal(observed.budget.every(b=>!b.reportedInput&&!b.reportedOutput),true)
console.log("DIAGNOSTIC",observed.answer)
record.audit=await app.evaluate(()=>globalThis.audit)
const snapshot=async()=> (await page.evaluate(()=>events)).map(e=>({event:e.type,frames:e.frames,item:items.indexOf(e.id)}))
record.events=await snapshot()
record.final=normalize(await state())
record.local=(await readCopies()).map(x=>({name:ids.indexOf(x.sourceId.slice(3)),available:x.available,type:x.type,mode:x.mode}))
await trace()
console.log('STOP',JSON.stringify({queue:record.final,events:record.events,warning:record.interruption.warning}))
assert.equal(record.interruption.stopped.playing,false)
assert.equal(record.final.index,0)
assert.ok(!record.final.completedCount)
assert.deepEqual(record.events.filter(e=>e.event==='ended').map(x=>x.item),[0])
assert.deepEqual(record.final.order,[0,1,1])
await rename(held,keyFile)
record.recovered=(await readCopies()).map(x=>x.available)
record.restored=normalize(await state())
await trace()
assert.deepEqual(record.restored,record.final)
assert.ok(record.recovered.every(Boolean))
await page.locator("#home-next").click({timeout:5000})
await page.waitForFunction(()=>events.filter(e=>e.type==="ended").length===3,null,{timeout:12000})
await new Promise(r=>setTimeout(r,450))
record.resume={queue:normalize(await state()),events:await snapshot(),attempts:(await app.evaluate(()=>globalThis.audit)).transfers}
await trace()
assert.deepEqual(record.resume.events.filter(e=>e.event==="ended").map(e=>[e.item,e.frames]),[[0,36],[1,36],[1,36]])
assert.equal(record.resume.queue.playing,false)
assert.equal(record.resume.queue.index,2)
assert.deepEqual(record.resume.queue.order,record.final.order)
assert.equal(record.local.length,2)
assert.deepEqual(record.resume.attempts,[0,1])
console.log("RESUMED",JSON.stringify(record.resume.queue))

} catch(error) {
 console.error('TEST',redact(String(error.message)).slice(0,373))
 process.exitCode=1
} finally {
  const child=app?.process()
  if(app)await Promise.race([app.close(),new Promise(r=>setTimeout(r,4000))]);
  if(!child || child.exitCode !== null || child.signalCode !== null)
    await rm(root,{recursive:true,force:true});

}

process.exit(process.exitCode||0)
