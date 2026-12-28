import assert from 'node:assert/strict';
import test from 'node:test';
import {ChatOpenAICompletions} from '@langchain/openai';
import {InferenceBudgetCallback} from '../packages/agent-core/src/inference-budget';
import {InferenceBudgets} from '../packages/agent-service/src/inference-budgets';
import {Store} from '../packages/agent-service/src/store';
import {runSpec,type Registration} from '../packages/contracts/src/index';
import {modelRequestReservation} from '../packages/agent-core/src/inference-request-size';
import {DEFAULT_INFERENCE_TOKEN_RESERVATION} from '../packages/contracts/src/inference-budget';

test('official model start must reserve a large prompt before a request can exceed the fixed-reservation budget',async()=>{
  const reg:Registration={id:'request-size-fixture',product:'companion-vscode',profile:'synthetic',workspace:'',providers:['ollama'],hostTools:[]};
  const store=new Store(':memory:');let wireRequests=0;
  try{
    const session=store.createSession(reg,'Synthetic request reservation'),spec=runSpec.parse({runtime:'standard',mode:'plan',provider:{kind:'ollama',endpoint:'http://127.0.0.1:11434/v1',roles:{executor:'synthetic'}},messages:[{role:'user',content:'No real inference'}],systemPrompt:'Synthetic',tools:[]});
    const run=store.start(reg,session.id,'request-size',spec).run,scopes=[{kind:'namespace' as const}];
    const quota={callsPerBlock:2,tokensPerBlock:200000,maxBlocks:1},meter=new InferenceBudgets(store,{namespace:quota,stage:quota,unknownTokensPerCall:65536});
    const callback=new InferenceBudgetCallback({begin:async(id:string,request?:unknown)=>{
      // Pass through the private sideband. Reflect also allows this regression
      // to run against the older four-argument meter without changing that code.
      if(Reflect.apply(meter.begin,meter,[reg,run.id,id,scopes,request]))throw Error('Synthetic request rejected before provider');
    },finish:(id,usage)=>meter.finish(reg,run.id,id,usage)});
    const model=new ChatOpenAICompletions({model:'synthetic',apiKey:'synthetic-key-never-recorded',maxRetries:0,
      configuration:{baseURL:'http://127.0.0.1:1/v1',fetch:async()=>{wireRequests++;return new Response(JSON.stringify({id:'synthetic',object:'chat.completion',created:1,model:'synthetic',choices:[{index:0,message:{role:'assistant',content:'simulated'},finish_reason:'stop'}],usage:{prompt_tokens:230000,completion_tokens:1,total_tokens:230001}}),{headers:{'content-type':'application/json'}});}}});
    await assert.rejects(model.invoke('Synthetic large input: '+'.abcdefghij'.repeat(30000),{callbacks:[callback]}),/Synthetic request rejected before provider/);
    assert.equal(wireRequests,0);assert.equal(meter.snapshot(reg,scopes).budgets[0]!.calls,0);
    assert.equal((store.db.prepare('SELECT count(*) AS n FROM inference_calls').get() as {n:number}).n,0);
  }finally{store.close();}
});

test('request sizing includes tool/schema bytes and output headroom without retaining content, model configuration or credentials',()=>{
  const messages=[[{role:'user',content:'private input'}]],tools=[{type:'function',function:{name:'fixture',description:'private tool schema',parameters:{type:'object',properties:{}}}}];
  const request={messages,tools,response_format:{type:'json_object'}};
  const base=modelRequestReservation(messages,{invocation_params:{model:'fixture',tools,response_format:request.response_format,api_key:'never-count-this-credential',headers:{authorization:'never-count-this-header'}}});
  assert.equal(base,Buffer.byteLength(JSON.stringify(request))+DEFAULT_INFERENCE_TOKEN_RESERVATION);
  assert.equal(modelRequestReservation(messages,{invocation_params:{model:'fixture',tools,response_format:request.response_format,max_completion_tokens:131072}}),Buffer.byteLength(JSON.stringify(request))+131072);
  assert.equal(modelRequestReservation(messages),undefined,'Models without supported invocation metadata keep the old minimum');
  const cyclic:unknown[]=[];cyclic.push(cyclic);assert.throws(()=>modelRequestReservation(cyclic,{invocation_params:{model:'fixture'}}),/Cannot reserve this model input safely/);
});

