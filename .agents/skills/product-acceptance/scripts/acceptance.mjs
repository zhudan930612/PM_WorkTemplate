// 从项目主本只读取数。无浏览器操作，不创建或修改产品验收.json。
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import {REPO_ROOT,listSystems,listEndDirs,collectModuleComments,readChanges,readArchivedChanges,readTextLF} from '../../../tools/lib/shared.mjs';

const {values:o}=parseArgs({options:Object.fromEntries(['system','sprint','init','report'].map(k=>[k,{type:'string'}]))});
function check(test,msg){if(!test)throw Error(msg)}
const read=p=>JSON.parse(readTextLF(p));
const hash=o=>createHash('sha256').update(JSON.stringify(o)).digest('hex');
const norm=s=>String(s).trim().replace(/^sprint[\s-]*(?=\d)/i,'').toLowerCase();
const text=s=>typeof s==='string' && !!s.trim();
check(listSystems(REPO_ROOT).includes(o.system)&&text(o.sprint),'请指定已登记的 --system 和 --sprint');
check(!(o.init && o.report),'初始化和输出报告分两次执行');
const root=path.join(REPO_ROOT,o.system),daily=path.join(root,'06_日常事务');
const aps=fs.existsSync(path.join(daily,'01_版本排期'));
const dir=path.join(daily,aps?'01_版本排期':'版本排期');
const files=fs.readdirSync(dir,{withFileTypes:true}).flatMap(d=>d.isDirectory()?[path.join(dir,d.name,'开发任务.json')]:
  /^开发任务_.+\.json$/.test(d.name)?[path.join(dir,d.name)]:[]).filter(fs.existsSync);
const selected=files.map(read).filter(x=>norm(x.sprint)===norm(o.sprint));
check(selected.length===1,'没有唯一匹配的批次，请核对排期与开发任务文件');
const {sprint,tasks}=selected[0];
check(tasks?.length,'本批次没有任务');
const changes=[...readChanges(root),...readArchivedChanges(root)].filter(c=>norm(c.sprint)===norm(sprint));
check(new Set(changes.map(c=>c.changeId)).size===changes.length,"在途与归档单号重复，请先核对");
const ids=new Set(changes.map(c=>c.changeId)), notes=new Map(), gaps=new Set(), used=new Set(), rows=[], items=[], refs=[];
const warn=msg=>gaps.add(msg);
for(const end of listEndDirs(root))for(const [moduleName,mod] of Object.entries(collectModuleComments(end)))for(const c of mod.items){
  if(c.deleted)continue;
  const key=path.basename(end)+'/'+c.id;
  check(!notes.has(key),'同端标注重号 '+key);
  notes.set(key,{...c,module:moduleName});
}
const handoff=fs.existsSync(new URL('../../../tools/opsx-cli/release.mjs',import.meta.url))?
  (await import('../../../tools/opsx-cli/release.mjs')).handoff:null;
