import test from 'node:test';
import assert from 'node:assert/strict';
import { codexTurn } from './codex.mjs';

// Exercise the same stdio boundary as the CLI without any account or network.
const script = `
const assert = require('node:assert/strict');
const out = m => console.log(JSON.stringify(m));
const threadId = 'local-test';
const turnId = 'test-turn';
const event = (method, params) => out({method, params:{threadId,turnId,...params}});
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const {id,method,params,result}=JSON.parse(line);
  if (method === 'initialize') out({id,result:{}});
  if (method === 'thread/start' || method === 'thread/resume') {
    assert.equal(params.approvalPolicy,'untrusted');
    assert.equal(params.sandbox,'workspace-write');
    if (method === 'thread/resume') assert.equal(params.threadId,threadId);
    out({id,result:{thread:{id:threadId}}});
  }
  if (method === 'turn/start') {
    assert.equal(params.input[1].type,'localImage');
    assert.equal(params.threadId,threadId);
    out({id,result:{turn:{id:turnId}}});
    event('item/started',{item:{id:'a',type:'agentMessage'}});
    event('item/agentMessage/delta',{itemId:'a',delta:'OK'});
    event('item/completed',{item:{id:'a',type:'agentMessage',text:'OK'}});
    if (params.input[0].text === 'wait') return;
    if (params.input[0].text === 'fail') return event('turn/completed',{turn:{id:turnId,status:'failed',error:{message:'failure'}}});
    out({id:42,method:'item/commandExecution/requestApproval',params:{threadId,turnId,command:'test command'}});
  }
  if (id===42 && result) {
    assert.equal(result.decision,'decline');
    event('item/started',{item:{id:'edit1',type:'fileChange',changes:[{path:'demo.md'}]}});
    out({id:43,method:'item/fileChange/requestApproval',params:{threadId,turnId,itemId:'edit1'}});
  }
  if (id===43 && result) {
    assert.equal(result.decision,'accept');
    event('turn/completed',{turn:{id:turnId,status:'completed'}});
  }
});
`;
const opts = {
  repo: process.cwd(), instructions: 'Test', images: ['test.png'],
  executable: [process.execPath, '-e', script, '--'],
  remember() {}, send() {}, signal: AbortSignal.timeout(10000),
};
test('streams once, resumes a separate thread and passes one-shot decisions', async () => {
  let thread;
  for (let i=0; i<2; i++) {
    const events = [], requests = [];
    await codexTurn({...opts, thread, prompt:'hello', remember: id=>{thread=id;}, send:e=>events.push(e),
      approve:request=>{requests.push(request.detail); return request.detail === 'demo.md';}});
    assert.equal(thread,'local-test');
    assert.deepEqual(requests,['test command','demo.md']);
    assert.deepEqual(events.map(e=>e.type),['turn','text','tool','usage']);
  }
});
test('reports failed turns', async () => {
  await assert.rejects(codexTurn({...opts, prompt:'fail'}), /failure/);
});
test('stop interrupts a pending turn', async () => {
  const controller = new AbortController();
  await assert.rejects(codexTurn({...opts, prompt:'wait', signal:controller.signal,
    send:e=>{if(e.type==='text') controller.abort();}}), /Stopped/);
});