test('size-aware shortage grants the exact needed block, releases known usage and preserves larger unknown reservations after recovery',()=>{
  const reg:Registration={id:'size-aware-meter',product:'companion-vscode',profile:'synthetic',workspace:'',providers:['ollama'],hostTools:[]},store=new Store(':memory:');
  try{
    const session=store.createSession(reg,'Size-aware decisions'),spec=runSpec.parse({runtime:'standard',mode:'plan',provider:{kind:'ollama',endpoint:'http://127.0.0.1:11434/v1',roles:{executor:'fixture'}},messages:[{role:'user',content:'Synthetic'}],systemPrompt:'Synthetic',tools:[]});
    const run=store.start(reg,session.id,'meter',spec).run,quota={callsPerBlock:2,tokensPerBlock:1000,maxBlocks:2},meter=new InferenceBudgets(store,{namespace:quota,stage:quota,unknownTokensPerCall:10}),scopes=[{kind:'namespace' as const}];
    assert.equal(meter.begin(reg,run.id,'one',scopes,800),null);meter.finish(reg,run.id,'one',{input:500,output:10});
    assert.equal(meter.snapshot(reg,scopes).budgets[0]!.exhausted,false,'The old floor alone would fit');
    const short=meter.begin(reg,run.id,'two',scopes,800)!;assert.equal(short.budgets[0]!.exhausted,true);assert.equal(short.budgets[0]!.nextReservationTokens,800);assert.equal(short.budgets[0]!.canContinue,true);
    meter.grant(reg,'exact-size-decision',short);meter.grant(reg,'exact-size-decision',short);assert.equal(meter.snapshot(reg,scopes).budgets[0]!.blocks,2);
    assert.equal(meter.begin(reg,run.id,'two',scopes,800),null);assert.equal(meter.begin(reg,run.id,'two',scopes,799),null);
    assert.throws(()=>meter.begin(reg,run.id,'two',scopes,801),/increase its reserved request/);
    meter.recover();const after=meter.snapshot(reg,scopes).budgets[0]!;assert.equal(after.chargedTokens,1310);assert.equal(after.pendingCalls,0);assert.equal(after.unreportedCalls,1);assert.equal(after.reservedTokensPerCall,10);
    assert.equal(meter.begin(reg,run.id,'three',scopes,800)!.budgets[0]!.canContinue,false);
    assert.doesNotMatch(JSON.stringify(store.db.prepare('SELECT value FROM inference_budgets').all()),/nextReservationTokens/,'A single large input never becomes the permanent floor');
    const impossible=meter.begin(reg,run.id,'impossible',scopes,3000)!;assert.equal(impossible.budgets[0]!.canContinue,false);
  }finally{store.close();}
});

test("OpenAI Responses v1 reserves the escaped wire call once while preserving original messages and distinct fields", async () => {
  const { AIMessage, ToolMessage } = await import("@langchain/core/messages");
  const { ChatOpenAIResponses } = await import("@langchain/openai");
  const call = {type:"tool_call" as const, id:"call_a", name:"write", args:{content:'á"\n'.repeat(5000)}};
  const metadata = {output_version:"v1" as const, model_provider:"openai"};
  const message = new AIMessage({content:[call], tool_calls:[call], response_metadata:metadata});
  const messages = [message, new ToolMessage({tool_call_id:"call_a", content:"ok"})];
  const extra = {invocation_params:{model:"synthetic"}};
  const before = JSON.stringify({messages:[messages]});
  const bytes = modelRequestReservation([messages],extra)! - DEFAULT_INFERENCE_TOKEN_RESERVATION;
  assert.ok(bytes < Buffer.byteLength(before));
  let wire = "";
  const model = new ChatOpenAIResponses({model:"synthetic", apiKey:"test", maxRetries:0,
    configuration:{baseURL:"http://127.0.0.1:1/v1",fetch:async(_url, init)=>{
      wire=String(init?.body);
      return new Response(JSON.stringify({id:"resp_1",object:"response",status:"completed",model:"synthetic",
        output:[{type:"message",id:"msg_1",role:"assistant",content:[{type:"output_text",text:"ok",annotations:[]}]}]}),
        {headers:{"content-type":"application/json"}});
    }}});
  await model.invoke(messages);
  const input = JSON.parse(wire).input;
  const calls = input.filter((block:{type:string})=>block.type==="function_call");
  assert.equal(calls.length,1);
  assert.deepEqual(JSON.parse(calls[0].arguments),call.args);
  assert.ok(bytes>=Buffer.byteLength(JSON.stringify(input)));
  assert.equal(JSON.stringify({messages:[messages]}),before);
  const other=new AIMessage({content:[call],tool_calls:[call],response_metadata:{...metadata,model_provider:"other"}});
  for(const item of [other,JSON.parse(JSON.stringify(message))]){
    assert.equal(modelRequestReservation([item],extra),Buffer.byteLength(JSON.stringify({messages:[item]}))+DEFAULT_INFERENCE_TOKEN_RESERVATION);
  }
});

