// Offline acceptance in a new browser profile. All changes use ordinary controls.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const base = process.argv[2];
if (!base) throw Error("Pass the directory of preserved deliveries.");
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({channel:"chrome",chromiumSandbox:true});
const report = {browser:browser.version(), runs:[]};

async function probe(name, width, edit) {
  const ref = name === "Codex";
  const file = resolve(base,name,ref ? "Saldo" : "Saldo-B47","index.html");
  const c = await browser.newContext({offline:true,locale:"pt-BR",viewport:{width,height:824}});
  const run = {name,width,edit,checks:{},errors:[]};
  report.runs.push(run);
  const p = await c.newPage();
  p.on("pageerror",e=>run.errors.push(e.message.slice(0,160)));
  p.on("dialog",d=>d.accept());
  p.setDefaultTimeout(3500);
  const rows = p.locator(ref ? "#rows .row" : "#entries .entry");
  const contains = label => rows.filter({hasText:label});
  const save = ref ? "#form .main" : "#save";
  const description = "#description";
  const value = ref ? "#amount" : "#value";
  const check = (key,ok) => { run.checks[key] = !!ok; };
  const totals = () => Promise.all(["income",ref ? "expenses":"expense","balance"].map(async id =>
    (await p.innerText("#"+id)).replace(/[\sR$]/g,"")));
  async function enter(income, category, text, amount, date="2026-12-13") {
    if (ref) await p.click("#add");
    if (ref) await p.selectOption("#kind",income ? "Receita":"Despesa");
    else await p.selectOption("#type",income ? "income":"expense");
    await p.fill("#date",date);
    if (ref) await p.fill("#category",category);
    else await p.selectOption("#category",category);
    await p.fill(description,text);
    await p.fill(value,amount);
    await p.click(save);
  }
  async function month(m) {
    await p.fill("#month",m);
    await p.locator("#month").blur();
  }
  try {
    await p.goto(pathToFileURL(file).href);
    await enter(true,"Salário","Salário","1250,00");
    await enter(false,"Alimentação","=1+2","10,25");
    await p.reload();
    await month("2026-12");
    run.december = await totals();
    check("persistence",await rows.count()===2 && await contains("Salário").count()===1);
    check("totals",run.december.join("|")==="1.250,00|10,25|1.239,75");
    check("viewport",await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if (edit) await p.screenshot({path:resolve(base,"Saldo-"+name+"-B47-"+width+".png"),fullPage:true});
    await p.selectOption("#filter",{label:"Alimentação"});
    check("filter",await rows.count()===1 && await contains("=1+2").count()===1);
    const [dl] = await Promise.all([p.waitForEvent("download"),p.click(ref ? "#csv" : "#export")]);
    run.csv=await readFile(await dl.path(),"utf8");
    check("export",run.csv.includes("'=1+2") && run.csv.includes("10,25") &&
      run.csv.includes("Alimentação") && !run.csv.includes("Salário") && run.csv.trim().split(/\r?\n/).length===2);
    if (edit) {
      await contains("=1+2").getByRole("button",{name:/Editar/}).click();
      await p.fill(description,"Almoço");
      await p.click(save);
      await contains("Almoço").waitFor();
    } else {
      await contains("=1+2").getByRole("button",{name:/Excluir/}).click();
      // B22: preserve the reload at the click boundary as an extra observation.
      await p.reload();
      await month("2026-12");
      run.immediate = await rows.allInnerTexts();
      check("delete-at-confirmation",await contains("Salário").count()===1 && await contains("=1+2").count()===0);
    }
    await p.reload();
    await month("2026-12");
    run.after = await rows.allInnerTexts();
    check(edit ? "filtered-edit" : "filtered-delete",await rows.count()===(edit?2:1) &&
      await contains("Salário").count()===1 && await contains("=1+2").count()===0 &&
      await contains("Almoço").count()===(edit?1:0));
    if (!edit) {
      await enter(false,"Alimentação","Inválido","0");
      check("zero",await contains("Inválido").count()===0 && await p.isVisible(description));
      if(ref) await p.click("#cancel");
      await enter(true,"Salário","Janeiro","75,22","2027-01-08");
      await month("2027-01");
      run.january=await totals();
      check("year",await rows.count()===1 && await contains("Janeiro").count()===1 &&
        run.january.join("|")==="75,22|0,00|75,22");
    }
  } catch(e) { run.errors.push(e.message.slice(0,240)); }
  finally {await c.close();}
  console.log(name,width,edit,run.checks,run.errors);
  if(run.errors.length || Object.values(run.checks).includes(false)) process.exitCode=1;
}
try {
  for(const name of ["Companion","Codex"]) for(const width of [1200,390])
    for(const edit of [true,false]) await probe(name,width,edit);
  assert.equal(report.runs.length,8);
} finally {
  await browser.close();
  await writeFile(resolve(base,"Saldo-local47.json"),JSON.stringify(report,null,2)+"\n");
}
