// Run against the exported B22 pair only. New deliveries may need new selectors.
import { chromium } from "playwright-core";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const base = process.argv[2];
if (!base) throw Error("Supply a local evidence directory containing both exports.");
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({ channel: "chrome", chromiumSandbox: true, headless: true });
const report = { chrome: browser.version(), results: [] };
const date = "2027-02-02";
try {
  for (const ref of [false, true]) {
    const name = ref ? "Codex" : "Companion";
    const path = ref ? "Codex/Reserva" : "Companion/Reserva-B22";
    const url = pathToFileURL(resolve(base, path, "index.html")).href;
    const r = { name, checks: {}, errors: [] };
    report.results.push(r);
    const check = (key, ok) => { r.checks[key] = !!ok; };
    const c = await browser.newContext({ locale:"pt-BR", offline:true, viewport:{width:1200,height:820}, hasTouch:true });
    await c.route(/^https?:/, route => route.abort());
    const p = await c.newPage();
    p.on("pageerror", err => r.errors.push(err.message));
    p.setDefaultTimeout(2500);
    const sel = (id, other) => ref ? id : other;
    const form = sel("#edit", "#editor"), filter = sel("#filter","#roomFilter"), save = sel("#save","#bookingForm button[type=submit]");
    const remove = sel("#remove","#confirmRemove"), cancel = sel("#cancel","#cancelEdit");
    const rows = p.locator("article"), match = text => rows.filter({hasText:text});
    const day = async (value = date) => { await p.fill("#day",value); await p.locator("#day").blur(); };
    const reload = async () => { await p.reload(); await day(); };
    const field = key => ref ? "#"+key : '[name="'+(key==="who"?"person":key)+'"]';
    const exists = async text => (await match(text).count()) === 1;
    const rowButton = (who,action) => match(who).getByRole("button",{name:new RegExp(action)}).click();
    async function enter(who, room, start, end, d = date) {
      await p.click("#add");
      await p.selectOption(field("room"), room);
      for (const [key,value] of Object.entries({who,start,end,date:d})) await p.fill(field(key),value);
      await p.click(save);
    }
    async function snapshot(w){
      await p.setViewportSize({width:w,height:820});
      await p.waitForTimeout(200);
      check("width-"+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await p.screenshot({path:resolve(base,"Reserva-"+name+"-"+w+".png"),fullPage:true});
    }
    try {
      await p.goto(url); await day();
      await enter("Lúcia","Ipê","09:30","10:30"); await reload();
      check("create-reload",await exists("Lúcia"));
      for (const [start,end] of [["10:00","10:00"],["12:00","11:00"],["09:00","10:00"],["09:40","10:15"],["09:00","11:00"]]) {
        await enter("Conflito","Ipê",start,end);
        check("reject-"+start+"-"+end,await p.isVisible(form) && !await exists("Conflito"));
        if (await p.isVisible(form)) await p.click(cancel);
      }
      await enter("Davi","Ipê","10:30","11:15");
      await enter('=1+2; "Mar"',"Mar","09:30","10:40");
      check("adjacent-parallel",await rows.count()===3);
      await enter("Futuro","Ipê","09:30","10:30","2027-02-03");
      check("next-day",await rows.count()===1 && await exists("Futuro"));
      await day();
      r.totals = await Promise.all([sel("#ipe","#ipeTotal"),sel("#mar","#marTotal")].map(id=>p.innerText(id)));
      check("minutes",r.totals.every((s,i)=>s.replace(/\s|min/g,"")===["1h45","1h10"][i]));
      await snapshot(1200); await snapshot(390);
      await p.selectOption(filter,"Mar");
      check("filter",await rows.count()===1 && await exists("=1+2"));
      const [dl] = await Promise.all([p.waitForEvent("download"),p.click(sel("#csv","#export"))]);
      r.csv = await readFile(await dl.path(),"utf8");
      check("export",r.csv.includes("'=1+2; "+'""Mar""')&&!/Futuro|Davi|Lúcia/.test(r.csv)&&r.csv.trim().split(/\r?\n/).length===2);
      await p.selectOption(filter,"Ipê");
      await rowButton("Davi","Editar"); await p.fill(field("start"),"10:15"); await p.click(save);
      check("edit-conflict",await p.isVisible(form));
      await p.fill(field("start"),"10:30"); await p.fill(field("who"),"Dora"); await p.click(save);
      await reload();
      check("edit-reload",await exists("Dora")&&!await exists("Davi")&&await rows.count()===3);
      await p.selectOption(filter,"Ipê"); await rowButton("Dora","Excluir"); await p.click(sel("#keep","#cancelRemove"));
      check("cancel-delete",await exists("Dora"));
      await rowButton("Dora","Excluir"); await p.click(remove); await reload();
      check("delete-reload",!await exists("Dora")&&await exists("Lúcia")&&await exists("=1+2")&&await rows.count()===2);
      await p.evaluate(()=>{ Storage.prototype.setItem = () => { throw new DOMException("No storage","QuotaExceededError"); }; });
      await enter("Falha","Ipê","12:00","13:00");
      r.warning = await p.innerText(sel("#err","#formError"));
      check("storage-error",!!r.warning && await p.isVisible(form) && !await exists("Falha"));
      await reload();
      check("intact",!await exists("Falha")&&await rows.count()===2);
      await day("2027-02-03"); check("other-day-intact",await exists("Futuro"));
      // Additional stress probes beyond the single-user acceptance path.
      await day();
      await rowButton("Lúcia","Excluir");
      await p.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function () {
          Storage.prototype.setItem = original;
          throw new DOMException("No storage","QuotaExceededError");
        };
      });
      await p.click(remove);
      check("retry-in-dialog",await p.isVisible(remove) && await exists("Lúcia") &&
        !!(await p.locator("dialog[open] [role=alert]").first().textContent()));
      if (!await p.isVisible(remove)) await rowButton("Lúcia","Excluir");
      await p.click(remove);
      await reload();
      check("delete-retry",!await exists("Lúcia") && await exists("=1+2"));
      const other = await c.newPage();
      other.setDefaultTimeout(2500);
      other.on("pageerror", err => r.errors.push(err.message));
      await other.goto(url);
      await other.fill("#day",date);
      await other.locator("#day").blur();
      await other.locator("article").filter({hasText:"=1+2"}).getByRole("button",{name:/Editar/}).click();
      await other.fill(field("who"),"Edição");
      await enter("Inclusão","Ipê","15:00","16:00");
      const persisted = page => page.evaluate(() => JSON.stringify(localStorage));
      if (!(await persisted(other)).includes("Inclusão")) throw Error("Storage not shared");
      await other.click(save);
      r.concurrent = { warned: await other.isVisible(form) && !!(await other.innerText(sel("#err","#formError"))) };
      await reload();
      r.concurrent.visible = await rows.allTextContents();
      check("stale-write",await exists("Inclusão") && (await exists("Edição") ||
        (r.concurrent.warned && await exists("=1+2"))));
    } catch(e) { r.errors.push(e.message.slice(0,400)); }
    finally { await c.close(); }
    const failed = Object.keys(r.checks).filter(key=>!r.checks[key]);
    console.log(name, Object.keys(r.checks).length,failed,r.errors);
    if (failed.length || r.errors.length) process.exitCode=1;
  }
} finally {
  await browser.close();
  await writeFile(resolve(base,"Reserva-B22.json"),JSON.stringify(report,null,2));
}
