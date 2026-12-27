// Smoke test of visible touch controls, not a visual or gameplay acceptance.
import {chromium} from "playwright-core";
import {mkdir,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
delete process.env.OPENAI_API_KEY;
const root=path.resolve(process.argv[2]);
const browser=await chromium.launch({channel:"chrome",chromiumSandbox:true,headless:true,args:["--mute-audio"]});
const rows=[];
try {
  const variants=process.argv.slice(3);
  for(const variant of variants.length ? variants : ["B16","B29b","B30","B30b","B31","Codex"]){
    if (!/^(?:B[0-9]+[a-z]?|Codex)$/.test(variant)) throw Error("Unknown variant");
    await mkdir(path.join(root,"Arcos-voos-"+variant),{recursive:true});
    const ref=variant==="Codex";
    const url=pathToFileURL(path.join(root,ref?"Codex/Arcos":"Companion/Arcos-"+variant+"/jogar","index.html")).href;
    for(const [width,height] of [[320,568],[390,844],[640,360],[1031,580]]){
      const row={variant,width,height,errors:[]};rows.push(row);
      const p=await browser.newPage({viewport:{width,height},offline:true,hasTouch:true});
      p.setDefaultTimeout(4500);
      p.on("pageerror",e=>row.errors.push(e.message));
      try {
        await p.goto(url);
        const start=ref?"#go":"#primary";
        await p.waitForSelector(start);
        const measure=selectors=>p.evaluate(selectors=>selectors.map(selector=>{
          const el=document.querySelector(selector);
          if(!el?.getClientRects().length)return {selector,missing:true};
          const {x,y,width,height,right,bottom}=el.getBoundingClientRect();
          return {selector,x,y,width,height,
            fits:x>=0&&y>=0&&right<=innerWidth&&bottom<=innerHeight,
            centerClickable:el.contains(document.elementFromPoint(x+width/2,y+height/2)),
            target:width>=48&&height>=48};
        }),selectors),snap=state=>p.screenshot({path:path.join(root,'Arcos-voos-'+variant,width+'-'+state+'.png')});
        row.start=await measure([start]);await snap("menu");await p.tap(start);
        await p.waitForSelector(ref?"#map":"#grid");await p.waitForTimeout(460);
        const keys=ref?["a","s","w","d"]:["left","down","up","right"];
        row.flight=await measure(["#pause",...ref?[]:["#audio"],...keys.map(k=>'[data-dir="'+k+'"]')]);
        await snap("flight");
        await p.tap("#pause");await p.waitForSelector(start);
        row.resume=await measure([start]);await snap("pause");
        await p.tap(start);await p.waitForSelector(ref?"#map":"#grid");
        const buttons=[...row.start,...row.flight,...row.resume];
        row.pass=buttons.every(b=>b.fits&&b.centerClickable&&b.target)&&!row.errors.length;
        console.log(variant,width,row.pass,buttons.filter(b=>!b.fits||!b.centerClickable||!b.target).map(b=>b.selector));
      } catch(e){row.errors.push(e.message.slice(0,260));row.pass=false;}
      finally {await p.close();}
    }
  }
} finally {
  await writeFile(path.join(root,"Arcos-layout.json"),JSON.stringify(rows,null,2)+"\n");
  await browser.close();
}
if(rows.some(r=>!r.pass))process.exitCode=1;
