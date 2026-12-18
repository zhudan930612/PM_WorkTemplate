import fs from 'node:fs';
import path from 'node:path';
import {readTextLF,writeTextLF,parseFrontmatter,serializeFrontmatter,readChanges,readArchivedChanges} from '../lib/shared.mjs';

function records(sys) {
  const dir=path.join(sys,'04_决策术语','决策记录');
  const map=new Map();
  if (!fs.existsSync(dir)) return map;
  for (const file of fs.readdirSync(dir)) {
    if (!file.startsWith('DEC-') || !file.endsWith('.md')) continue;
    const p=path.join(dir,file);
    const {data,body}=parseFrontmatter(readTextLF(p));
    const id=body.match(/^#\s+(DEC-[\w-]+)(?=[：:\s]|$)/m)?.[1] || file.match(/^(DEC-[^-]+-\d+)(?=[-.])/)?.[1];
    if (!id || !(file.startsWith(id+'-') || file===id+'.md') || map.has(id)) throw Error('决策编号重复或标题不符 '+file);
    map.set(id,{p,data,body});
  }
  return map;
}
export function numbers(sys) {
  const seen=new Map();
  let max=0;
  function add(id,source) {
    const key=id.match(/^(\d{4}(?:-\d{2})?)(?=-|$)/)?.[1];
    if (!key) return;
    max=Math.max(max,Number(key.slice(0,4)));
    if (seen.has(key) && (seen.get(key)!==id || source!=='决策')) throw Error('单号撞号 '+key+' '+seen.get(key)+' / '+id+' ('+source+')');
    seen.set(key,id);
  }
  for (const ch of [...readChanges(sys),...readArchivedChanges(sys)]) add(ch.changeId,'在途或归档');
  const dir=path.join(sys,'05_历史归档','已废弃变更');
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) {
    const p=path.join(dir,f);
    const id=f.endsWith('.md') ? parseFrontmatter(readTextLF(p)).data.changeId : null;
    add(id || f.replace(/^\d{4}-\d\d-\d\d-/,'').replace(/\.md$/,''),'废弃');
  }
  for (const [id,{data}] of records(sys)) {
    const n=id.match(/^DEC-(\d{4})-/)?.[1];
    if (!n) continue;
    max=Math.max(max,Number(n));
    if (data.关联变更?.startsWith(n+'-')) add(data.关联变更,'决策');
    else if (seen.has(n)) throw Error(id+' 归属冲突 '+data.关联变更);
  }
  return String(max+1).padStart(4,'0');
}

export function checkDecisions(sys,ch,decisions,archive=false) {
  const map=records(sys);
  const ids=new Set();
  const links=new Map();
  for (const d of decisions) {
    const id=d.decId;
    const number=ch.changeId.match(/^\d{4}(?:-\d{2}(?=-))?/)?.[0];
    if (ids.has(id) || (number && !id.startsWith('DEC-'+number+'-'))) throw Error(ch.changeId+' 决策归属或编号冲突 '+id);
    ids.add(id);
    const old=map.get(id);
    if (old) {
      const conclusion=old.body.split(/^##\s+2\.\s*拍板结论\s*$/m)[1]?.trim();
      if (old.data.关联变更!==ch.changeId || old.data.状态==='已废止' ||
        !old.body.split('\n').some(line=>line.trim()==='# '+id+'：'+d.decTitle) || conclusion!==d.decConclusion)
        throw Error(ch.changeId+' '+id+' 归属、状态或正文冲突，请新增编号替代。原结论 '+conclusion+'，本次 '+d.decConclusion);
    } else if (archive) throw Error('未同步决策 '+id);
    for (const previous of d.supersedes) {
      const info=map.get(previous)?.data;
      if (id===previous || links.has(previous) || (!info && !ids.has(previous)) ||
          (info && info.状态!=='有效' && !(info.状态==='已被替代' && info.替代决策===id)) ||
          ((archive || old) && info?.替代决策!==id)) throw Error('替代链冲突 '+previous+' → '+id);
      links.set(previous,id);
    }
  }
  for (const id of ch.meta.关联决策||[]) {
    const r=map.get(id);
    if (!r || r.data.关联变更!==ch.changeId || r.data.状态==='已废止') throw Error(ch.changeId+' 摘要关联决策无效 '+id);
  }
  for (const [id,{data}] of map) {
    if (data.状态==='已被替代' && ids.has(data.替代决策) && links.get(id)!==data.替代决策)
      throw Error('遗漏原替代关系 '+id+' → '+data.替代决策);
    if (data.关联变更===ch.changeId && data.状态!=='已废止' && !ids.has(id) && fs.existsSync(path.join(ch.folderPath,'术语与决策.md')))
      throw Error('遗漏既有决策 '+id);
  }
  for (const id of links.keys()) {
    const seen=new Set();
    for (let k=id;k;k=links.get(k)||map.get(k)?.data.替代决策) {
      if (seen.has(k)) throw Error('决策循环替代 '+k);
      seen.add(k);
    }
  }
}
export function rollbackDecisions(sys,ch,ids,apply) {
  const map=records(sys);
  const owned=new Set(ids);
  for (const [id,r] of map) if (r.data.关联变更===ch.changeId) owned.add(id);
  for (const id of owned) {
    if (map.get(id)?.data.关联变更!==ch.changeId) throw Error('回退决策缺失或归属不符 '+id);
  }
  for (const [id,{p,data:original,body}] of map) {
    const data={...original};
    if (owned.has(id)) {
      data.状态='已废止';
      data.替代决策='';
    } else if (data.状态==='已被替代' && owned.has(data.替代决策)) {
      let next=data.替代决策;
      const seen=new Set();
      while (owned.has(next)) {
        if (seen.has(next)) throw Error('替代链循环 '+next);
        seen.add(next);
        next=map.get(next).data.替代决策;
      }
      if (next && (!map.has(next) || map.get(next).data.状态==='已废止')) throw Error('请核对后续替代 '+next);
      console.log(id+' 经 '+[...seen].join(' → ')+(next?' 继续由 '+next+' 替代':' 回退后恢复有效'));
      data.状态=next?'已被替代':'有效';
      data.替代决策=next||'';
    } else continue;
    if (apply) writeTextLF(p,serializeFrontmatter(data)+body);
  }
}

// Atomic directory creation alone does not prevent two distinct names using the same numeric prefix.
export function reserve(sys,title) {
  if (typeof title!=='string' || !/^[\p{L}\p{N}_-]{2,40}$/u.test(title)) throw Error('请填写有效的需求简称');
  const dir=path.join(sys,'03_需求变更');
  const lock=path.join(dir,'.next-id.lock');
  const fd=fs.openSync(lock,'wx');
  try {
    const n=numbers(sys);
    if (n.length>4) throw Error('本系统编号已用完');
    const id=n+'-'+title;
    const folder=path.join(dir,id);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder,'需求草稿.md'),serializeFrontmatter({changeId:id,变更状态:'设计中',目标Sprint:'待排期'})+
      '# '+title+'\n\n## 1. 背景与目标\n\n## 2. 涉及范围与关键规则草稿\n',{flag:'wx'});
    return id;
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}
