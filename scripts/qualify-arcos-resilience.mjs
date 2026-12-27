// Offline interaction with storage unavailable. Browser animation callbacks
// measure main-thread cadence only, not frames actually rendered by WebGL.
import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import path from "node:path";
delete process.env.OPENAI_API_KEY;
const [, , root, ...variants] = process.argv;
if (!root || !variants.length || variants.some(v => !/^(?:B[0-9]+[a-z]?|Codex)$/.test(v)))
  throw Error("Expected evidence directory followed by Arcos variants");
const browser = await chromium.launch({ channel:"chrome", chromiumSandbox:true, headless:true, args:["--mute-audio"] });
try {
  for (const variant of variants) {
    const ref = variant === "Codex", rows = [];
    const base = path.resolve(root, ref ? "Codex/Arcos" : "Companion/Arcos-"+variant+"/jogar");
    const scriptHash = createHash("sha256").update(await readFile(path.join(base,ref?"flight.js":"game.js"))).digest("hex");
    for (const [width,height] of [[640,360],[1031,580]]) {
      const row = {variant, width, height, scriptHash, browser:browser.version(), errors:[], pass:false};
      rows.push(row);
      const page = await browser.newPage({offline:true,hasTouch:true,viewport:{width,height}});
      page.setDefaultTimeout(6000);
      page.on("pageerror", e => row.errors.push(e.message.slice(0,200)));
      page.on("console", msg => { if(msg.type()==="error") row.errors.push(msg.text().slice(0,200)); });
      try {
        await page.addInitScript(() => {
          for(const key of ["localStorage","sessionStorage","indexedDB"])
            Object.defineProperty(window, key, {get(){ throw new DOMException("Test: storage disabled","SecurityError"); }});
        });
        const start = Date.now();
        await page.goto(pathToFileURL(path.join(base,"index.html")).href);
        const play = page.locator(ref?"#go":"#primary");
        const radar = page.locator(ref?"#map":"#grid");
        await play.waitFor();
        row.menuMs = Date.now()-start;
        row.denied = await page.evaluate(() => ["localStorage","sessionStorage","indexedDB"].every(key=>{
          try { void window[key]; return false; } catch (e) { return e.name==="SecurityError"; }
        }));
        await play.tap();
        await radar.waitFor();
        const lane = () => radar.evaluate((el,ref)=>Array.from(el.children).findIndex(c=>
          c.getClientRects().length && (ref ? c.innerText==="▲" : c.classList.contains("pilot"))),ref);
        row.initial = await lane();
        await page.keyboard.press("ArrowLeft");
        await page.waitForTimeout(240);
        row.afterKey = await lane();
        await page.locator("#pause").tap();
        await play.waitFor();
        row.paused = !(await radar.isVisible());
        await play.tap();
        await radar.waitFor();
        row.resumed = await lane();
        const intervals = await page.evaluate(()=>new Promise((resolve,reject)=>{
          const values=[];
          let prev,first;
          const deadline=setTimeout(()=>reject(Error("Animation callback timeout")),6000);
          function visit(t) {
            if(prev!==undefined)values.push(t-prev);
            first??=t;prev=t;
            if(t-first<3000)requestAnimationFrame(visit);
            else {clearTimeout(deadline);resolve(values);}
          }
          requestAnimationFrame(visit);
        }));
        intervals.sort((a,b)=>a-b);
        row.cadence = {samples:intervals.length,p95Ms:+intervals[Math.ceil(.95*intervals.length)-1].toFixed(2),
          over50Ms:intervals.filter(t=>t>50).length};
        await page.keyboard.press("r");
        await radar.waitFor();
        await page.waitForTimeout(250);
        row.restarted=await lane();
        row.pass = row.denied && row.initial===4 && row.afterKey===3 && row.paused &&
          row.resumed===3 && row.restarted===4 && !row.errors.length;
      } catch(e) { row.errors.push(e.message.slice(0,240)); }
      finally { await page.close(); }
      console.log(JSON.stringify(row));
    }
    await writeFile(path.join(root,"Arcos-resiliencia-"+variant+".json"),JSON.stringify(rows,null,2)+"\n");
    if(rows.some(row=>!row.pass)) process.exitCode=1;
  }
} finally { await browser.close(); }
