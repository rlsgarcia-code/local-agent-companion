// Reproduce the same blind input sequence on both archived games. Only read
// player-facing labels, never game internals. A stopped score is not a loss.
import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const base = process.argv[2];
if (!base) throw Error("Supply a directory with both games.");
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true,args:["--mute-audio"]});
const report = {chrome:browser.version(),viewport:{width:960,height:540},results:[]};
try {
  for (const [name,path,energy,level,lives] of [
    ["Companion","Companion/Jardim-B25/jogar","#energy-text","#stage","#hearts"],
    ["Codex","Codex/Jardim","#wind","#level","#life"],
  ]) {
    for (const gesture of ["idle","right","boost"]) {
      const c = await browser.newContext({viewport:report.viewport,offline:true,locale:"pt-BR",hasTouch:true});
      try {
        await c.route(/^https?:/,route=>route.abort());
        const p = await c.newPage();
        p.setDefaultTimeout(3000);
        const result = {name,gesture,samples:[],errors:[]};
        report.results.push(result);
        p.on("pageerror",e=>result.errors.push(e.message));
        await p.goto(pathToFileURL(resolve(base,path,"index.html")).href);
        await p.tap("#go");
        await p.waitForSelector("#go",{state:"hidden"});
        const start=Date.now();
        const sample=async()=>{
          const state=await p.evaluate(selectors=>Object.fromEntries(Object.entries(selectors).map(([key,selector])=>{
            const item=document.querySelector(selector);
            return [key,item?.getClientRects().length ? item.innerText : null];
          })),{title:"#title",score:"#score",energy,level,lives});
          result.samples.push({ms:Date.now()-start,...state});
        };
        await sample();
        if (gesture==="boost") {
          await p.keyboard.down("Space");
          await p.waitForTimeout(400);
          await sample();
          await p.keyboard.up("Space");
        } else {
          if (gesture==="right") await p.keyboard.down("ArrowRight");
          await p.waitForTimeout(1100);
          if (gesture==="right") await p.keyboard.up("ArrowRight");
          await sample();
          await p.waitForTimeout(Math.max(0,8000-(Date.now()-start)));
          await sample();
        }
        console.log(name,gesture,result.samples.at(-1));
        if (result.errors.length) process.exitCode=1;
      } finally {await c.close();}
    }
  }
} finally {
  await browser.close();
  await writeFile(resolve(base,"B25-controles.json"),JSON.stringify(report,null,2));
}