test("plain system mirrors reduce only the admission estimate and preserve standalone SDK fields", async () => {
  const {SystemMessage, HumanMessage} = await import("@langchain/core/messages");
  const text = 'Verifique "tudo" antes de concluir. 🌎\n'.repeat(600);
  const message = new SystemMessage({content:[{type:"text", text}], name:"directions"});
  const wrapped = new SystemMessage({...new SystemMessage({...message})});
  const extra = {invocation_params:{model:"offline",max_output_tokens:80000}};
  const reserve = (entry:unknown) => modelRequestReservation([[entry]],extra)!;
  const raw = (entry:unknown) => Buffer.byteLength(JSON.stringify({messages:[[entry]]}))+80000;
  const before = JSON.stringify(wrapped);
  const projected = reserve(wrapped);
  assert.ok(projected < raw(wrapped) - 2 * Buffer.byteLength(text));
  assert.ok(projected >= raw(message));
  assert.equal(JSON.stringify(wrapped),before);
  for (const item of [
    message, JSON.parse(before), new HumanMessage({...new HumanMessage(text)}),
    new SystemMessage({...message, content:"changed"}),
    new SystemMessage({...message, content:[{type:"text",text:"different"}]}),
    new SystemMessage({...message, name:"changed"}),
    new SystemMessage({...message, additional_kwargs:{role:"developer"}}),
    new SystemMessage(Object.assign({...message}, {lc_kwargs:{...message.lc_kwargs, custom: text}})),
  ]) assert.equal(reserve(item),raw(item));
  const mirror=new SystemMessage({...message});
  const snapshot = {...mirror, lc_kwargs: {...mirror.lc_kwargs,lc_kwargs: {...message.lc_kwargs,content:"another value"}}};
  const changedInner=new SystemMessage(snapshot);
  assert.equal(reserve(changedInner),raw(changedInner));
  const rich = new SystemMessage({content:[{type:"text",text,other:"on the block"}]});
  assert.equal(reserve(new SystemMessage({...rich})),raw(new SystemMessage({...rich})));
  let nested = message;
  for(let i=0;i<10;i++) nested=new SystemMessage({...nested});
  assert.equal(reserve(nested),raw(nested));
});

for (const runtime of ["standard","deep"] as const) {
  test(runtime+" admits a wrapped system message once and covers both official wire inputs", async () => {
    const {SystemMessage} = await import("@langchain/core/messages");
    const {ChatOpenAIResponses} = await import("@langchain/openai");
    const {createAgent,createMiddleware} = await import("langchain");
    const {createDeepAgent} = await import("deepagents");
    for (const api of ["responses","chat"] as const) {
      const section = 'Ação: conferir "pré-requisitos" e preservar os dados.\n'.repeat(570);
      const label = 'Verificar o efeito antes de confirmar.';
      const reservations:number[] = [];
      const bodies:string[] = [];
      const client = {model:"fixture",apiKey:"synthetic",maxRetries:0,streaming:false,
        configuration:{baseURL:"http://127.0.0.1:1/v1",fetch:async(_url:unknown,init?:RequestInit)=>{
          const body=String(init?.body);
          bodies.push(body);
          const output = api === "responses" ?
            {id:"resp_1",object:"response",model:"fixture",status:"completed",output:[{type:"message",id:"msg_1",role:"assistant",content:[{type:"output_text",text:"ok",annotations:[]}]}]} :
            {id:"fixture",object:"chat.completion",model:"fixture",choices:[{index:0,message:{role:"assistant",content:"ok"},finish_reason:"stop"}]};
          return new Response(JSON.stringify(output),{headers:{"content-type":"application/json"}});
        }}};
      const model=api==="responses"?new ChatOpenAIResponses({...client,zdrEnabled:true}):new ChatOpenAICompletions(client);
      const middleware=createMiddleware({name:"Instructions",wrapModelCall:(req,next)=>
        next({...req,systemMessage:req.systemMessage.concat(new SystemMessage(label))})});
      const options={model,tools:[],systemPrompt:section,middleware:[middleware]};
      const graph=runtime==="deep"?createDeepAgent(options):createAgent(options);
      const meter=new InferenceBudgetCallback({begin:async(_id,amount)=>{reservations.push(amount!)},finish:()=>{}});
      await graph.invoke({messages:[{role:"user",content:"Proceed within scope"}]},{callbacks:[meter]});
      assert.equal(reservations.length,1);
      assert.equal(bodies.length,1);
      const request=JSON.parse(bodies[0]!);
      const input=JSON.stringify(request.input??request.messages);
      assert.equal(input.split(JSON.stringify(section).slice(1,-1)).length,2);
      assert.equal(input.split(label).length,2);
      const admitted=reservations[0]!-DEFAULT_INFERENCE_TOKEN_RESERVATION;
      assert.ok(admitted>=Buffer.byteLength(bodies[0]!));
      assert.ok(admitted<Buffer.byteLength(bodies[0]!)+Buffer.byteLength(section));
    }
  });
}


