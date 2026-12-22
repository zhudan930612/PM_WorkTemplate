import test from 'node:test';
import assert from 'node:assert/strict';
import {numberReview, byBatch, batchTag, sprintOptionsFor, sprintLabel, latestSprint, sprintPreference} from './review-numbers.mjs';

test('批次下拉按编号降序，待排期在前，初始基线在末尾',()=>{
  const changes=['Sprint 9','Sprint 196','待排期','Sprint 1000','Sprint 197','Sprint 196',''].map(sprint=>({sprint}));
  const options=sprintOptionsFor(changes,true);
  assert.deepEqual(options.map(sprintLabel),['全部批次','待排期','Sprint 1000','Sprint 197','Sprint 196','Sprint 9','初始基线']);
  assert.equal(options.at(-1),'初始基线 (INIT)');
  assert.deepEqual(sprintOptionsFor(changes.reverse(),true),options);
});
test('已有功能转入初始基线后，只展示一个基线批次并沿用旧编号',()=>{
  const changes=[{changeId:'existing',sprint:'初始基线'}];
  for(const include of [true,false]) assert.deepEqual(sprintOptionsFor(changes,include),['全部批次','初始基线 (INIT)']);
  const data={changes,endType:'cms',routes:[],taskCatalogs:[{sprint:'初始基线',tasks:[{end:'cms',comments:['moved']}]}],
    commentsByModule:{projects:{items:[{id:'moved',changeId:'existing'},{id:'original',changeId:'INIT'}]}},
    numbering:{初始基线:{ids:['original'],locked:false}}};
  assert.deepEqual(numberReview(data).ledger.初始基线.ids,['original','moved']);
});
test('仅对当前规格阶段可见的批次排序',()=>{
  assert.deepEqual(sprintOptionsFor([{sprint:'Sprint 196'}],false),['全部批次','Sprint 196']);
  assert.deepEqual(sprintOptionsFor([{}],false),['全部批次','待排期']);
  assert.deepEqual(sprintOptionsFor([],true),['全部批次','初始基线 (INIT)']);
});

function fixture(){
  return {endType:'手机',routes:[{route:'首页'},{route:'我的'}],
    taskCatalogs:[], changes:['A','B','C','D'].map((changeId,i)=>({changeId,sprint:i<2?'待排期':'Sprint 1'})),
    commentsByModule:{账户:{items:[{id:'a',route:'我的',changeId:'A',number:53},{id:'b',route:'我的',changeId:'B',number:54}]},
      培训:{items:[{id:'a1',route:'首页',changeId:'A',number:50},{id:'c',route:'首页',changeId:'C'},{id:'d',route:'我的',changeId:'D'}]}}};
}
function update(data){
  const {ledger, rows}=numberReview(data);
  data.numbering=ledger;
  return Object.fromEntries(rows.map(row=>[row.item.id,row.indexInRoute]));
}
test('unscheduled changes, batches and ends are independent; old numbers survive',()=>{
  const data=fixture();
  assert.deepEqual(update(data),{a:2,a1:1,b:1,c:1,d:2});
  assert.equal(data.commentsByModule.账户.items[0].number,53);
  assert.equal(byBatch(numberReview(data).rows).length,3);
  assert.equal(batchTag('待排期 · 0005-学习记录'),'0005');
  assert.equal(batchTag('Sprint 196'),'S196');
  assert.equal(numberReview(data).rows.filter(x=>x.item.id==='a')[0].indexInRoute,2);
});
test('first dispatch orders by task then page, locks, reserves deleted and moved numbers',()=>{
  const data=fixture();update(data);
  const tasks=[{end:'其他端',comments:['c']},{end:'手机',comments:['d']},{end:'手机',comments:['c','d']}];
  data.taskCatalogs=[{sprint:'Sprint 1',tasks}];
  assert.equal(update(data).d,1);
  tasks.reverse();
  assert.equal(update(data).c,2);
  data.commentsByModule.培训.items[1].deleted=true;
  data.changes[0].sprint='Sprint 1';
  assert.deepEqual(update(data),{b:1,d:1,a1:3,a:4});
  data.changes[0].sprint='Sprint 2';
  assert.deepEqual(update(data),{b:1,d:1,a1:1,a:2});
  data.changes[1].sprint='Sprint 1';
  assert.equal(update(data).b,5);
  data.changes[0].sprint='Sprint 1';
  assert.equal(update(data).a,4);
  const saved=JSON.stringify(data.numbering);
  update(data);assert.equal(JSON.stringify(data.numbering),saved);
});
test('changing owner or removing an empty pin leaves its old slot reserved',()=>{
  const data=fixture();update(data);
  const rows=data.commentsByModule.培训.items;
  rows.splice(2,1);
  rows[0].changeId='C';
  assert.equal(update(data).a1,3);
  rows.push({id:'late',route:'首页',changeId:'A'});
  assert.equal(update(data).late,3);
  rows.reverse();
  assert.equal(update(data).late,3);
});
test('年度批次也按实际编号倒序，原值可用于筛选',()=>{
  const changes=['2026-S2','2026-S10','2025-S12','待排期','初始基线'].map(sprint=>({sprint}));
  assert.deepEqual(sprintOptionsFor(changes,true).map(sprintLabel),
    ['全部批次','待排期','2026-S10','2026-S2','2025-S12','初始基线']);
});

test('首次和失效回退按可用期号选择，无 Sprint 选全部', () => {
  const options = batches => sprintOptionsFor(batches.map(sprint => ({sprint})), true);
  assert.equal(latestSprint(options(['待排期', '初始基线'])), '全部批次');
  assert.equal(latestSprint(options(['2026-S02', '2026-S10', '2025-S11'])), '2026-S10');
  assert.equal(latestSprint(options(['Sprint 9','Sprint 101','Sprint 10'])), 'Sprint 101');
});

test('链接优先于记忆，手选全部、旧链接和禁用存储可用', t => {
  const values = new Map();
  const url = new URL('https://example.test/demo/index.html?offline=1#home');
  const env = {
    location:url,
    history:{replaceState:(_, title, href) => { url.href = href; }},
    localStorage:{getItem:k=>values.get(k), setItem:(k,v)=>values.set(k,v)}
  };
  for (const [k,v] of Object.entries(env)) {
    const prior=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{configurable:true,value:v});
    t.after(()=>{ if(prior) Object.defineProperty(globalThis,k,prior); else delete globalThis[k]; });
  }
  const options=['全部批次','待排期','Sprint 197','Sprint 196','初始基线 (INIT)'];
  const pref=sprintPreference();
  assert.equal(pref.initial(options),'Sprint 197');
  pref.choose('Sprint 196');
  assert.equal(url.searchParams.get('sprint'),'196');
  assert.equal(url.searchParams.get('offline'),'1');
  assert.equal(url.hash,'#home');
  url.search='?sprint=INIT';
  assert.equal(pref.initial(options),'初始基线 (INIT)');
  url.search='';
  assert.equal(sprintPreference().initial(options),'Sprint 196');
  assert.equal(pref.initial(options.filter(v=>v!=='Sprint 196')),'Sprint 197');
  pref.choose('全部批次');
  url.search='';
  assert.equal(pref.initial(options),'全部批次');
  url.pathname='/another/index.html';
  assert.equal(sprintPreference().initial(options),'Sprint 197');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('disabled')}});
  assert.equal(pref.initial(options),'Sprint 197');
  pref.choose('待排期');
  assert.equal(pref.initial(options),'待排期');
});
