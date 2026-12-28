// Compare B27b or B46 with the original B27 reference. Delay admission with a real Web Lock.
// Inspect UI and persisted records without writing either agenda's data.
import {chromium} from "playwright-core";
import {writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";

const base = process.argv[2];
if (!base) throw Error("Supply the local evidence directory containing both B27 exports.");
delete process.env.OPENAI_API_KEY;
const latest = process.argv[3] === "B46";
const browser = await chromium.launch({channel:"chrome",chromiumSandbox:true});
const report = {browser:browser.version(), runs:[]};
const day = "2027-02-02";

async function probe(ref, failure, width) {
  const name = ref ? "Codex" : "Companion";
  const url = pathToFileURL(resolve(base,name,ref ? "Reserva-B27" : latest ? "Reserva-B46" : "Reserva-B27b","index.html")).href;
  const lock = ref ? "reserva-dia-v1" : "reserva.coworking.v1";
  const date = ref ? "#day" : "#agenda-date";
  const who = ref ? "#who" : "#person";
  const rows = ref ? "article" : latest ? "#entries li" : "#results li";
  const result = {name, failure, width, errors:[]};
  report.runs.push(result);
  const c = await browser.newContext({offline:true,locale:"pt-BR",viewport:{width,height:805}});
  try {
    const p = await c.newPage();
    p.on("pageerror",e=>result.errors.push(e.message.slice(0,160)));
    p.setDefaultTimeout(3200);
    const open = async () => {
      await p.goto(url);
      await p.fill(date,day);
      await p.locator(date).blur();
    };
    await open();
    if(ref) await p.click("#add");
    await p.fill(who,"Ana");
    await p.fill("#start","09:00");
    await p.fill("#end","10:00");
    await p.evaluate(({lock,failure}) => new Promise((resolve,reject)=>{
      if(failure){
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key,value) {
          if(key===lock) {
            Storage.prototype.setItem = save;
            throw new DOMException("Transient write failure","QuotaExceededError");
          }
          return save.call(this,key,value);
        };
      }
      navigator.locks.request(lock,()=>new Promise(release=>{
        window.releaseProbeLock = release;
        resolve();
      })).catch(reject);
    }), {lock,failure});
    try {
      await p.click("#save");
      await p.waitForFunction(async lock=>(await navigator.locks.query()).pending.some(r=>r.name===lock),lock);
      result.disabled = await p.locator("#save").isDisabled();
      result.formEditable = await p.locator(who).isEditable();
      result.buttonText = await p.innerText("#save");
      // Keep the B41 live-region metric separate from visible button feedback.
      result.signalled = await p.evaluate(()=>[...document.querySelectorAll('[role=status],[aria-live]')]
        .some(el=>el.getClientRects().length && /salvando|gravando|aguarde|em andamento/i.test(el.innerText)) ||
        !!document.querySelector('[aria-busy=true]'));
      result.visibleProgress = await p.isVisible("#save") && /salvando|gravando|aguarde|em andamento/i.test(result.buttonText);
      if (result.formEditable) {
        await p.fill(who,"Beatriz");
        await p.fill("#start","11:00");
        await p.fill("#end","12:00");
      }
      result.during=await p.inputValue(who);
      assert.equal(await p.locator(rows).count(),0);
      if (latest) {
        assert.equal(result.disabled,true);
        assert.equal(result.formEditable,false);
      }
    } finally { await p.evaluate(()=>window.releaseProbeLock()); }
    const entry=p.locator(rows).filter({hasText:"Ana"});
    if (failure) {
      const warning=ref ? "#err" : latest ? "#form-error" : "#storage-message";
      await p.locator(warning).filter({hasText:/\S/}).waitFor();
      result.warning=await p.innerText(warning);
      result.retryEnabled=await p.isEnabled("#save");
      result.pendingValue=await p.inputValue(who);
      result.savedOnError=await p.locator(rows).count();
      if (latest) {
        assert.equal(result.pendingValue,"Ana");
        assert.equal(result.retryEnabled,true);
      }
      assert.equal(result.savedOnError,0);
      if(result.retryEnabled) await p.click("#save");
    }
    if (!failure || result.retryEnabled) {
      await entry.waitFor();
      result.after=await p.inputValue(who);
      result.draftLost=result.during==="Beatriz" && result.after!=="Beatriz";
    }
    await open();
    const persisted=await p.locator(rows).allTextContents();
    result.persisted=persisted.map(text=>text.slice(0,155));
    assert.equal(persisted.length, !failure||result.retryEnabled ? 1 : 0);
    if (persisted.length) {
      assert.match(persisted[0],/Ana/);
      assert.match(persisted[0],/09:00/);
      assert.match(persisted[0],/10:00/);
      assert.doesNotMatch(persisted[0],/Beatriz/);
    }
    assert.deepEqual(result.errors,[]);
  } catch(e) { result.errors.push(e.message.slice(0,210)); process.exitCode=1; }
  finally {await c.close();}
  console.log(name,width,failure,result.disabled,result.formEditable,result.signalled,result.retryEnabled,result.draftLost,result.errors);
}

try {
  for (const ref of [false,true]) for (const width of [1200,390]) for (const failure of [false,true])
    await probe(ref,failure,width);
} finally {
  await browser.close();
  await writeFile(resolve(base,latest ? "Reserva-pendente46.json" : "Reserva-pendente41.json"), JSON.stringify(report,null,2));
}