test("a request exactly at the projected boundary can start once, a one-unit shortfall stops before fetch",async()=>{
  const {SystemMessage} = await import("@langchain/core/messages");
  const reg:Registration={id:"wrapped-system-meter",product:"companion-vscode",profile:"synthetic",workspace:"",providers:["ollama"],hostTools:[]};
  const store=new Store(":memory:");
  try {
    const session=store.createSession(reg,"Admission with identical instructions");
    const spec=runSpec.parse({runtime:"standard",mode:"plan",
      provider:{kind:"ollama",endpoint:"http://127.0.0.1:11434/v1",roles:{executor:"fixture"}},
      messages:[{role:"user",content:"test"}],systemPrompt:"fixture",tools:[]});
    const run=store.start(reg,session.id,"wrapped",spec).run;
    const sample=new SystemMessage("Confirm evidence first. ".repeat(800));
    const message=new SystemMessage({...new SystemMessage({...sample})});
    const serialized=JSON.stringify(message);
    let attempts=0,starts=0,reserve=0;
    const model=new ChatOpenAICompletions({model:"fixture",apiKey:"offline",maxRetries:0,
      configuration:{baseURL:"http://127.0.0.1:1/v1",fetch:async()=>{
        attempts++;
        return new Response(JSON.stringify({id:"mock",object:"chat.completion",model:"fixture",
          choices:[{index:0,message:{role:"assistant",content:"ok"},finish_reason:"stop"}]}),
          {headers:{"content-type":"application/json"}});
      }}});
    const scopes=[{kind:"namespace" as const}];
    const capture=new InferenceBudgetCallback({begin:async(_id,amount)=>{reserve=amount!},finish:()=>{}});
    await model.invoke([message],{callbacks:[capture]});
    assert.ok(reserve>DEFAULT_INFERENCE_TOKEN_RESERVATION);
    assert.ok(reserve<Buffer.byteLength(serialized)+DEFAULT_INFERENCE_TOKEN_RESERVATION);
    const quota={callsPerBlock:2,tokensPerBlock:reserve,maxBlocks:1};
    const meter=new InferenceBudgets(store,{namespace:quota,stage:quota,unknownTokensPerCall:DEFAULT_INFERENCE_TOKEN_RESERVATION});
    const callback=new InferenceBudgetCallback({begin:async(id,amount)=>{
      starts++;
      assert.equal(amount,reserve);
      if (meter.begin(reg,run.id,id,scopes,amount)) throw Error("Budget decision required");
    },finish:(id)=>meter.finish(reg,run.id,id,{input:1,output:0})});
    await model.invoke([message],{callbacks:[callback]});
    await assert.rejects(model.invoke([message],{callbacks:[callback]}),/Budget decision required/);
    assert.equal(starts,2);
    assert.equal(attempts,2,"One calibration and one admitted request");
    assert.equal(JSON.stringify(message),serialized);
    const b=meter.snapshot(reg,scopes).budgets[0]!;
    assert.equal(b.calls,1);
    assert.equal(b.chargedTokens,1);
    assert.equal(b.blocks,1);
  }finally{store.close();}
});
