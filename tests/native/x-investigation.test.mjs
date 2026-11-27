import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InvestigationAudit, investigateX } from '../../src/providers/grok/investigation.mjs';

const input = { approved:true, maxActions:3, question:'firsthand coding experiences and counterexamples', since:'2026-11-01', until:'2026-12-01' };
const finding = { type:'counterexample', observation:'A fixture developer had to fix a broken test.', url:`https://x.com/example/status/${(BigInt(Date.parse(input.since))-1288834974657n)<<22n}` };
function action(id) {
  return [{type:'tool_call',toolCallId:id,rawInput:{backend:true,variant:'XSearch'}}, {type:'tool_call_update', toolCallId:id, status:'completed', rawOutput:{name:'x_semantic_search',input:JSON.stringify({query:'reports '+id,limit:'5',from_date:input.since,to_date:input.until})}}];
}
const answer = findings => [{type:'text',data:JSON.stringify({findings})},{type:'end',stopReason:'end_turn',total_cost_usd:0.012}];
function audit(events) { const a = new InvestigationAudit(input); events.forEach(e => a.accept(e)); return a.finish(); }
test('one to three audited actions and bounded citation-bearing findings', () => {
  for (let n=1;n<=3;n++) assert.deepEqual(audit([...Array.from({length:n},(_,i)=>action('c'+i)).flat(), ...answer([finding])]),[finding]);
});
test('reject overrun, retry, wrong tool, filters, incomplete turns and bad citations', () => {
  const [start, done] = action('1');
  for (const bad of [[...action('1'),...action('2'),...action('3'),...action('4')], [start,start], [done], [start], [],
    [start,{...done,rawOutput:{...done.rawOutput,name:'x_thread_fetch'}}], [{...start,rawInput:{variant:'Terminal'}}],
    [start,{...done,rawOutput:{...done.rawOutput,input:{query:'x',limit:20}}}], [...action('1'),{type:'new_tool'}]]) {
    assert.throws(()=>audit([...bad,...answer([finding])]));
  }
  for (const findings of [[{...finding,url:'https://x.com/e/status/1'}],[{...finding,url:'https://elsewhere.test/'}], Array(7).fill(finding)])
    assert.throws(()=>audit([...action('1'),...answer(findings)]));
});

test('isolated fake CLI, exclusive claim shared with discovery, durable failure accounting',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'x-investigation-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const budget=join(dir,'budget'), bin=join(dir,'fake');
  const overrides={PI_RESEARCH_ARTIFACT_DIR:dir,PI_RESEARCH_BUDGET_DIR:budget,GROK_X_BIN:bin};
  for(const [k,v] of Object.entries(overrides)) {const old=process.env[k]; t.after(()=> {if(old===undefined) delete process.env[k]; else process.env[k]=old;}); process.env[k]=v;}
  await mkdir(budget);
  const fake=events=>writeFile(bin,'#!/usr/bin/env node\n'+events.map(e=>`console.log(${JSON.stringify(JSON.stringify(e))});`).join('\n'),{mode:0o700});
  await fake([...action('1'),...answer([finding])]);
  for(const params of [{...input,approved:false},{...input,maxActions:4},{...input,since:'2026-02-31'}]) assert.equal((await investigateX(params)).launched,false);
  assert.match((await investigateX(input)).error,/one action only/);
  const single={...input,maxActions:1};
  const [a,b]=await Promise.all([investigateX(single),investigateX(single)]);
  const ok=a.launched?a:b, denied=a.launched?b:a;
  assert.equal(ok.status,'completed'); assert.equal(ok.kind,'evidence'); assert.equal(ok.recordedCompletions,1); assert.equal(ok.reportedCostUsd,0.012);
  assert.equal(denied.recordedStarts,0); assert.match(denied.error,/EEXIST/); assert.equal(denied.reportedCostUsd,null);
  assert.equal((await readFile(join(budget,'grok.claim'),'utf8')).trim(),ok.artifactDir);
  const next=join(dir,'independent-fake-budget'); await mkdir(next); process.env.PI_RESEARCH_BUDGET_DIR=next;
  await fake([...action('1'),...answer([{...finding,url:'bad'}])]);
  const fail=await investigateX(single); assert.equal(fail.status,'failed'); assert.equal(fail.recordedStarts,1); assert.equal(fail.reportedCostUsd,0.012);
  assert.deepEqual(JSON.parse(await readFile(fail.resultPath)),fail); assert.equal((await investigateX(input)).launched,false);
  process.env.PI_RESEARCH_BUDGET_DIR=''; assert.match((await investigateX(input)).error,/Empty PI_RESEARCH/);
});