const manual=new Map(), globalRules=[];
for(const c of changes){
  const id=c.changeId;
  if(c.mergeStage==='archived'){
    refs.push({单号:id,归档:path.relative(root,c.folderPath)});
    warn(id+' 已归档，按历史证据核对回归范围');
    continue;
  }
  const file=name=>path.join(c.folderPath,name);
  const basis=['需求草稿.md','变更摘要.md','术语与决策.md','待沟通.md','全局规则.json'].filter(n=>fs.existsSync(file(n)));
  refs.push({单号:id,文件:basis,指纹:hash(basis.map(n=>readTextLF(file(n))))});
  if(!c.hasSummary)warn(id+' 尚未入规，单独核对确认范围');
  if(basis.includes('待沟通.md')&&/\|\s*待回复\s*\|/.test(readTextLF(file('待沟通.md'))))warn(id+' 有待回复事项');
  if(basis.includes('全局规则.json'))for(const r of read(file('全局规则.json')))globalRules.push({id,r});
  if(fs.existsSync(file('产品验收.json'))){
    const data=read(file('产品验收.json'));
    if(!handoff || data.单号!==id || data.批次!==sprint || data.规则指纹!==handoff(root,c).draft.规则指纹){
      warn(id+' 人工验收表与当前依据需重新核对');continue;
    }
    manual.set(id,data.用例);
  }
}
function add(task,source,change,pre,act,expected,role=''){
  rows.push({编号:'TC-'+String(rows.length+1).padStart(3,'0'),任务:task,来源:source,单号:change,
    角色:role,前置:pre||'',步骤:act||'',预期:expected||'',执行:[]});
}
const matched=new Set();
function fromRule(task,src,id,pre,act,exp,role=''){
  const cases=(manual.get(id)||[]).filter(x=>x.来源===src);
  if(cases.length)for(const x of cases){matched.add(x);add(task,src,id,x.前置条件,x.动作,x.预期,role)}
  else add(task,src,id,pre,act,exp,role);
}
const seen=new Set();
for(const t of tasks){
  const key=t.end+'/'+t.id;
  check(t.id&&t.end&&t.name&&!seen.has(key),'缺失或重复的开发任务 '+key);seen.add(key);
  items.push({任务:key,名称:t.name,页面:t.page,原型入口:t.entry});
  const start=rows.length;
  for(const id of t.comments||[]){
    const cid=t.end+'/'+id,c=notes.get(cid);used.add(cid);
    if(!c||!ids.has(c.changeId)){warn(key+' 标注缺失、已删除或批次不符 '+id);continue}
    if(c.status!=='confirmed'||!text(c.body)){warn(key+' '+c.changeId+' '+id+' '+c.title+' 待核对 '+c.status);continue}
    const src=[t.end,c.module,c.route,c.id].join(' / ');
    fromRule(key,src,c.changeId,c.target?.when,c.title,c.body,(c.ruleRefs||[]).filter(x=>x.startsWith('PERM-')).join('、'));
  }
  const scenes=[...(t.scenes||[])];
  for(const ref of t.sceneRefs||[]){
    const shared=tasks.find(x=>x.end===t.end && x.id===ref.task);
    const list=(shared?.scenes||[]).filter(x=>x.page===ref.page && (!ref.states?.length||ref.states.includes(x.state)));
    if(!list.length || ref.states?.some(s=>!list.some(x=>x.state===s)))warn(key+' 共享场景缺失 '+ref.task);
    scenes.push(...list);
  }
  if(rows.length===start&&!globalRules.some(x=>x.id===t.changeId)){
    warn(key+' 需核对可验收依据');
    add(key,'待核对 / '+(t.comments||[]).join('、'),t.changeId||'',t.page,t.name,'');
  }
  for(const scene of scenes)add(key,'场景 / '+[scene.page,scene.state,scene.record,scene.label].filter(Boolean).join(' / '),
    t.changeId||'',scene.label,'','');
}
for(const {id,r} of globalRules){
  const related=tasks.filter(t=>t.changeId===id);
  const key=related.length===1?related[0].end+'/'+related[0].id:'全局/'+id;
  fromRule(key,r.module+' / '+r.id,id,'',r.rule,r.acceptance,r.role);
}
for(const [id,list] of manual)for(const c of list)if(!matched.has(c))add('补充/'+id,c.来源,id,c.前置条件,c.动作,c.预期);
for(const [key,c] of notes)if(ids.has(c.changeId)&&!used.has(key))warn(c.changeId+' 未关联本期任务 '+key+' '+c.title);
for(const c of changes)if(!rows.some(x=>x.单号===c.changeId))warn(c.changeId+' 需核对是否有遗漏规则或跨单补充');
const plan={系统:o.system,批次:sprint,依据:refs,开发任务:items,待核对:[...gaps],用例:rows};
const record={...plan,范围指纹:hash(plan),环境:'',范围说明:''};

