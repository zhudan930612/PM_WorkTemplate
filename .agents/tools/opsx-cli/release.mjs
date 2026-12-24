import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT, listSystems, readChanges, readArchivedChanges, readTextLF, parseFrontmatter,
  listEndDirs,collectModuleComments,sha256Tag } from '../lib/shared.mjs';
import { rules } from './rules.mjs';
import { parseChangeExternalDeps, resolveDepFilePath } from './dependencies.mjs';

const git=(...args)=>execFileSync('git',args,{encoding:'utf8',cwd:REPO_ROOT,maxBuffer:32e6});
const nonempty=x=>typeof x==='string' && x.trim().length>0;
const reviewName='产品验收.json';
export function handoff(sys,ch) {
  const sources=[];
  const pending=[];
  const affected=new Set(ch.meta.影响路由 || []);
  const modules=new Set(ch.meta.影响模块 || []);
  const files=['需求草稿.md','术语与决策.md','变更摘要.md'].map(f=>path.join(ch.folderPath,f))
    .filter(fs.existsSync).map(readTextLF);
  const deps = [...parseChangeExternalDeps(ch.folderPath,ch.changeId).values()];
  const open = deps.filter(d=>d.status==='待回复');
  // 忽略日期和表格排版，答复内容变化时必须复核受影响的用例。
  if (deps.length) files.push(deps);
  for (const dir of listEndDirs(sys)) {
    for (const [module,data] of Object.entries(collectModuleComments(dir))) {
      for (const item of data.items) {
        if (item.deleted || item.changeId!==ch.changeId) continue;
        affected.add(item.route);
        modules.add(module);
        const source=[path.basename(dir),module,item.route,item.id].join(' / ');
        if (item.status!=='confirmed') pending.push(source+' '+item.status);
        else sources.push({来源:source,前置条件:item.target?.when||'',动作:item.title,预期:item.body,权限:item.ruleRefs||[]});
      }
    }
  }
  for (const r of rules(ch)) sources.push({来源:r.module+' / '+r.id,前置条件:r.role,动作:r.rule,预期:r.acceptance});
  if (!sources.length) sources.push({来源:ch.changeId+' / 需求草稿.md',前置条件:'',动作:'',预期:''});
  const tasks=[];
  const dir=path.join(sys,'06_日常事务','版本排期');
  if (fs.existsSync(dir)) for (const name of fs.readdirSync(dir)) {
    const file=path.join(dir,name,'开发任务.json');
    if (!fs.existsSync(file)) continue;
    for (const task of JSON.parse(readTextLF(file)).tasks) {
      if (task.changeId===ch.changeId || task.comments?.some(id=>sources.some(s=>s.来源.endsWith(' / '+id)))) tasks.push(task);
    }
  }
  for (const r of rules(ch)) modules.add(r.module);
  const scope={...ch.meta,影响路由:[...affected],影响模块:[...modules]};
  const fingerprint=sha256Tag(JSON.stringify([ch.changeId,ch.sprint,files,sources,pending,tasks]));
  const draft={单号:ch.changeId,批次:ch.sprint,规则指纹:fingerprint,变更差异:'',回归范围:'',依赖单号:[],
    用例:sources.map(({来源,前置条件,动作,预期})=>({来源,前置条件,动作,预期,结果:'待处理',缺陷:''})),验收人:'',实际上线:false};
  return {draft,sources,pending,tasks,scope,open};
}

function validate(record,id,sprint,stage) {
  const requirePassed = stage !== 'delivery';
  if (record.单号!==id || record.批次!==sprint || !nonempty(record.变更差异) || !nonempty(record.回归范围) ||
    !Array.isArray(record.依赖单号) || !record.依赖单号.every(x=>nonempty(x) && x!==id) ||
    !Array.isArray(record.用例) || !record.用例.length) throw Error(id+' 交付范围、回归范围、依赖或用例不完整');
  for (const c of record.用例) {
    if (![c.来源,c.前置条件,c.动作,c.预期].every(nonempty) || !['通过','未通过','待处理'].includes(c.结果) ||
        (requirePassed && c.结果!=='通过')) throw Error(id+' 验收用例不完整或未通过 '+c.来源);
  }
  if (requirePassed && !nonempty(record.验收人)) throw Error(id+' 未记录人工验收人');
  if (stage==='archive' && record.实际上线!==true) throw Error(id+' 未记录实际上线结论');
}
function checkAcceptance(ch,report,stage) {
  const {draft,sources,pending,open}=report;
  if (open.length) throw Error(ch.changeId+' / '+path.basename(resolveDepFilePath(ch.folderPath))+
    ' 仍有待回复事项，暂停交付 '+open.map(d=>d.depId+' '+d.question).join('、'));
  const file=path.join(ch.folderPath,reviewName);
  if (!fs.existsSync(file)) throw Error(ch.changeId+' 缺少产品验收.json，请用 handoff --init 生成待处理清单');
  const record=JSON.parse(readTextLF(file));
  if (pending.length || !ch.hasSummary || record.规则指纹!==draft.规则指纹) throw Error(ch.changeId+' 存在待确认项或交付依据变化，请重新核对 '+pending.join('、'));
  validate(record,ch.changeId,ch.sprint,stage);
  for (const row of sources) if (!record.用例.some(c=>c.来源===row.来源)) throw Error('缺少对应验收用例 '+row.来源);
  return record;
}

