// Independent control for the two exported Pulso builds. No application state or game hooks.
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2]);
const folder = edition => path.join(root, "Companion", "Pulso-" + edition, "jogar");
const suite = "data/playtests.json";
const first = folder("B37"), last = folder("B38");
const files = async base => (await readdir(base,{recursive:true,withFileTypes:true}))
  .filter(f=>f.isFile()).map(f=>path.relative(base,path.join(f.parentPath,f.name)).split(path.sep).join("/")).sort();
const names = await files(first);
assert.deepEqual(await files(last),names);
for (const name of names) {
  if (name !== suite) assert.ok((await readFile(path.join(first,name))).equals(await readFile(path.join(last,name))), name);
}
const recipe = async base => JSON.parse(await readFile(path.join(base,suite),"utf8"));
const original = await recipe(first), revised = await recipe(last);
const route = data => data.scenarios.find(s=>s.id==="complete-route").steps;
const prior = route(original), corrected = route(revised);
const extra = [];
let cursor = 0;
for (const step of corrected) {
  const old = prior[cursor];
  if (old && old.action === "expect-text" && old.selector === "#score" && step.value === "1725") {
    assert.equal(old.value,"1575");
    assert.deepEqual(step,{...old,value:"1725"});
    cursor++;
  } else if (old && JSON.stringify(old) === JSON.stringify(step)) {
    cursor++;
  } else {
    assert.equal(step.action,"expect-text");
    extra.push(step);
  }
}
assert.equal(cursor,prior.length);
assert.equal(extra.length,5);
const normalized = structuredClone(revised);
normalized.scenarios.find(s=>s.id==="complete-route").steps = prior;
assert.deepEqual(normalized,original);

// Authored separately from the game's bonus formula and its saved test.
// The second route deliberately stays in the first crystal's lane for one wave.
const positions = [1,3,1,3,3,1,1,3,3];
const perfect = [100,225,375,550,750,975,1225,1475,1725];
const missed = [100,100,200,325,475,650,850,1075,1325];
const result = {unchangedFiles:names.filter(n=>n!==suite),extra,attempts:[],errors:[]};
delete process.env.OPENAI_API_KEY;
const browser = await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true,args:["--mute-audio"]});
try {
  for (const input of ["keyboard","touch","miss"]) {
    const attempt = {input,scores:[],energy:[]};
    result.attempts.push(attempt);
    const page = await browser.newPage({offline:true,hasTouch:true,viewport:{width:1031,height:580}});
    page.setDefaultTimeout(6500);
    page.on("pageerror",e=>result.errors.push(e.message));
    page.on("console",m=>{if(m.type()==="error")result.errors.push(m.text().slice(0,200));});
    try {
      await page.goto(pathToFileURL(path.join(last,"index.html")).href);
      for(let sector=0;sector<3;sector++) {
        if(input==="touch")await page.tap("#primary");
        else await page.click("#primary");
        await page.waitForSelector('#deck[data-mode="play"]');
        let pos=2;
        for(let wave=1;wave<=3;wave++) {
          const i=sector*3+wave-1;
          const goal=input==="miss" && i===1 ? pos : positions[i];
          while(pos!==goal) {
            const right=pos<goal;
            if(input==="touch")await page.tap(right?"#right":"#left");
            else await page.keyboard.press(right?"ArrowRight":"ArrowLeft");
            pos+=right?1:-1;
          }
          const end=sector===2?"win":"clear";
          await page.waitForSelector(wave<3?'#phase[data-wave="'+(wave+1)+'"]':'#deck[data-mode="'+end+'"]');
          const actual=Number(await page.innerText("#score"));
          attempt.scores.push(actual);
          assert.equal(actual,(input==="miss"?missed:perfect)[i],input+" pickup "+(i+1));
          assert.equal(await page.innerText("#life"),"3 / 3");
        }
        attempt.energy.push(await page.innerText("#charge"));
      }
      assert.deepEqual(attempt.energy,[input==="miss"?"2 / 2":"3 / 2","3 / 3","3 / 3"]);
      await page.screenshot({path:path.join(root,"Pulso38-"+input+".png")});
      await page.keyboard.press("r");
      await page.waitForSelector('#deck[data-mode="play"]');
      assert.equal(await page.innerText("#score"),"0000");
      attempt.restarted=true;
      console.log(input,attempt.scores.join(","));
    }finally{await page.close();}
  }
  assert.deepEqual(result.errors,[]);
}finally{
  await browser.close();
  await writeFile(path.join(root,"Pulso-controle38.json"),JSON.stringify(result,null,2));
}
