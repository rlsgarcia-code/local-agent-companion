// B27. Hold a real Web Lock so both tabs request a write against the same snapshot.
// Check user-visible state after reopening. Never write the application's storage.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const base = process.argv[2];
const version = process.argv[3] ?? "B27";
if (!["B27","B27b","B46"].includes(version)) throw Error("Unknown delivery");
if (!base) throw Error("Supply the local evidence directory with both B27 exports.");
delete process.env.OPENAI_API_KEY;
const latest = version === "B46";
const browser = await chromium.launch({channel:"chrome", chromiumSandbox:true});
const report = {browser:browser.version(), runs:[]};
const date = "2027-02-02";
try {
  for (const ref of [false,true]) {
    const name = ref ? "Codex" : "Companion";
    const inline = !ref && (version === "B27b" || latest);
    const url = pathToFileURL(resolve(base,name,ref ? "Reserva-B27" : "Reserva-"+version,"index.html")).href;
    const lock = ref ? "reserva-dia-v1" : "reserva.coworking.v1";
    const dayField = inline ? "#agenda-date" : "#day";
    const save = ref || inline ? "#save" : "#bookingForm button[type=submit]";
    const who = ref ? "#who" : "#person";
    const alert = ref ? "#err" : latest ? "#form-error" : inline ? "#form-message" : "#editorError";
    const rows = ref ? "article" : inline && !latest ? "#results li" : "#entries li";
    // Separately measure a reload immediately after the click, before any
    // success signal. A missed write here is a risk, not confirmed data loss.
    const immediate = {name, persisted:[],errors:[]};
    (report.immediate ??= []).push(immediate);
    for(let trial=0;trial<5;trial++) {
      const context = await browser.newContext({offline:true,locale:"pt-BR"});
      try {
        const p = await context.newPage();
        p.setDefaultTimeout(3500);
        p.on("pageerror",e=>immediate.errors.push(e.message));
        await p.goto(url);
        const selectDate = async () => { await p.fill(dayField,date);await p.locator(dayField).blur(); };
        await selectDate();
        if (!inline) await p.click("#add");
        await p.fill(who,"Lúcia");
        await p.fill("#start","09:00");
        await p.fill("#end","10:00");
        await p.click(save);
        await p.reload();
        await selectDate();
        immediate.persisted.push((await p.locator(rows).filter({hasText:"Lúcia"}).count())===1);
      } finally { await context.close(); }
    }
    console.log(name,"immediate",immediate.persisted);
    if (immediate.errors.length) process.exitCode=1;
    for (const conflict of [false,true]) {
      const c = await browser.newContext({offline:true,locale:"pt-BR"});
      const run = {name, conflict, errors:[]};
      report.runs.push(run);
      try {
        const tabs = [await c.newPage(),await c.newPage()];
        const [a,b] = tabs;
        const day = async p => {await p.fill(dayField,date);await p.locator(dayField).blur();};
        for (const p of tabs) {
          p.on("pageerror", e => run.errors.push(e.message));
          p.setDefaultTimeout(3500);
          await p.goto(url);
          await day(p);
        }
        const prepare = async (p,text,start,end) => {
          if (!inline) await p.click("#add");
          await p.fill(who,text);
          await p.fill("#start",start);
          await p.fill("#end",end);
        };
        await prepare(a,"Ana","09:00","10:00");
        await prepare(b,"Beto",conflict ? "09:30" : "10:00","11:00");
        await a.evaluate(name => new Promise(resolve => {
          navigator.locks.request(name, () => new Promise(release => {
            window.releaseTestLock = release;
            resolve();
          })).catch(e => { throw e; });
        }),lock);
        try {
          for (const [i,p] of tabs.entries()) {
            await p.click(save);
            await a.waitForFunction(async ({lock,n}) =>
              (await navigator.locks.query()).pending.filter(x=>x.name===lock).length === n,
              {lock,n:i+1});
          }
          run.queued = 2;
          run.editableDuringCommit = await b.locator(who).isEditable();
        } finally { await a.evaluate(()=>window.releaseTestLock()); }
        await a.waitForFunction(async name =>
          !(await navigator.locks.query()).held.some(x=>x.name===name) &&
          !(await navigator.locks.query()).pending.some(x=>x.name===name),lock);
        if (inline) await b.waitForFunction(()=>!document.querySelector("#save").disabled);
        else await b.waitForFunction(({who,alert})=>!document.querySelector(who).closest("dialog").open ||
          document.querySelector(alert).textContent.length, {who,alert});
        run.writerViews = await Promise.all(tabs.map(p=>p.locator(rows).allTextContents()));
        run.alert = await b.isVisible(alert) ? await b.innerText(alert) : "";
        const reopen = async () => {await a.reload();await day(a);return a.locator(rows).allTextContents();};
        run.initial = await reopen();
        assert.ok(run.initial.some(text=>text.includes("Ana")));
        if (conflict) assert.equal(run.initial.length,1);
        if (run.initial.length === 1) {
          assert.ok(run.alert.trim() && await b.isVisible(who), "silent loss of a write");
          assert.equal(await b.inputValue(who),"Beto");
          await b.reload();await day(b);
          await prepare(b,"Beto",conflict ? "09:30" : "10:00","11:00");
          await b.click(save);
          if (conflict) await b.locator(alert).filter({hasText:/\S/}).waitFor();
          else if (inline) await b.locator(rows).filter({hasText:"Beto"}).waitFor();
          else await b.locator(who).waitFor({state:"hidden"});
        }
        run.recovered = await reopen();
        assert.equal(run.recovered.length,conflict ? 1 : 2);
        assert.ok(run.recovered.some(text=>text.includes("Ana")));
        assert.equal(run.recovered.some(text=>text.includes("Beto")),!conflict);
      } catch(e) { run.errors.push(e.message.slice(0,300)); }
      finally { await c.close(); }
      if (run.errors.length) process.exitCode=1;
      console.log(name,conflict,run.queued,run.editableDuringCommit,run.initial?.length,run.recovered?.length,run.errors);
    }
  }
} finally {
  await browser.close();
  await writeFile(resolve(base,"Reserva-gravacoes-"+version+".json"),JSON.stringify(report,null,2));
}