export function acceptance(sys,ch,final=true) {
  return checkAcceptance(ch,handoff(sys,ch),final ? 'archive' : 'delivery');
}

// 仅列出已有规则中可回查的原句，未命中时留给评审人判断是否适用。
function reviewLines(sources,pattern) {
  return sources.flatMap(rule=>[rule.动作,rule.预期].join('\n').split('\n')
    .filter(line=>pattern.test(line)).map(line=>({来源:rule.来源,原文:line})));
}

// 仅对照指定系统的可核验发布快照，不把当前规格或同页其他单据当成旧版。
function deliveryScope(sys,report,baseline) {
  const {sources,scope,tasks}=report;
  if (baseline && (typeof baseline!=='string' || !baseline.startsWith('prod-') || !getProductionTags().includes(baseline)))
    throw Error('找不到指定生产标签 '+baseline);
  const prior = baseline ? loadTag(baseline,path.relative(REPO_ROOT,sys).replace(/\\/g,'/') || '.') : null;
  if (baseline && !prior) throw Error('无法核验本系统生产基线 '+baseline);
  const history = prior?.上线.flatMap(row=>row.规则) ?? [];
  const comparisons = sources.map(rule=>{
    const matches = history.filter(old=>old.来源===rule.来源);
    const old = matches.length===1 ? matches[0] : null;
    const status = !prior ? '未指定基线' : !matches.length ? '该批次无同源规则' :
      !old ? '同源规则不唯一' : JSON.stringify(old)===JSON.stringify(rule) ? '一致' : '有变化';
    const [end,module] = rule.来源.split(' / ');
    const file = rule.来源.endsWith(' / 需求草稿.md') ? '需求草稿.md' : '全局规则.json';
    const location = rule.权限 ? '02_现行原型/'+end+'/comments/'+module+'.json' :
      '03_需求变更/'+scope.changeId+'/'+file;
    return {来源:rule.来源,文件:location,对比:status,原规则:old,本次规则:rule};
  });
  return {
    对照批次:baseline || null, 规则差异:comparisons,
    异常分支线索:reviewLines(sources,/失败|拒绝|拦截|异常|重复|超时|无权|禁止|为空|重试|回退/),
    兼容性线索:reviewLines(sources,/历史|兼容|存量|迁移|旧版|旧数据|在途|原有/),
    回归范围:{模块:scope.影响模块,页面:scope.影响路由,
      权限:[...new Set(sources.flatMap(s=>s.权限 || []))],
      任务:tasks.map(t=>({编号:t.id,流程:t.name,端:t.end,入口:t.entry,关联场景:t.scenes || []}))},
  };
}
export function review(sys,ch,flags) {
  const report=handoff(sys,ch);
  const {open}=report;
  const scope=deliveryScope(sys,report,flags.baseline);
  const gaps=[];
  if (!report.tasks.length && report.scope.影响路由.length) gaps.push('有页面但尚未找到关联开发任务，核对开发或仅回归范围');
  if (!report.scope.影响路由.length && !rules(ch).length) gaps.push('未声明全局规则或页面');
  if (report.pending.length || open.length) gaps.push('存在未收敛的规则或答复，暂停交付');
  const sources=['需求草稿.md','变更摘要.md',path.basename(resolveDepFilePath(ch.folderPath)),'术语与决策.md','全局规则.json']
    .filter(name=>fs.existsSync(path.join(ch.folderPath,name))).map(name=>ch.folderName+'/'+name);
  const file=path.join(ch.folderPath,reviewName);
  if (flags.init) fs.writeFileSync(file,JSON.stringify(report.draft,null,2)+'\n',{flag:'wx'});
  if (flags.check || flags.checkRelease) checkAcceptance(ch,report,flags.checkRelease ? 'release' : 'delivery');
  console.log(JSON.stringify({单号:ch.changeId,范围:report.scope,已确认规则:report.sources,待核对:report.pending,待回复:open,需核实:gaps,依据:sources,
    交付范围:scope,开发任务:report.tasks,验收草稿:report.draft,审查提示:['对照原需求核对目标、非目标和新旧差异','逐角色核验权限、失败恢复和并发重复操作','核对历史数据、统计口径、跨端与其他系统影响']},null,2));
}

