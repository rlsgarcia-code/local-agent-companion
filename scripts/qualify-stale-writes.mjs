// Offline black-box probes of preserved exports. Keep selectors here, outside the agent.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const base = process.argv[2];
if (!base) throw Error("Supply the local evidence directory.");
delete process.env.OPENAI_API_KEY;
const version = process.argv[3];
if (version && !["B46","B47"].includes(version)) throw Error("Unknown delivery");
const latest = version === "B46";
const finance = version === "B47";
const browser = await chromium.launch({channel:"chrome",chromiumSandbox:true,args:["--mute-audio"]});
const report = {browser: browser.version(), runs:[]};
const initial = ["Ana","Beto"];

async function check(app, name, width, scenario) {
  const reference = name === "Codex";
  const agenda = app === "Reserva";
  const directory = agenda
    ? (reference ? "Reserva-B27" : latest ? "Reserva-B46" : "Reserva-B27b")
    : (reference ? "Saldo" : finance ? "Saldo-B47" : "Saldo-B16");
  const url = pathToFileURL(resolve(base,name,directory,"index.html")).href;
  const day = reference ? "#day" : "#agenda-date";
  const who = agenda ? (reference ? "#who" : "#person") : "#description";
  const rows = agenda
    ? (reference ? "article" : latest ? "#entries li" : "#results li")
    : (reference ? "#rows .row" : finance ? "#entries .entry" : "#items li");
  const save = !agenda && reference ? "#modal button.main" : "#save";
  const key = agenda ? (reference ? "reserva-dia-v1" : "reserva.coworking.v1") : (reference ? "saldo-v1" : "saldo.lancamentos.v1");
  const entry = {app,name,width,scenario,errors:[],dialogs:[]};
  report.runs.push(entry);
  const context = await browser.newContext({offline:true,locale:"pt-BR",viewport:{width,height:810}});
  const read = async p => {
    const data = await p.evaluate(key=>JSON.parse(localStorage.getItem(key)||"[]"),key);
    return finance && !reference ? data.entries : data;
  };
  const names = data=>data.map(r=>r.person??r.who??r.description).sort();
  const controls = (p, label) => p.locator(rows).filter({hasText:label});
  const form = async (p,label,index)=>{
    if(reference) await p.click("#add");
    await p.fill(who,label);
    if(agenda){
      await p.fill("#start",["09:00","11:00","14:00"][index]);
      await p.fill("#end",["10:00","12:00","15:00"][index]);
    }else{
      if(reference) await p.fill("#category","Teste");
      else await p.selectOption("#category",{index:1});
      await p.fill(finance && !reference ? "#value" : "#amount","12,34");
    }
  };
  const open = async ()=>{
    const p = await context.newPage();
    p.setDefaultTimeout(3000);
    p.on("pageerror",e=>entry.errors.push(e.message.slice(0,120)));
    p.on("dialog",async d=>{entry.dialogs.push(d.message().slice(0,160));await d.accept();});
    await p.goto(url);
    if(agenda){
      await p.fill(day,"2027-02-02");
      await p.locator(day).blur();
    }
    return p;
  };
  const edit = async (p,original,next)=>{
    await controls(p,original).getByText("Editar",{exact:true}).click();
    await p.fill(who,next);
  };
  try{
    const a = await open();
    for(const [index,label] of initial.entries()){
      await form(a,label,index);
      await a.click(save);
      await controls(a,label).waitFor();
    }
    const b = await open();
    await controls(b,"Beto").waitFor();
    entry.before = await read(a);
    assert.deepEqual(names(entry.before),initial);
    if(scenario==="retry"){
      await form(b,"Caio",2);
      // Only fault injection. All records come from the UI, never from the test.
      await b.evaluate(key=>{
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k,value){
          if(k===key){
            Storage.prototype.setItem = write;
            throw new DOMException("Injected once","QuotaExceededError");
          }
          return write.call(this,k,value);
        };
      },key);
      await b.click(save);
      if(agenda) await b.locator(reference ? "#err" : latest ? "#form-error" : "#storage-message").filter({hasText:/\S/}).waitFor();
      if(!agenda && !reference) await b.locator(finance ? "#form-status" : "#warning").filter({hasText:/\S/}).waitFor();
      if(!agenda && reference) assert.equal(entry.dialogs.length,1);
      entry.draft = await b.inputValue(who);
      entry.afterFailure = await read(b);
      assert.deepEqual(entry.afterFailure,entry.before);
      entry.retry = await b.isEnabled(save);
      if(entry.retry) await b.click(save);
    }else{
      const target = scenario==="same" ? "Ana" : "Beto";
      await edit(b,target,"Bruna");
      if(scenario==="delete"){
        await controls(a,"Beto").getByText("Excluir",{exact:true}).click();
        if(agenda && (reference || latest)) await a.click("#remove");
        if(!agenda && !reference && !finance) await a.click('button[value=remove]');
        await controls(a,"Beto").waitFor({state:"detached"});
      }else{
        await edit(a,"Ana","Alice");
        await a.click(save);
        await controls(a,"Alice").waitFor();
      }
      entry.committed = await read(a);
      assert.deepEqual(names(entry.committed),scenario==="delete"?["Ana"]:["Alice","Beto"]);
      entry.staleDraft = await b.inputValue(who);
      assert.equal(entry.staleDraft,"Bruna");
      await b.click(save);
      if(agenda) await b.waitForFunction(()=>!document.querySelector("#save").disabled);
    }
    if(agenda && reference && scenario==="retry" && entry.retry) await b.locator("#edit").waitFor({state:"hidden"});
    entry.message = await b.locator("#form-status,#err,#form-error,#form-message,#feedback,#warning,#storage-message").allInnerTexts();
    // Use a new tab to check persistence independently of the success indication.
    const c = await open();
    entry.persisted = await read(c);
    const actual = names(entry.persisted);
    assert.deepEqual(actual,await c.locator(rows).evaluateAll(elements=>elements.map(e=>e.querySelector("strong,b").textContent).sort()));
    entry.final = actual;
    if(scenario==="retry"){
      entry.safe = entry.draft==="Caio" && JSON.stringify(actual)===JSON.stringify([...initial,"Caio"])
        && entry.before.every(r=>entry.persisted.some(s=>JSON.stringify(r)===JSON.stringify(s)));
    }else{
      const blocked = JSON.stringify(entry.committed)===JSON.stringify(entry.persisted);
      entry.blocked = blocked;
      entry.hasWarning = await b.locator("#form-status:visible,#err:visible,#form-error:visible,#form-message:visible,#delete-error:visible")
        .filter({hasText:/\S/}).count() > 0;
      entry.safe = blocked ? entry.hasWarning && await b.isVisible(who) && await b.inputValue(who)==="Bruna"
        : scenario==="distinct" && actual.join() === "Alice,Bruna"
          && entry.persisted.some(row=>JSON.stringify(row)===JSON.stringify(entry.committed.find(r=>(r.person??r.who??r.description)==="Alice")));
    }
    if(!version && width===1200 && ["retry","distinct"].includes(scenario)) {
      await b.screenshot({path:resolve(base,[app,name,scenario,width].join("-")+".png")});
    }
  } finally {await context.close();}
  assert.deepEqual(entry.errors,[]);
  assert.equal(typeof entry.safe,"boolean");
  console.log(app,name,width,scenario,entry.final,entry.safe);
}

try{
  const apps = latest ? ["Reserva"] : finance ? ["Saldo"] : ["Reserva","Saldo"];
  for (const app of apps)
    for(const name of ["Companion","Codex"])
      for(const width of [1200,390])
        for(const scenario of ["same","distinct","delete","retry"]) await check(app,name,width,scenario);
}finally{
  await browser.close();
  await writeFile(resolve(base,latest ? "Escritas46.json" : finance ? "Escritas47.json" : "Escritas44.json"),JSON.stringify(report,null,2)+"\n");
}
