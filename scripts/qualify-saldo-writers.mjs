// Concurrent clicks in two real tabs. No storage hooks or lock substitutions.
import { chromium } from "playwright-core";
import {writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const root = process.argv[2];
if(!root) throw Error("Pass a directory with the original deliveries.");
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({channel:"chrome",chromiumSandbox:true});
const report = {browser:browser.version(), trials:[]};
async function measure(name, trial, staggered) {
  const ref = name==="Codex";
  const url = pathToFileURL(resolve(root,name,ref ? "Saldo" : "Saldo-B47","index.html")).href;
  const context = await browser.newContext({offline:true,locale:"pt-BR"});
  const probe = {name,trial,staggered,errors:[]};
  report.trials.push(probe);
  const save = ref ? "#form .main" : "#save";
  const rows = ref ? "#rows .row" : "#entries .entry";
  const open = async () => {
    const p=await context.newPage();
    p.setDefaultTimeout(3000);
    p.on("pageerror",e=>probe.errors.push(e.message.slice(0,120)));
    await p.goto(url);
    return p;
  };
  try {
    const writers = [await open(),await open()];
    for(const [i,p] of writers.entries()){
      if(ref) await p.click("#add");
      if(ref) await p.fill("#category","Lazer");
      else await p.selectOption("#category","Lazer");
      await p.fill("#description",i ? "Beto":"Ana");
      await p.fill(ref ? "#amount" : "#value","10,00");
      await p.fill("#date","2027-01-08");
      assert.ok(await p.locator(save).isEnabled());
    }
    // Coordinate normal button activations in the browser, without altering application logic.
    const activate = (p, at) => p.evaluate(({save,at}) => new Promise(resolve => {
      const button = document.querySelector(save);
      setTimeout(() => {
        const t = Date.now();
        button.click();
        const status = document.querySelector("#form-status")?.textContent.slice(0,100);
        resolve({t,finish:Date.now(),status,closed:!document.querySelector("#modal[open]")});
      },Math.max(0,at-Date.now()));
    }),{save,at});
    const at = await writers[0].evaluate(()=>Date.now()+210);
    probe.clicks = staggered
      ? [await activate(writers[0],at),await activate(writers[1],0)]
      : await Promise.all(writers.map(p=>activate(p,at)));
    probe.startDeltaMs = Math.abs(probe.clicks[0].t-probe.clicks[1].t);
    const second = await open();
    await second.fill("#month","2027-01");
    await second.locator("#month").blur();
    probe.visible = await second.locator(rows).allInnerTexts();
    await second.reload();
    await second.fill("#month","2027-01");
    await second.locator("#month").blur();
    assert.deepEqual(await second.locator(rows).allInnerTexts(),probe.visible);
    probe.drafts = await Promise.all(writers.map(p=>p.inputValue("#description")));
    probe.both = probe.visible.length===2 && ["Ana","Beto"].every(x=>probe.visible.some(t=>t.includes(x)));
    probe.acknowledged = ref ? probe.clicks.every(r=>r.closed)
      : probe.clicks.every(r=>/salvo/i.test(r.status));
    probe.silentLoss = probe.acknowledged && !probe.both;
    assert.deepEqual(probe.errors,[]);
    assert.ok(probe.visible.length>0);
    if(probe.silentLoss || (!probe.acknowledged && !probe.drafts.some(Boolean))) process.exitCode=1;
    console.log(name,trial,staggered,probe.clicks[1].t-probe.clicks[0].t,probe.acknowledged,probe.both);
  }finally{await context.close();}
}
try {
  for(const staggered of [true,false]) {
    for(let trial=1;trial<=10;trial++) {
      for(const name of ["Companion","Codex"]) await measure(name,trial,staggered);
    }
  }
}finally{
  await browser.close();
  await writeFile(resolve(root,"Saldo-paralelo47.json"),JSON.stringify(report,null,2)+"\n");
}
