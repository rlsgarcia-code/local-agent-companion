// Compare the two archived 2D builds without reading game state or altering game code.
import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const base = process.argv[2];
if (!base) throw Error("Supply a directory with both games.");
delete process.env.OPENAI_API_KEY;
const next = process.argv.includes("--b25");
const browser = await chromium.launch({ channel:"chrome", headless:true, chromiumSandbox:true, args:["--mute-audio"] });
const report = { chrome:browser.version(), results:[] };
const sizes = [[390,844],[844,390],[320,568],[568,320],[1031,580]];
try {
  for (const [name,path,start,energy] of [
    next ? ["Companion","Companion/Jardim-B25/jogar","#go","#energy-text"] : ["Companion","Companion/Jardim-B10/jogar","#primary","#energy"],
    ["Codex","Codex/Jardim","#go","#wind"],
  ]) {
    const framed = energy==="#energy-text";
    const c = await browser.newContext({locale:"pt-BR",offline:true,hasTouch:true,viewport:{width:390,height:844}});
    const result = {name,checks:[],errors:[]};
    report.results.push(result);
    await c.route(/^https?:/, route=>route.abort());
    const p = await c.newPage();
    p.setDefaultTimeout(3000);
    p.on("pageerror",e=>result.errors.push(e.message));
    try {
      await p.goto(pathToFileURL(resolve(base,path,"index.html")).href);
      await p.waitForSelector(start);
      async function observe(stage,selectors){
        await p.waitForTimeout(250);
        const snapshot=await p.evaluate(({selectors,framed})=>{
          const controls=selectors.map(selector=>{
            const e=document.querySelector(selector);
            const {left,top,right,bottom,width,height}=e.getBoundingClientRect();
            const hit=document.elementFromPoint(left+width/2,top+height/2);
            return {selector,width,height,inside:Math.min(left,top,innerWidth-right,innerHeight-bottom)>=-0.5,
              hit:!!hit && e.contains(hit),size:Math.min(width,height)>=44};
          });
          const canvas=document.querySelector("canvas").getBoundingClientRect();
          const frame=framed?document.querySelector("#board").getBoundingClientRect():{left:0,top:0,right:innerWidth,bottom:innerHeight};
          const overlap=[];
          if (selectors.includes("#boost")) {
            const ui=Array.from(document.querySelectorAll(framed?"#tip,#hud,#deck":"#fieldnote,.stat,#pause,#boost,#energy,#values,#wind,#burst"))
                .filter(el=>el.getBoundingClientRect().width && Number(getComputedStyle(el).opacity)>0);
            for(const [i,el] of ui.entries())for(const other of ui.slice(i+1)){
              const a=el.getBoundingClientRect(),b=other.getBoundingClientRect();
              const dx=Math.min(a.right,b.right)-Math.max(a.left,b.left);
              const dy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
              if(dx>0 && dy>0)overlap.push([el.id||el.className,other.id||other.className,dx,dy]);
            }
          }
          const canvasFit=framed
            ? canvas.width>0 && canvas.height>0 && Math.min(canvas.left-frame.left,canvas.top-frame.top,frame.right-canvas.right,frame.bottom-canvas.bottom)>=-1
            : Math.abs(canvas.width-innerWidth)<=1 && Math.abs(canvas.height-innerHeight)<=1 && Math.abs(canvas.x)<=1 && Math.abs(canvas.y)<=1;
          return {w:innerWidth,h:innerHeight,controls,overlap,canvasFit,canvas:canvas.toJSON()};
        },{selectors,framed});
        const pass=!snapshot.overlap.length && snapshot.canvasFit && snapshot.controls.every(v=>v.inside&&v.hit);
        result.checks.push({stage,...snapshot,pass});
        await p.screenshot({path:resolve(base,(next?"B25-Jardim-":"Jardim-")+name+"-"+stage+"-"+snapshot.w+".png")});
      }
      await observe("menu",[start]);
      await p.tap(start);
      for(const [width,height] of sizes) {
        await p.setViewportSize({width,height});
        await observe("jogo",["#pause","#boost"]);
        await p.tap("#pause");
        await p.waitForSelector(start);
        await observe("pausa",[start]);
        await p.tap(start);
        await p.waitForSelector(start,{state:"hidden"});
      }
      const value=async()=>Number((await p.innerText(energy)).match(/\d+/)?.[0]);
      const before=await value();
      const box=await p.locator("#boost").boundingBox();
      const session=await c.newCDPSession(p);
      // Keep one finger steering toward the far edge throughout the boost.
      const pad=framed?await p.locator('[data-dir="r"]').boundingBox():null;
      const direction=pad?{x:pad.x+pad.width/2,y:pad.y+pad.height/2,id:1}:{x:880,y:290,id:1};
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[direction]});
      await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[direction,{x:box.x+box.width/2,y:box.y+box.height/2,id:2}]});
      await p.waitForTimeout(400);
      const after=await value();
      await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
      result.checks.push({stage:"impulso",before,after,pass:after<before});
    } catch(e){ result.errors.push(e.message.slice(0,320)); }
    finally {await c.close();}
    const failed=result.checks.filter(c=>!c.pass);
    console.log(name,result.checks.length,failed.map(c=>[c.stage,c.w]),result.errors);
    if(failed.length || result.errors.length) process.exitCode=1;
  }
} finally {
  await browser.close();
  await writeFile(resolve(base,next?"Jardim-B25.json":"Jardim-B24.json"),JSON.stringify(report,null,2));
}