const run=o.init??o.report;
if(run===undefined){console.log(JSON.stringify(record,null,2));process.exit(0)}
check(/^[\p{L}\p{N}_-]{1,70}$/u.test(run),'记录名只使用文字、数字、下划线或短横线');
const folder=path.join(daily,aps?'09_项目交付':'功能验收测试');
const base=path.join(folder,run),input=base+'_测试记录.json',output=base+'_测试报告.md';
if(o.init){
  check(!fs.existsSync(output),'同名报告已存在，请使用新的记录名');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(input,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  console.log(input);process.exit(0);
}
const log=read(input);
check(log.系统===o.system&&log.批次===sprint,'记录的系统或批次不符');
const warnings=new Set([...log.待核对,...plan.待核对]);
if(log.范围指纹!==record.范围指纹)warnings.add('任务或依据已变化，本报告仅反映旧范围，需对照最新底稿复测');
else for(const row of rows)check(log.用例.some(x=>x.任务===row.任务&&x.来源===row.来源&&x.编号===row.编号),'缺少原始覆盖项 '+row.编号);
const unique=new Set(), bugs=new Map(), detail=[], traces=[], pending=[];
const counts={'通过':0,'未通过':0,'阻塞':0,'未执行':0,'不适用':0};
const titles=new Map(log.开发任务.map(t=>[t.任务,t.名称]));
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('|','&#124;').replace(/\r?\n/g,'<br>');
const line=(...args)=>'| '+args.map(esc).join(' | ')+' |';
for(const c of log.用例){
  const id=c.编号;
  check(text(id)&&!unique.has(id)&&Array.isArray(c.执行),'重复编号或无执行数组 '+id);unique.add(id);
  const task=c.任务+' '+(titles.get(c.任务)||'');
  const latest=c.执行.at(-1);
  const result=latest?.结果??'未执行';
  counts[result]++;
  const open=new Set();
  for(const e of c.执行){
    check(['通过','未通过','阻塞','不适用'].includes(e.结果)&&[e.版本,e.时间,e.实际].every(text),'执行记录不完整 '+id);
    if(['通过','未通过'].includes(e.结果)){
      check(!c.来源.startsWith('待核对 / '),'待核对项不能直接裁定，补充已确认依据另建用例 '+id);
      check([log.环境,c.来源,c.角色,c.前置,c.步骤,c.预期,e.证据].every(text),'缺少环境、角色、步骤、预期或实测证据 '+id);
    }
    if(e.结果==='未通过'){
      check(/^BUG-\d+$/.test(e.BUG)&&text(e.标题)&&['严重','一般','轻微'].includes(e.严重程度),'缺少缺陷编号、标题或等级 '+id);
      check(!bugs.has(e.BUG)||bugs.get(e.BUG).id===id,'BUG 编号已用于其他主用例 '+e.BUG);
      const old=bugs.get(e.BUG);
      bugs.set(e.BUG,{id,task,c,first:old?.first||e,last:e,status:old?'复测未通过':'待修复'});open.add(e.BUG);
    }else if(open.size && ['通过','阻塞'].includes(e.结果) && !e.BUG){
      throw Error('复测必须引用原 BUG '+id);
    }else if(e.BUG){
      check(open.has(e.BUG),'复测必须引用本用例尚未解决的 BUG '+id);
      const bug=bugs.get(e.BUG);
      check(e.结果==='通过'||e.结果==='阻塞','复测结果无效 '+id);
      bug.last=e;bug.status=e.结果==='通过'?'复测通过':'复测阻塞';
      if(e.结果==='通过')open.delete(e.BUG);
    }
    traces.push(line(id,e.版本,e.时间,e.结果,e.实际,e.证据,e.BUG));
  }
  if(open.size&&result==='通过')warnings.add(id+' 仍有未复测通过的缺陷 '+[...open].join('、'));
  if(['未执行','阻塞','未通过'].includes(result))pending.push('- '+esc(id+' '+task+' · '+result+' '+(latest?.实际||c.前置||c.来源)));
  detail.push(line(id,task,c.单号,c.来源,c.角色,c.前置,c.步骤,c.预期,result));
}
const outstanding=[...bugs.values()].filter(x=>x.status!=='复测通过').length;
const summary=Object.entries(counts).map(([k,v])=>k+' '+v).join(' · ');
const body=['---','status: draft','---','','# '+esc(sprint)+' 功能测试报告','',
  '环境 '+esc(log.环境||'未提供')+'　'+esc(log.范围说明),'',summary+' · 未解决 BUG '+outstanding,'',
  '仅记录测试结果。人工验收和上线结论另行确认。','',
  '## 待核对与未完成项','',...[...warnings].map(s=>'- '+esc(s)),...pending,
  ...(!warnings.size&&!pending.length?['无']:[]),'','## BUG 清单','',
  '| 编号 | 开发任务 | 用例 | 等级 | 问题 | 角色与前置 | 复现步骤 | 预期 | 首次实际 | 版本与证据 | 最新结果 |',
  '|---|---|---|---|---|---|---|---|---|---|---|',
  ...[...bugs].map(([id,{task,id:tc,c,first:f,last:l,status}])=>line(id,task,tc,f.严重程度,f.标题,
    [c.角色,c.前置].join(' '),c.步骤,c.预期,f.实际,f.版本+' '+f.证据,status+' '+l.版本+' '+l.证据)),
  '','## 开发任务与原型入口','','| 任务 | 派发名称 | 页面 | 原型入口 |','|---|---|---|---|',
  ...log.开发任务.map(t=>line(t.任务,t.名称,t.页面,t.原型入口)),
  '','## 用例与来源','','| 编号 | 开发任务 | 单号 | 依据 | 角色 | 前置 | 操作 | 预期 | 最新结果 |','|---|---|---|---|---|---|---|---|---|',...detail,
  '','## 执行与复测记录','','| 用例 | 版本 | 时间 | 结果 | 实际表现或原因 | 证据 | BUG |','|---|---|---|---|---|---|---|',...traces,''].join('\n');
fs.writeFileSync(output,body);
console.log(output,summary,'未解决 BUG',outstanding);