export function releaseSystem(flags) {
  const systems=listSystems(REPO_ROOT);
  const name=flags.system || (systems.length===1 && systems[0]);
  if (!systems.includes(name)) throw Error('请用 --system 指定一个已登记系统');
  return name;
}
export function productionTag(name,sprint) {
  return 'prod-'+(name==='.'?'root':name)+'-'+sprint;
}
function snapshot(text,id,sprint) {
  const {data}=parseFrontmatter(text);
  const raw=text.split('\n## 4. 产品验收与上线范围\n')[1]?.trim();
  if (data.changeId!==id || data.变更状态!=='已归档' || data.目标Sprint!==sprint || !raw)
    throw Error(id+' 缺少可核对的验收归档，无法建立生产基线');
  const info=JSON.parse(raw);
  validate(info.验收,id,sprint,'archive');
  if (info.指纹!==sha256Tag(JSON.stringify([info.验收,info.规则]))) throw Error(id+' 归档验收指纹不符');
  return info;
}
export function archiveEvidence(sys,ch) {
  const report=handoff(sys,ch);
  const 验收=checkAcceptance(ch,report,'archive');
  const 规则=report.sources;
  return '\n## 4. 产品验收与上线范围\n'+JSON.stringify({验收,规则,指纹:sha256Tag(JSON.stringify([验收,规则]))},null,2)+'\n';
}
export function releasePlan(name,sprint) {
  const sys=path.join(REPO_ROOT,name);
  const archives=readArchivedChanges(sys);
  const targets=archives.filter(ch=>ch.sprint===sprint);
  if (!targets.length) throw Error(name+' '+sprint+' 无对应归档');
  const inFlight=readChanges(sys);
  const deployed=[];
  const required=new Set();
  for (const ch of targets) {
    const file=path.relative(REPO_ROOT,ch.folderPath).replace(/\\/g,'/');
    const text=git('show','HEAD:'+file);
    const {验收}=snapshot(text,ch.changeId,sprint);
    if (deployed.some(x=>x.id===ch.changeId) || inFlight.some(c=>c.changeId===ch.changeId)) throw Error('发布范围重复 '+ch.changeId);
    for (const id of 验收.依赖单号) required.add(id);
    deployed.push({id:ch.changeId,file,hash:sha256Tag(text)});
  }
  const prior=git('tag','--list','prod-*').split('\n').filter(Boolean).map(t=>loadTag(t,name)).filter(Boolean);
  for (const id of required) if (!deployed.some(x=>x.id===id) && !prior.some(x=>x.上线.some(row=>row.id===id)))
    throw Error('依赖尚未发布 '+id);
  return {version:1,系统:name,批次:sprint,上线:deployed,依赖:[...required],
    同批未发布:inFlight.filter(c=>c.sprint===sprint).map(c=>c.changeId),
    其他在途:inFlight.filter(c=>c.sprint!==sprint).map(c=>c.changeId)};
}
function loadTag(tag,name) {
  const raw=git('for-each-ref','--format=%(contents)','refs/tags/'+tag);
  if (!raw.startsWith('OPSX-PROD\n')) return null;
  const data=JSON.parse(raw.slice(10));
  if (data.系统!==name) return null;
  if (data.version!==1 || productionTag(name,data.批次)!==tag || !data.上线?.length) throw Error('生产标签无效 '+tag);
  for (const row of data.上线) {
    const expected=path.posix.join(name,'05_历史归档','已合并变更')+'/';
    if (!row.file.startsWith(expected) || row.file.includes('..')) throw Error('归档路径无效');
    const text=git('show','refs/tags/'+tag+':'+row.file);
    if (sha256Tag(text)!==row.hash) throw Error('归档指纹不符 '+row.file);
    const info=snapshot(text,row.id,data.批次);
    row.变更差异=info.验收.变更差异;
    row.规则=info.规则;
  }
  return data;
}
function getProductionTags() {
  return git('tag','--list','prod-*','--sort=creatordate').trim().split('\n').filter(Boolean);
}
export function showProduction(flags) {
  const name=releaseSystem(flags);
  const tags=getProductionTags();
  if (flags.tag && !tags.includes(flags.tag)) throw Error('找不到指定标签');
  const plans=(flags.tag?[flags.tag]:tags).map(tag=>loadTag(tag,name)).filter(Boolean);
  if (!plans.length) throw Error('无可核验的生产基线，禁止用在途规格推测现网');
  console.log(JSON.stringify(plans,null,2));
}
