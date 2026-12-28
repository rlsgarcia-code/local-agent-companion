// Offline black-box comparison. Use the rendered radar and public controls only.
import { chromium } from "playwright-core";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";
delete process.env.OPENAI_API_KEY;
const [, , root, variant, ...selected] = process.argv;
if (!root || !/^(?:B[0-9]+[a-z]?|Codex)$/.test(variant)) throw Error("Expected evidence directory and Arcos variant");
const ref = variant === "Codex";
const base = path.resolve(root, ref ? "Codex/Arcos" : "Companion/Arcos-" + variant + "/jogar");
const out = path.resolve(root, "Arcos-voos-" + variant);
await mkdir(out, {recursive:true});
const scriptHash = createHash("sha256").update(await readFile(path.join(base,ref?"flight.js":"game.js"))).digest("hex");
const dirs = ["Up","Down","Left","Right"];
const flights = { up:["Up"], center:[], left:["Left"], right:["Right"], down:["Down"],
  topLeft:["Up","Left"], topRight:["Up","Right"], bottomLeft:["Down","Left"], bottomRight:["Down","Right"],
  pilot:[], touch:[], coast2:[], coast3:[] };
// Optional paced touch probes, outside the original 13-flight baseline.
// Artificial latency budgets, not estimates of human reaction time.
const pacing = { paced:{reaction:420, interval:210}, delayed:{reaction:750, interval:320} };
// Optional boundary probes. Intentionally miss one gate per sector, or
// two in the last sector after a perfect start. Check the actual score too.
const boundaries = ["oneMissEach","twoMissLast"];
const browser = await chromium.launch({channel:"chrome", headless:true, chromiumSandbox:true, args:["--mute-audio"]});
async function fly(name, initial) {
  const pace = pacing[name];
  const boundary = boundaries.includes(name);
  const touch = name === "touch" || !!pace;
  const viewport = touch ? {width:390,height:844} : {width:960,height:540};
  const record = {variant,scriptHash,browser:browser.version(),name,viewport,errors:[],stages:[],actions:[]};
  if (pace) Object.assign(record, {pace, targets:[]});
  if (boundary) record.gates = [];
  const p = await browser.newPage({offline:true,hasTouch:true,viewport});
  p.on("pageerror", e=>record.errors.push(e.message));
  const shot = label => p.screenshot({path:path.join(out,name+"-"+label+".png")});
  const panel = p.locator(ref?"#overlay":"#panel");
  const radar = ref?"#map":"#grid";
  const command = async dir=>{
    if(touch) {
      const code = ref ? ["w","s","a","d"][dirs.indexOf(dir)] : dir.toLowerCase();
      await p.locator('[data-dir="'+code+'"]').tap({timeout:1400});
    } else await p.keyboard.press("Arrow"+dir);
    record.actions.push(dir);
  };
  try {
    await p.goto(pathToFileURL(path.join(base,"index.html")).href);
    await panel.waitFor({timeout:10000});
    await p.waitForTimeout(650);
    if(touch) await p.tap(ref?"#go":"#primary");
    else await p.keyboard.press("Enter");
    await p.locator(radar).waitFor({timeout:4000});
    const start = Date.now();
    for(const dir of initial) await command(dir);
    const observe = async () => p.evaluate(ref=>{
      const visible = el=>!!el?.getClientRects().length;
      const q = sel=>document.querySelector(sel);
      const cells = Array.from(q(ref?"#map":"#grid").children);
      // The smaller label may be a live count of hits. Read the stage name itself.
      const sector = q("#sector");
      return {end:visible(q(ref?"#overlay":"#panel")),sector:visible(sector)?sector.innerText.split(" · ")[0]:"",
        pilot: cells.findIndex(c=>visible(c)&&(ref?c.innerText==="▲":c.classList.contains("pilot"))),
        goal: cells.findIndex(c=>visible(c)&&c.classList.contains(ref?"goal":"target"))};
    },ref);
    let current, nextInput;
    const follow = boundary || !!pace || ["pilot","touch","coast2","coast3"].includes(name);
    while(Date.now()-start<90000) {
      const v=await observe();
      if(v.end) break;
      if(!v.sector || v.pilot<0 || v.goal<0) throw Error("Radar or stage missing");
      if(pace && (!current || current.goal!==v.goal || current.sector!==v.sector)) {
        const seen = Date.now()-start;
        current = {sector:v.sector,goal:v.goal,from:v.pilot,seen,taps:[]};
        record.targets.push(current);
        nextInput = seen + pace.reaction;
      }
      if(boundary) {
        const last=record.gates.at(-1);
        if(!last || last.goal!==v.goal || last.sector!==v.sector) {
          const index=last?.sector===v.sector ? last.index+1 : 1;
          const miss=name==="oneMissEach" ? index===2 :
            record.stages.length===3 && (index===2 || index===3);
          record.gates.push({sector:v.sector,index,goal:v.goal,miss,
            aim:miss ? (v.goal===7 ? 1 : 7) : v.goal});
        }
        v.goal=record.gates.at(-1).aim;
      }
      if(!record.stages.includes(v.sector)) {
        record.stages.push(v.sector);
        if(!pace && (follow || name==="up")) await shot("stage"+record.stages.length);
      }
      if(!follow && record.position===undefined) {
        const expected=4+initial.reduce((i,d)=>i+[-3,3,-1,1][dirs.indexOf(d)],0);
        record.position=v.pilot;
        if(expected!==v.pilot) throw Error("Starting lane mismatch");
      }
      if(pace) {
        const elapsed = Date.now()-start;
        if(v.pilot===v.goal) current.aligned ??= elapsed;
        else if(elapsed>=nextInput) {
          // Re-read the radar before every tap so a missed gate cannot
          // leave a queue of inputs aimed at the previous target.
          const dx=v.goal%3-v.pilot%3, dy=Math.floor(v.goal/3)-Math.floor(v.pilot/3);
          await command(dx ? (dx>0?"Right":"Left") : (dy>0?"Down":"Up"));
          const completed=Date.now()-start;
          current.taps.push({dir:record.actions.at(-1),elapsed,completed});
          nextInput=completed+pace.interval;
        }
        await p.waitForTimeout(25);
        continue;
      }
      if(follow && (!name.startsWith("coast") || record.stages.length<Number(name.at(-1)))) {
        for(const [delta,pos,neg] of [[v.goal%3-v.pilot%3,"Right","Left"],[Math.floor(v.goal/3)-Math.floor(v.pilot/3),"Down","Up"]])
          for(let j=0;j<Math.abs(delta);j++) await command(delta>0?pos:neg);
      }
      await p.waitForTimeout(follow?145:400);
    }
    record.elapsedMs=Date.now()-start;
    if(!(await panel.isVisible())) throw Error("No terminal state");
    record.text=await panel.innerText();
    await shot("end");
    record.result = ref ? (/Céu\s+livre/i.test(record.text)?"win":/Rota perdida|Fim de voo/i.test(record.text)?"loss":"unknown")
      : await panel.evaluate(el=>el.classList.contains("mode-win")?"win":(el.classList.contains("mode-lose")||el.classList.contains("mode-missed"))?"loss":"unknown");
    record.pass=record.result===((pace || ["pilot","touch"].includes(name))?"win":"loss") &&
      (!follow || record.stages.length===(name==="coast2"?2:3));
    if(boundary) {
      const counts=record.stages.map(s=>record.gates.filter(g=>g.sector===s).length);
      const course=ref ? [4,5,6] : [3,4,5];
      const clear=name==="oneMissEach";
      // The reference awards 100/200/300 per gate in sectors 1/2/3.
      const expected=ref ? (clear ? /2600 pontos.*3\/3/ : /4 de 5 arcos/) :
        (clear ? /9\/12 acertos.*Casco 3\/3/ : /3 de 4 acertos[\s\S]*10\/12 acertos.*Casco 3\/3/);
      record.pass=record.result===(clear?"win":"loss") && expected.test(record.text) &&
        counts.length===3 && counts.every((n,i)=>n===course[i]);
    }
  } catch(e) {
    record.errors.push(e.message.slice(0,300));
    await shot("error").catch(()=>{});
  } finally {await p.close();}
  record.pass = Boolean(record.pass && !record.errors.length);
  await writeFile(path.join(out,name+".json"),JSON.stringify(record,null,2)+"\n");
  console.log(name,record.result,record.stages.length,record.actions.length,record.pass,record.errors);
  if(!record.pass)process.exitCode=1;
}
try {
  for(const name of selected.length?selected:Object.keys(flights)){
    if(!boundaries.includes(name) && !Object.hasOwn(flights,name) && !Object.hasOwn(pacing,name))throw Error("Unknown test");
    await fly(name,flights[name] ?? []);
  }
} finally {await browser.close();}
