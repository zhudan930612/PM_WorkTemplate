import fs from 'node:fs';
import path from 'node:path';
import { readTextLF, writeTextLF, normalizeLF, isReservedChangeId, computeCommentFingerprint } from '../lib/shared.mjs';

const heading='- **5. 已确认业务规则（来源原型气泡）**：';
export function pageRules(sec,items,allowed) {
  const confirmed=items.filter(c=>!c.deleted && c.status==='confirmed' && c.route===sec.route &&
    (isReservedChangeId(c.changeId) || allowed.has(c.changeId))).sort((a,b)=>a.id.localeCompare(b.id,'en'));
  const start=sec.bodyText.search(/^- \*\*5[.、]\s*/m);
  const intro=(start<0?sec.bodyText:sec.bodyText.slice(0,start)).trimEnd();
  if (start>=0 && /^- \*\*[6-9][.、]/m.test(sec.bodyText.slice(start))) throw Error(sec.route+' 第五段后存在其他内容，请核对');
  const lines=confirmed.map((c,i)=>{
    if (!c.body?.trim() || !/^cmt-[\w-]+$/.test(c.id) || /[\r\n]/.test(c.title)) throw Error('确认内容无效 '+c.id);
    return `  ${i+1}. **${c.title}（\`${c.id}\`）**\n${normalizeLF(c.body).split('\n').map(line=>'     '+line).join('\n')}`;
  });
  const text=[intro,heading,...(lines.length?lines:['  - 无。'])].join('\n').trim();
  const valid=sec.bodyText===text && sec.recordedItems.size===confirmed.length &&
    confirmed.every(i=>sec.recordedItems.get(i.id)===computeCommentFingerprint(i));
  return {confirmed,text,valid};
}

export function rules(ch) {
  const file=path.join(ch.folderPath,'全局规则.json');
  if (!fs.existsSync(file)) return [];
  const rows=JSON.parse(readTextLF(file));
  if (!Array.isArray(rows) || !rows.length) throw Error(file+' 需要非空规则数组');
  const seen=new Set();
  for (const row of rows) {
    if (!['module','id','role','rule','acceptance'].every(k=>typeof row[k]==='string' && row[k].trim() && !/[\r\n|<>]/.test(row[k])) ||
      !/^(PERM|RULE)-[\w-]+$/.test(row.id) || seen.has(row.id) || /[\\/]|^\.+$/.test(row.module))
      throw Error(file+' 缺少模块、唯一编号、角色、规则或验收条件 '+row.id);
    seen.add(row.id);
  }
  return rows;
}
function ruleBlock(ch,r) {
  return `<!-- rule:${ch.changeId}:${r.id} -->\n- \`${r.id}\` · ${r.role}　${r.rule}\n  - 验收条件　${r.acceptance}\n<!-- /rule -->`;
}
export function syncGlobal(sys,ch,mode) {
  const rows=rules(ch);
  const root=path.join(sys,'01_现行规格');
  for (const r of rows) if (!fs.existsSync(path.join(root,r.module,'模块规格.md'))) throw Error('规则模块不存在 '+r.module);
  for (const module of fs.readdirSync(root)) {
    const p=path.join(root,module,'模块规格.md');
    if (!fs.existsSync(p)) continue;
    const text=readTextLF(p), idx=text.indexOf('<!-- AUTO-SYNC:START');
    if (idx<0) continue;
    const prefix='<!-- rule:'+ch.changeId+':';
    const wanted=rows.filter(r=>r.module===module);
    let upper=text.slice(0,idx);
    const old=[...upper.matchAll(/^<!-- rule:[^\n]+ -->\n[\s\S]*?^<!-- \/rule -->\n*/gm)].filter(m=>m[0].startsWith(prefix));
    if (mode==='check') {
      if (old.length!==wanted.length || wanted.some(r=>!old.some(m=>m[0].trim()===ruleBlock(ch,r))))
        throw Error(ch.changeId+' '+module+' 全局规则未入规或内容不符 '+wanted.map(r=>r.id).join(','));
      continue;
    }
    for (const m of old) upper=upper.replace(m[0],'');
    if (mode!=='remove') for (const r of wanted) {
      if (upper.split('\n').some(line=>/^\s*(?:\||-)\s*/.test(line) && line.replace(/^\s*(?:\||-)\s*`?/,'').split(/[`|\s]/)[0]===r.id))
        throw Error(module+' 权限或规则编号重复 '+r.id);
      upper=upper.trimEnd()+'\n\n'+ruleBlock(ch,r)+'\n\n';
    }
    if ((old.length || wanted.length) && mode!=='preview') writeTextLF(p,upper+text.slice(idx));
  }
}
