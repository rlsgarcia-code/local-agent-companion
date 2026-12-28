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
 for(const ref of [false,true]){
  const folder=ref?"Codex/Farol":"Companion/Farol-B51r4/jogar",name=ref?"Codex":"Companion";
  const url=pathToFileURL(path.join(root,folder,"index.html")).href;
  const first=ref?"#start":"#primary";
  for(const [width,height,kind] of [[940,610,"keyboard"],[390,844,"tap"],[320,568,"small"],[568,320,"landscape"],[640,360,"wide"],[1031,580,"full"]]){
    const r={name,width,height,kind,errors:[],actions:[],checks:[]};
    data.runs.push(r);
    const p=await browser.newPage({viewport:{width,height},offline:true,hasTouch:true});
    p.setDefaultTimeout(5000);
    await p.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new DOMException('storage denied','SecurityError')}});Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('storage denied','SecurityError')}})})
    p.on("pageerror",e=>r.errors.push(e.message.slice(0,170)));
    p.on("console",m=>{if(m.type()==="error")r.errors.push(m.text().slice(0,120))});
    const snap=async id=>p.screenshot({path:path.join(root,'Farol51e-'+name+'-'+kind+'-'+id+'.png')});
    const state=async(label)=>{
      const values=await p.evaluate(selectors=>selectors.map(s=>document.querySelector(s)?.innerText??""),ref?["#stage","#score","#hp","#msg","h1"]:["#island","#score","#health","#status","#dialog-title"]);
      const [level,score,lives,msg,title]=values;
      const open=await p.locator(first).isVisible();
      r.checks.push({label,level,score,lives,msg,title:open?title:"play"});
      return r.checks.at(-1);
    };
    const chars='LUDR';
    const tap=async sel=>{
      const a=p.locator(!ref && sel==='#undo' && await p.locator('#rescue').isVisible()?'#rescue':sel);
      await a.waitFor({state:'visible'});
      const box=await a.boundingBox();
      assert.ok(box && box.width>0 && box.height>0,sel);
      const x=box.x+box.width/2,y=box.y+box.height/2;
      assert.ok(x>=0&&x<p.viewportSize().width&&y>=0&&y<p.viewportSize().height,sel+" center outside viewport");
      await p.touchscreen.tap(x,y);
    };
    async function walk(seq){
      for(const key of seq){
        const d=chars.indexOf(key),control=d>=0?(ref?'[data-dir="'+d+'"]':"#"+buttons[d]):{S:first,P:"#pause",Z:"#undo",W:"#wait",X:ref?"#reset":"#restart"}[key];
        if(kind==="keyboard")await p.keyboard.press(d>=0?"Arrow"+buttons[d][0].toUpperCase()+buttons[d].slice(1):{P:"Escape",S:"Enter",Z:"z",W:"Space",X:"r"}[key]);
        else await tap(control);
        r.actions.push(key);
        await p.waitForTimeout(76);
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
      r.bounds=await p.evaluate(()=>[...document.querySelectorAll('button,header,footer,canvas,[role=status],#controls,#hint,#status,#msg')].filter(el=>el.getBoundingClientRect().width&&el.getBoundingClientRect().height).map(n=>{const a=n.getBoundingClientRect();return {id:n.id||n.tagName,top:a.top,bottom:a.bottom,left:a.left,right:a.right,displayed:!!n.offsetWidth}}));
      r.cadence=await p.evaluate(()=>new Promise(resolve=>{
        const frames=[],cb=t=>{frames.push(t);if(frames.length<49)return requestAnimationFrame(cb)
          const deltas=frames.slice(1).map((v,i)=>v-frames[i]).sort((a,b)=>a-b)
          resolve({count:deltas.length,median:deltas[23],p95:deltas[45],max:deltas.at(-1)})}
        requestAnimationFrame(cb)
      }))
      // Replay a rotation during a stateful interaction as well as static openings.
      if(kind==="landscape" && !ref){
        await p.reload();
        await p.setViewportSize({width:390,height:730});
        await p.waitForSelector(first+":enabled");
        await walk("SUP");
        await p.waitForSelector(first);
        await p.setViewportSize({width,height});
        await walk("SZU");
        await p.waitForFunction(()=>document.querySelector("#score").innerText==="100 pts");
        r.rotation=[];
        for (const delay of [0,150,600]){
          await p.waitForTimeout(delay);
          r.rotation.push(await p.evaluate(()=>["#controls","#hint","#status","#mute"].map(sel=>{
            const el=document.querySelector(sel), rect=el.getBoundingClientRect();
            return {sel,bottom:rect.bottom,clip:Math.max(0,rect.bottom-innerHeight),text:el.innerText};
          })));
        }
        await snap("rotate");
      }
      await walk("P");
      await p.waitForSelector(first);
      if(kind!=="tap")await snap("pause");
      await walk("S");
      await p.waitForSelector(first,{state:"hidden"});
      r.resume=true;
      if(["small","landscape","wide","full"].includes(kind))continue;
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
        await walk("D");await state("blocked")
        await walk("Z");await state("undo-empty")
        await walk("U");await state("first-lock");await snap("gate")
        await walk("Z");await state("undo")
        const firstIsland="URRRR",second="URRR",third="WWRRRURDRRRDRURRR"
        await walk(firstIsland);await state("next")
        await walk("URRRR");await state("injury")
        await walk("URRRRURRRR");await state("defeat");await snap("defeat")
        await walk("Z");await state("recovery")
        await walk("X");await state("restart")
        await walk(firstIsland+second+"WWRRR");await state("gate");await snap("third")
        await walk("RR");await state("jam")
        await walk("ZURD");await state("unlock")
        await walk("X"+firstIsland+second+third);await state("end");await snap("finish")
      }
      await walk("S");
      await state("again");
    }catch(e){r.errors.push(e.message.slice(0,178))}
    finally{console.log(name,kind,r.checks.map(c=>[c.label,c.score,c.title]),r.errors);await p.close({runBeforeUnload:false});}
  }
 }
}finally{
 await writeFile(path.join(root,"Farol51e.json"),JSON.stringify(data,null,2));
 await browser.close();
}
// Report broken journeys without treating them as unsupported devices or removing failed runs.
assert.equal(data.runs.length,12);
for (const r of data.runs) {
  assert.deepEqual(r.errors,[],r.name+" "+r.kind);
  assert.ok(r.resume);
  if (!["keyboard","tap"].includes(r.kind)) continue;
  const points=Object.fromEntries(r.checks.map(c=>[c.label,c]));
  assert.equal(points["first-lock"].score,"100 pts");
  assert.equal(points.again.score,"0 pts");
  assert.equal(points.again.title,"play");
  assert.equal((points.end??points.home3).title,"Farol aceso!");
  assert.notEqual(points.injury.lives,points.defeat.lives);
  if(r.name==="Companion"){
    assert.equal(points.undo.score,"0 pts");
    assert.equal(points.recovery.lives,"Vidas: 1/3");
    assert.equal(points.jam.score,points.gate.score);
    assert.notEqual(points.unlock.score,points.jam.score);
  }else{
    assert.equal(points.return.title,"Ilha concluída!");
    assert.equal(points.home2.title,"Ilha concluída!");
    assert.equal(points.retry.lives,"♥♥♥");
  }
}
