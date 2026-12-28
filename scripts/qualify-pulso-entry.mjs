// Public DOM and actual browser input only. No internal game state.
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const root=resolve(process.argv[2]);
delete process.env.OPENAI_API_KEY;
const b=await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true,args:["--mute-audio"]});
const result={version:b.version(),runs:[],errors:[]};
try{
 for(const version of ["B39","Controle39","Codex"]) {
  const ref=version==="Codex";
  const file=ref?"Codex/Pulso/index.html":"Companion/Pulso-"+version+"/jogar/index.html";
  const start=ref?"#go":"#primary",pause=ref?"#hold":"#pause";
  const cases=[[960,540,"click"],[390,740,"tap"],[568,320,"tap"],[320,568,"tap"],[640,360,"keyboard"]];
  for(const [width,height,input] of cases){
    const p=await b.newPage({viewport:{width,height},hasTouch:true,offline:true});
    p.on("pageerror",e=>result.errors.push(e.message));
    p.setDefaultTimeout(4500);
    const row={version,width,height,input};
    result.runs.push(row);
    try{
      await p.goto(pathToFileURL(resolve(root,file)).href);
      const measure=sel=>p.locator(sel).evaluate(el=>{
        const r=el.getBoundingClientRect();
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        return {inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,
          x:r.x+r.width/2,y:r.y+r.height/2,hit:el.contains(hit),tag:hit?.tagName};
      });
      await p.waitForSelector(start);
      await p.waitForTimeout(900);
      const choose=async sel=>{
        const {x,y}=await measure(sel);
        if(input==="tap")await p.touchscreen.tap(x,y);
        if(input==="click")await p.mouse.click(x,y);
        if(input==="keyboard")await p.keyboard.press("Enter");
      };
      row.first=await measure(start);
      await p.screenshot({path:resolve(root,"Pulso39-"+version+"-"+width+".png")});
      await choose(start);
      await p.waitForTimeout(250);
      row.started=!await p.isVisible(start);
      if(!row.started)continue;
      row.pause=await measure(pause);
      if(input==="keyboard")await p.keyboard.press("Escape");
      else await choose(pause);
      await p.waitForTimeout(200);
      row.paused=await p.isVisible(start);
      if(!row.paused)continue;
      row.resume=await measure(start);
      await choose(start);
      await p.waitForTimeout(210);
      row.resumed=!await p.isVisible(start);
    }finally{await p.close();}
  }
 }
}finally{
 await b.close();
 await writeFile(resolve(root,"Pulso-entrada39.json"),JSON.stringify(result,null,2));
}
assert.deepEqual(result.errors,[]);
for(const name of ["B39","Controle39","Codex"]){
 const group=result.runs.filter(r=>r.version===name);
 console.log(name,group.map(r=>[r.width,r.first.tag,r.started,r.paused,r.resumed]));
 assert.equal(group.length,5);
}
