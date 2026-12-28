// External campaign check. Read rendered controls and pixels only. No game hooks.
import {chromium} from "playwright-core";
import {PNG} from "pngjs";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {writeFile} from "node:fs/promises";
import assert from "node:assert/strict";

const root=path.resolve(process.argv[2]);
const edition=process.argv[3];
assert.ok(["Codex","B37"].includes(edition));
const reference=edition==="Codex";
const game=reference?"Codex/Pulso":"Companion/Pulso-B37/jogar";
const prefix=path.join(root,"Pulso37-"+edition);
delete process.env.OPENAI_API_KEY;
const browser=await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true,args:["--mute-audio"]});
const report={edition,version:browser.version(),errors:[],layout:[],runs:[]};
const start=reference?"#go":"#primary";
const pause=reference?"#hold":"#pause";
const shot=(page,name)=>page.screenshot({path:prefix+"-"+name+".png"});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function open(){
  const p=await browser.newPage({offline:true,hasTouch:true,viewport:{width:1031,height:580}});
  p.setDefaultTimeout(5000);
  p.on("pageerror",e=>report.errors.push(e.message));
  p.on("console",e=>{if(e.type()==="error") report.errors.push(e.text().slice(0,250));});
  await p.goto(pathToFileURL(path.join(root,game,"index.html")).href);
  await p.locator(start).waitFor();
  await sleep(420);
  return p;
}
async function layout(){
  const p=await open();
  try {
    for(const [w,h] of [[1031,580],[640,360],[320,568],[390,844],[568,320]]) {
      await p.setViewportSize({width:w,height:h});
      await p.reload();
      await p.locator(start).waitFor();
      await sleep(380);
      for(const [screen,selectors] of [["menu",[start]],["play",["canvas","#left","#right",pause,"#hint"]],["pause",[start]]]){
        if(screen==="play") await p.tap(start);
        if(screen==="pause") await p.keyboard.press("Escape");
        await sleep(140);
        const elements=[];
        for(const selector of selectors){
          const box=await p.locator(selector).boundingBox();
          const fits=!!box && box.x>=0 && box.y>=0 && box.x+box.width<=w+.01 && box.y+box.height<=h+.01;
          elements.push({selector,box,fits});
        }
        report.layout.push({w,h,screen,elements});
        if(w===1031 || w===320 || elements.some(e=>!e.fits)) await shot(p,w+"-"+screen);
      }
    }
  }finally{await p.close();}
}
async function trial(strategy){
  const p=await open();
  const trial={strategy,moves:0,levels:[],cues:[]};
  report.runs.push(trial);
  try{
    const touch=strategy==="touch";
    const go=()=>touch?p.tap(start):p.click(start);
    const status=async()=>p.locator(reference?"#status":"#score").innerText();
    const title=async()=>p.locator(reference?"h1":"#panel-title").innerText();
    const began=Date.now();
    for(let stage=0;stage<3;stage++){
      await go();
      if(reference){
        // Deliberately ignore target positions. Change direction only on a visible score event.
        const session=await p.context().newCDPSession(p);
        if(strategy!=="idle") for(let n=0;n<4+stage;n++){
          const right=(stage+n)%2===1;
          const key=right?"ArrowRight":"ArrowLeft";
          const r=await p.locator(right?"#right":"#left").boundingBox();
          if(touch)await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:r.x+r.width/2,y:r.y+r.height/2}]});
          else await p.keyboard.down(key);
          trial.moves++;
          try{
            await p.locator(start+":visible").or(p.locator("#hint").filter({hasText:(n+1)+" / "})).first().waitFor({timeout:2400});
          }finally{
            if(touch)await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
            else await p.keyboard.up(key);
          }
          if(await p.isVisible(start))break;
        }
        await session.detach();
      }else if(strategy!=="idle"){
        let pos=2;
        for(let wave=0;wave<3;wave++){
          await p.locator('#phase[data-wave="'+(wave+1)+'"]').waitFor();
          await sleep(280);
          let goal=wave%2?3:1;
          if(strategy!=="blind"){
            // Match the bright central pixels of the two possible crystal positions.
            const img=PNG.sync.read(await p.locator("canvas").screenshot());
            const counts=[1,3].map(slot=>{
              let bright=0;
              const cx=Math.round(img.width*(126+162*slot)/900),cy=Math.round(img.height*145/400);
              for(let y=cy-4;y<=cy+4;y++) for(let x=cx-4;x<=cx+4;x++){
                const offset=4*(img.width*y+x);
                if(Math.min(...img.data.subarray(offset,offset+3))>165)bright++;
              }
              return bright;
            });
            assert.notEqual(counts[0],counts[1],"ambiguous cue");
            goal=counts[0]>counts[1]?1:3;
            trial.cues.push({stage:stage+1,wave:wave+1,goal,counts});
          }
          while(pos!==goal){
            const right=goal>pos;
            if(touch)await p.tap(right?"#right":"#left");
            else await p.keyboard.press(right?"ArrowRight":"ArrowLeft");
            pos+=right?1:-1;
            trial.moves++;
            await sleep(130);
          }
        }
      }
      await p.locator(start).waitFor({timeout:15000});
      const level={score:await status(),title:await title(),ms:Date.now()-began};
      trial.levels.push(level);
      if(level.title!==(reference?["Mar de Jade concluído","Vento Índigo concluído"][stage]:"Setor reativado."))break;
    }
    await shot(p,strategy);
    await p.keyboard.press("r");
    await sleep(180);
    trial.restart=await status();
  }catch(e){trial.error=e.message.slice(0,260);}
  finally{await p.close();}
}
try{
  await layout();
  for(const strategy of (reference?["idle","blind","touch"]:["idle","blind","keyboard","touch"])) {
    await trial(strategy);
    console.log(report.runs.at(-1));
    await writeFile(prefix+".json",JSON.stringify(report,null,2));
  }
}finally{await browser.close();}
console.log(report.layout.filter(r=>r.elements.some(e=>!e.fits)).map(r=>[r.w,r.screen]),report.errors);
if(report.runs.some(r=>r.error)||report.errors.length)process.exitCode=1;
