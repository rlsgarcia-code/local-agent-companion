// Probe only normal inputs and visible results. Routes differ with the two maps.
import {chromium} from "playwright-core";
import {writeFile} from "node:fs/promises";
import path from "node:path";
import {pathToFileURL} from "node:url";
import assert from "node:assert/strict";
const root=path.resolve(process.argv[2]);
delete process.env.OPENAI_API_KEY;
const browser=await chromium.launch({channel:"chrome",headless:true,chromiumSandbox:true,args:["--mute-audio"]});
const data={version:browser.version(),runs:[]};
const buttons=['left','up','down','right'];
try{
 for(const ref of [true,false]){
  const folder=ref?"Codex/Farol":"Companion/Farol-B40/jogar",name=ref?"Codex":"Companion";
  const url=pathToFileURL(path.join(root,folder,"index.html")).href;
  const first=ref?"#start":"#primary";
  for(const [width,height,kind] of [[940,610,"keyboard"],[390,844,"tap"],[320,568,"small"],[568,320,"landscape"]]){
    const r={name,width,height,kind,errors:[],actions:[],checks:[]};
    data.runs.push(r);
    const p=await browser.newPage({viewport:{width,height},offline:true,hasTouch:true});
    p.setDefaultTimeout(9000);
    p.on("pageerror",e=>r.errors.push(e.message.slice(0,170)));
    p.on("console",m=>{if(m.type()==="error")r.errors.push(m.text().slice(0,120))});
    const snap=async id=>p.screenshot({path:path.join(root,'Farol40-'+name+'-'+kind+'-'+id+'.png')});
    const state=async(label)=>{
      const values=await p.evaluate(selectors=>selectors.map(s=>document.querySelector(s)?.innerText??""),ref?["#stage","#score","#hp","#msg","h1"]:["#chapter","#score","#life","#status","#title"]);
      const [level,score,lives,msg,title]=values;
      r.checks.push({label,level,score,lives,msg,title});
      return r.checks.at(-1);
    };
    const chars='LUDR';
    const tap=async sel=>{
      const a=p.locator(sel);
      await a.waitFor({state:'visible'});
      const box=await a.boundingBox();
      assert.ok(box && box.width>0 && box.height>0,sel);
      const x=box.x+box.width/2,y=box.y+box.height/2;
      assert.ok(x>=0&&x<width&&y>=0&&y<height,sel+" center outside viewport");
      await p.touchscreen.tap(x,y);
    };
    async function walk(seq){
      for(const key of seq){
        const d=chars.indexOf(key),control=d>=0?(ref?'[data-dir="'+d+'"]':"#"+buttons[d]):{S:first,P:"#pause",Z:"#undo",W:"#wait",X:ref?"#reset":"#restart"}[key];
        if(kind==="keyboard")await p.keyboard.press(d>=0?"Arrow"+buttons[d][0].toUpperCase()+buttons[d].slice(1):{P:"Escape",S:"Enter",Z:"z",W:"Space",X:"r"}[key]);
        else await tap(control);
        r.actions.push(key);
        await p.waitForTimeout(45);
      }
    }
    try{
      await p.goto(url);
      await p.waitForSelector(first+":enabled");
      await p.waitForTimeout(440);
      await snap("intro");
      await walk("S");
      await p.waitForSelector(first,{state:"hidden"});
      await p.waitForTimeout(245);
      await snap("play");
      r.layout=await p.evaluate(list=>list.map(sel=>{
        const node=document.querySelector(sel);
        const b=node.getBoundingClientRect();
        return {sel,inside:b.x>=0&&b.y>=0&&b.right<=innerWidth+.01&&b.bottom<=innerHeight+.01,hit:node.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)),w:b.width,h:b.height};
      }),["#pause","#undo",...buttons.map((v,i)=>ref?'[data-dir="'+i+'"]':'#'+v)]);
      // A reachable center does not ensure the player can read the label.
      r.overflow=await p.locator("button:visible").evaluateAll(nodes=>nodes
        .filter(b=>b.scrollWidth>b.clientWidth+1 || b.scrollHeight>b.clientHeight+1)
        .map(b=>({id:b.id,excessX:b.scrollWidth-b.clientWidth,excessY:b.scrollHeight-b.clientHeight})));
      await walk("P");
      await p.waitForSelector(first);
      if(kind!=="tap")await snap("pause");
      await walk("S");
      await p.waitForSelector(first,{state:"hidden"});
      r.resume=true;
      if(["small","landscape"].includes(kind))continue;
      if(ref){
        await walk("UUUUUU");
        await state("blocked");
        await walk("Z");
        await state("undo");
        await walk("LURR");
        await state("first-lock");
        await snap("bridge");
        await walk("URRDRRDDDD");
        await state("star");
        await walk("UUUUULLLLLDDDDD");
        await state("return");
        await walk("S");
        await state("next");
        await walk("LUUUURRRRRDD");
        await state("injury");
        // Undo each move back to the dock. Damage survives undo in this game.
        await walk(("Z".repeat(12)+"LUUUURRRRRDD").repeat(2));
        await state("defeat");
        await walk("S");
        await state("retry");
        const levels=[
          ["LUUUURRRURRD","DDDDRR","LLUUUUULLLLLDDDDDR"],
          ["LUUUURRRURRRDR","DRDDDL","RUUULUULLLLLLLDDDDDR"]
        ];
        for(const [i,[unlock,star,home]] of levels.entries()){
          await walk(unlock);
          await state("gate"+(i+2));
          await walk(star);
          await state("star"+(i+2));
          await walk(home);
          await state("home"+(i+2));
          if(i===0)await walk("S");
        }
        await snap("finish");
      }else{
        await walk("RRR");
        await state("blocked");
        await walk("Z");
        await state("undo");
        await walk("URDRR");
        await state("next");
        await walk("URDRRR");
        await state("gate");
        await snap("gate");
        await walk("UUURRDLD");
        await state("sentry");
        await walk("RRR");
        await state("injury");
        await walk("Z");
        await state("recovery");
        await walk("RRRURRRRURRRR");
        await state("defeat");
        await walk("S");
        await state("retry");
        await walk("UUURRDLDRRWR");
        await state("end");
        await snap("finish");
      }
      await walk("S");
      await state("again");
    }catch(e){r.errors.push(e.message.slice(0,178))}
    finally{console.log(name,kind,r.checks.map(c=>[c.label,c.score,c.title]),r.errors);await p.close({runBeforeUnload:false});}
  }
 }
}finally{
 await writeFile(path.join(root,"Farol40.json"),JSON.stringify(data,null,2));
 await browser.close();
}
for(const run of data.runs){
  assert.deepEqual(run.errors,[]);
  assert.equal(run.resume,true);
  assert.ok(run.layout.every(b=>b.inside&&b.hit));
  if(["small","landscape"].includes(run.kind))continue;
  const point=key=>run.checks.find(c=>c.label===key);
  assert.equal(point("injury").lives,"♥♥♡");
  assert.equal(point("defeat").lives,"♡♡♡");
  assert.equal(point("retry").lives,"♥♥♥");
  assert.equal(point("again").lives,"♥♥♥");
  assert.match(point("again").score,/^0 pts$/i);
  if(run.name==="Codex"){
    assert.match(point("blocked").msg,/preso/);
    assert.match(point("undo").msg,/desfeit/);
    assert.match(point("return").title,/concluída/);
    assert.match(point("home2").title,/concluída/);
    assert.equal(point("star3").score,"1532 pts");
    assert.equal(point("first-lock").score,"100 pts");
    assert.equal(point("star").score,"400 pts");
    assert.equal(point("home3").score,"1642 pts");
    assert.match(point("home3").title,/Farol aceso!/);
  }else{
    assert.match(point("blocked").msg,/bloqueado/);
    assert.match(point("undo").msg,/desfeita/);
    assert.match(point("next").level,/02/);
    assert.match(point("gate").level,/03/);
    assert.match(point("sentry").msg,/Corrente/);
    assert.equal(point("recovery").lives,"♥♥♥");
    assert.equal(point("end").score,"510 PTS");
    assert.equal(point("end").title,"Farol aceso!");
  }
}
