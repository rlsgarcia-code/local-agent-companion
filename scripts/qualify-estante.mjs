// B48 · UI-only checks on unchanged exports, independent offline profiles.
import assert from "node:assert/strict";
import {readFile, writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {chromium} from "playwright-core";

const root = process.argv[2];
if (!root) throw Error("Supply an evidence directory");
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({channel:"chrome",chromiumSandbox:true,args:["--mute-audio"]});
const report = {browser:browser.version(), runs:[]};

function reference(p) {
  const fill = (id,value)=>p.fill("#"+id,String(value));
  const row = text=>p.locator("#items article").filter({hasText:text});
  const click = (text, action)=>row(text).getByRole("button",{name:action}).click();
  const check = async()=>p.locator("dialog[open] #err").filter({hasText:/\S/}).waitFor();
  return {
    async ready(){await p.waitForFunction(()=>!document.querySelector("#new").disabled);},
    async add(code,name,n){
      await p.click("#new");
      await fill("code",code);await fill("name",name);await fill("category","Oficina");await fill("n",n);
    },
    async borrow(text,who,n,due){
      await p.click("#tools");await click(text,/Emprestar/);
      await fill("who",who);await fill("n",n);await fill("due",due);
    },
    async give(who,n){
      await p.click("#pending");await click(who,/Devolver/);
      await fill("n",n);
    },
    save:"#save", check,
    cancel:()=>p.click("#cancel"),
    async confirm(){await p.click("#save");await p.locator("dialog[open]").waitFor({state:"detached"});},
    async show(view){await p.click("#"+view);},
    async query(s){await fill("search",s);},
    async person(text){await p.selectOption("#filter",{label:text||"Todas as pessoas"});},
    async late(){await p.selectOption("#overdue","late");},
    async cards(){return Promise.all(["free","loaned","late"].map(async id=>Number(await p.innerText("#"+id))));},
    async snapshot(){return p.locator("#items article").allInnerTexts();},
    settled:()=>p.waitForFunction(()=>!document.querySelector("#dialog").open||document.querySelector("#err").textContent.trim()),
    receipt:()=>p.evaluate(()=>({
      ok:!document.querySelector("#dialog").open && !!document.querySelector("#note").textContent,
      warn:!!document.querySelector("#dialog[open] #err")?.innerText.trim(),
      draft:document.querySelector("#who")?.value
    })),
    export:"#export"
  };
}

function candidate(p){
  const byName = (key,value)=>p.fill('#formFields [name="'+key+'"]',String(value));
  const viewIds = {tools:"estoque",pending:"emprestimos",history:"historico"};
  const show = view=>p.click('[data-view="'+viewIds[view]+'"]');
  const find=(area,who)=>p.locator(area).filter({hasText:who});
  const check = ()=>p.locator("#formError").filter({hasText:/\S/}).waitFor();
  return {
    async ready(){await p.waitForFunction(()=>!document.querySelector("#estoque .hero-main").disabled);},
    async add(code,name,n){
      await p.click("#estoque .hero-main");
      for(const [key,value] of Object.entries({code,name,category:"Oficina",total:n}))await byName(key,value);
    },
    async borrow(text,person,n,due){
      await show("tools");
      await find("#inventoryList tbody tr",text).locator('[data-action=lend]').click();
      for (const [key,value] of Object.entries({person,quantity:n,due}))await byName(key,value);
    },
    async give(who,n){
      await show("pending");
      await find("#pendingList .person-group",who).locator("[data-action=return]").click();
      await byName("quantity",n);
    },
    save:"#save",check,
    cancel:()=>p.click("#cancel"),
    async confirm(){await p.click("#save");await p.locator("#editor[open]").waitFor({state:"detached"});},
    show,
    query:s=>p.fill("#inventoryQuery",s),
    person:s=>p.fill("#pendingPerson",s),
    late:()=>p.selectOption("#pendingStatus","late"),
    async cards(){
      await show("pending");await p.fill("#pendingPerson","");await p.selectOption("#pendingStatus","open");
      // This implementation counts loans in the header, units in each row.
      const free=Number(await p.innerText("#countStock"));
      const info=await p.locator("#pendingList tbody tr").allInnerTexts();
      const left=info.map(text=>Number(/(\d+) de \d+ un\./.exec(text)?.[1]));
      return [free,left.reduce((a,b)=>a+b,0),left.reduce((sum,n,i)=>sum+(/atraso/i.test(info[i])?n:0),0)];
    },
    async snapshot(){
      if(await p.isVisible("#emprestimos")) return p.locator("#pendingList .person-group").allInnerTexts();
      const rows = p.locator("#estoque:not([hidden]) #inventoryList tbody tr,#historico:not([hidden]) #historyList tbody tr");
      return rows.allInnerTexts();
    },
    export:"#export",
    settled:()=>p.waitForFunction(()=>!document.querySelector("#editor").open||document.querySelector("#formError").textContent.trim()),
    receipt:()=>p.evaluate(()=>({
      ok:!document.querySelector("#editor").open && !!document.querySelector("#toast").textContent,
      warn:!!document.querySelector("#editor[open] #formError")?.innerText.trim(),
      draft:document.querySelector('#formFields [name=person]')?.value
    }))
  };
}

async function open(context,name) {
  const p = await context.newPage();
  p.setDefaultTimeout(3600);
  const ui = name==="Codex" ? reference(p) : candidate(p);
  await p.goto(pathToFileURL(resolve(root,name,name==="Codex" ? "Estante" : "Estante-B48","index.html")).href);
  await ui.ready();
  return {p,ui};
}

async function probe(name,scenario,width,trial) {
  const run={name,scenario,width,trial,checks:{},errors:[]};
  report.runs.push(run);
  const c=await browser.newContext({offline:true,locale:"pt-BR",timezoneId:"America/Bahia",viewport:{width,height:812}});
  c.on("page",p=>{
    p.on("pageerror",e=>run.errors.push(e.message.slice(0,150)));
    p.on("dialog",d=>d.accept());
  });
  const verify=(key,ok)=>{run.checks[key]=ok;if(!ok)process.exitCode=1;};
  try{
    const {p,ui:a}=await open(c,name);
    const returning=scenario==="return";
    await a.add("FE-7","Furadeira",scenario==="last"?1:5);await a.confirm();
    const past="2020-04-14",future="2035-04-14";
    if(scenario==="abort"){
      await a.borrow("Furadeira","Ana",3,past);
      // Abort the first staged write, after put() and before transaction completion.
      // All submitted data and all attempts to save originate in the application.
      await p.evaluate(()=>{
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(...args){
          IDBObjectStore.prototype.put=put;
          const request=put.apply(this,args);
          this.transaction.abort();
          return request;
        };
      });
      await p.click(a.save);
      await a.settled();
      run.afterAbort=await a.receipt();
      verify("rejected",run.afterAbort.warn && !run.afterAbort.ok && run.afterAbort.draft==="Ana");
      const {ui:observer}=await open(c,name);
      const absent=await observer.cards();
      verify("unchanged",absent.join()==="5,0,0");
      if(!run.afterAbort.warn) return;
      await a.confirm();
      const {ui:reopened}=await open(c,name);
      run.finalCards=await reopened.cards();
      verify("retry",run.finalCards.join()==="2,3,3");
      await reopened.show("history");
      const saved=(await reopened.snapshot()).filter(row=>row.includes("Ana"));
      verify("single-effect",saved.length===1);
    }else if(scenario==="flow"){
      await a.add("FE-7","Duplicada",1);await p.click(a.save);await a.check();await a.cancel();
      verify("duplicate",(await a.snapshot()).length===1);
      await a.add("LI-2","Lixa",2);await a.confirm();
      await a.query("FE-7");verify("by-code",(await a.snapshot()).length===1);
      await a.query("Lixa");verify("by-name",(await a.snapshot()).length===1);await a.query("");
      await a.borrow("Furadeira","Ana",3,past);await a.confirm();
      await a.borrow("Furadeira","Beto",1,future);await a.confirm();
      await a.borrow("Furadeira","Extra",2,future);await p.click(a.save);await a.check();await a.cancel();
      verify("reject-overdraft",JSON.stringify(await a.cards())==="[3,4,3]");
      await a.show("pending");await a.person("Ana");
      const [dl] = await Promise.all([p.waitForEvent("download"),p.click(a.export)]);
      run.csv=await readFile(await dl.path(),"utf8");
      verify("csv",/Ana/.test(run.csv)&&/FE-7|Furadeira/.test(run.csv)&&!/Beto/.test(run.csv)&&run.csv.trim().split(/\r?\n/).length===2);
      verify("filter",(await a.snapshot()).length===1);
      await a.show("tools");await a.show("pending");await a.late();
      run.overdue=await a.snapshot();
      verify("late",run.overdue.length===1&&run.overdue[0].includes("Ana"));
      await a.show("tools");await a.give("Ana",1);await a.confirm();
      verify("partial",JSON.stringify(await a.cards())==="[4,3,2]");
      await a.give("Ana",2);await a.confirm();
      await p.reload();await a.ready();
      verify("reopen",JSON.stringify(await a.cards())==="[6,1,0]");
      await a.show("pending");
      const rows=await a.snapshot();
      verify("pending",rows.length===1&&rows[0].includes("Beto"));
      await a.show("history");run.history=await a.snapshot();
      verify("history",run.history.filter(t=>t.includes("Ana")).length===3&&run.history.some(t=>t.includes("Beto")));
      await a.show("tools");
      verify("width",await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await p.screenshot({path:resolve(root,"Estante-"+name+"-"+width+".png"),fullPage:true});
    }else{
      if(returning){await a.borrow("Furadeira","Ana",1,future);await a.confirm();}
      const {ui:b,p:other}=await open(c,name);
      for (const [i,u] of [a,b].entries()) {
        if(returning) await u.give("Ana",1);
        else await u.borrow("Furadeira",i?"Beto":"Ana",1,future);
      }
      const at=await p.evaluate(()=>Date.now()+175);
      const go=(page,u)=>page.evaluate(({at,id})=>new Promise(done=>setTimeout(()=>{
        const start=Date.now();
        document.querySelector(id).click();
        done(start);
      },Math.max(0,at-Date.now()))),{at,id:u.save});
      run.times=await Promise.all([go(p,a),go(other,b)]);
      await Promise.all([a,b].map(u=>u.settled()));
      run.receipts=await Promise.all([a,b].map(u=>u.receipt()));
      const {p:third,ui:r}=await open(c,name);
      await third.reload();await r.ready();await r.show("pending");run.cards=await r.cards();run.rows=await r.snapshot();
      const actual=run.rows.join(" ");
      if (returning) {
        verify("acknowledged", run.receipts.filter(t=>t.ok).length===1 && run.receipts.filter(t=>t.warn).length===1);
        verify("quantity", run.rows.length===0 && run.cards.join()==="5,0,0");
        await r.show("history");
        run.history=await r.snapshot();
        const records=run.history.filter(t=>t.includes("Ana"));
        verify("once",records.length===2 && records.some(t=>t.includes("Devolução")) && records.some(t=>t.includes("Saída")));
        return;
      }
      const expected=scenario==="last"?1:2;
      verify("acknowledged",run.receipts.filter(t=>t.ok).length===expected && run.receipts.every((t,i)=>t.ok?actual.includes(i?"Beto":"Ana"):t.warn&&t.draft===(i?"Beto":"Ana")));
      verify("quantity",run.rows.length===expected && run.cards.join()===(expected===1?"0,1,0":"3,2,0"));
      await r.show("history");run.history=await r.snapshot();verify("once",run.history.filter(text=>/Ana|Beto/.test(text)).length===expected);
    }
  }catch(e){run.errors.push(e.message.slice(0,260));process.exitCode=1;}
  finally{
    if(run.errors.length)process.exitCode=1;
    await c.close();
    console.log(name,scenario,width,trial,Object.values(run.checks).filter(Boolean).length,run.errors);
  }
}
try{
  for(const name of ["Codex","Companion"]){
    for(const width of [1200,390]) {
      await probe(name,"flow",width,1);
      await probe(name,"abort",width,1);
    }
    for(const scenario of ["distinct","last","return"]) for(let i=1;i<=10;i++)await probe(name,scenario,1200,i);
  }
}finally{
  await browser.close();
  await writeFile(resolve(root,"Estante48.json"),JSON.stringify(report,null,2)+"\n");
}
