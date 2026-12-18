// Read-only delivery checks. Only --out creates a new, self-contained internal preview.
import fs from 'node:fs';
import path from 'node:path';
import {parseCliFlags, REPO_ROOT, listEndDirs, computeSrcFingerprint, readTextLF, sha256Tag, isPathInside} from '../lib/shared.mjs';
import {buildOfflineDataContent} from '../prototype-compiler/generate-offline-data.mjs';
const {flags}=parseCliFlags(process.argv.slice(2));
const requireThat=(ok,why)=>{if(!ok)throw Error(why)};
requireThat(typeof flags.system==='string' && /^(?:\.|[^./\\:][^/\\:]*)$/.test(flags.system),'请指定 --system 系统目录');
const system=path.resolve(REPO_ROOT,flags.system);
const ends=listEndDirs(system).filter(dir=>fs.existsSync(path.join(dir,'src/routes.ts')));
requireThat(ends.length,'未找到标准原型');
const systems=new Map();
for(const dir of ends){
  const name=path.basename(dir);
  const rebuilt=buildOfflineDataContent(dir);
  requireThat(rebuilt===readTextLF(path.join(dir,'offline-data.js')),name+' 请重新编译离线数据');
  const data=JSON.parse(rebuilt.split('window.__PROTOTYPE_DATA__ = ')[1].trim().replace(/;$/,''));
  const hash=computeSrcFingerprint(dir);
  for(const file of ['app.bundle.js','app.css']){
    const text=readTextLF(path.join(dir,file));
    const i=text.indexOf('\n');
    requireThat(text.slice(0,i)==='/* build:src='+hash+',out='+sha256Tag(text.slice(i+1))+' */',name+' 请重新编译 '+file);
  }
  const comments=new Map();
  for(const file of Object.values(data.commentsByModule)){
    for(const item of file.items){
      requireThat(!comments.has(item.id),name+' 重复标注 '+item.id);
      comments.set(item.id,item);
    }
  }
  systems.set(name,{dir,data,comments});
}
const catalogs=systems.values().next().value.data.taskCatalogs;
const ids=new Set(), batches=new Set();
let scenes=0;
for(const {sprint,tasks} of catalogs){
  requireThat(sprint&&!batches.has(sprint),'排期为空或重复 '+sprint);
  batches.add(sprint);
  for(const task of tasks){
    const key=task.end+'/'+task.id;
    requireThat(task.name && task.page && task.id && !ids.has(key),'任务缺字段或重号 '+key);
    ids.add(key);
    const info=systems.get(task.end);
    requireThat(info,'任务端不存在 '+key);
    const {data,comments}=info;
    const entry=new URL(task.entry,'https://preview.invalid/');
    requireThat(/^index\.html(?:[?#]|$)/.test(task.entry)&&data.routes.some(r=>r.route===entry.hash),key+' 入口不匹配');
    requireThat(entry.searchParams.get('sprint')===sprint,key+' 入口排期不一致');
    requireThat(Array.isArray(task.comments)&&new Set(task.comments).size===task.comments.length,key+' 标注重复或缺少数组');
    for(const id of task.comments){
      const item=comments.get(id);
      requireThat(item && !item.deleted,key+' 无效标注 '+id);
      const change=data.changes.find(c=>c.changeId===item.changeId);
      const batch=item.changeId==='INIT'?'初始基线':change?.sprint;
      requireThat(batch===sprint||batch==='待排期'&&sprint==='待排期 · '+item.changeId,key+' 标注排期不一致 '+id);
    }
    const seen=new Set();
    for(const scene of task.scenes||[]){
      const route=data.routes.find(r=>r.route===scene.page);
      const ref=JSON.stringify([scene.page,scene.state,scene.role,scene.record]);
      requireThat(!seen.has(ref)&&scene.label&&route?.states?.some(s=>s.key===scene.state)&&scene.state!=='default',key+' 无效或重复场景 '+ref);
      seen.add(ref);scenes++;
    }
  }
}
console.log('已检查 '+systems.size+' 端、'+batches.size+' 批次、'+ids.size+' 项任务、'+scenes+' 个独立场景。仍需人工走查。');
if(flags.out){
  const info=systems.get(flags.end);
  requireThat(info && typeof flags.out==='string','只读交付需指定 --end 与 --out 新目录');
  const out=path.resolve(flags.out);
  requireThat(!fs.existsSync(out)&&!isPathInside(system,out),'请在系统目录外指定不存在的新目录');
  const html=readTextLF(path.join(info.dir,'index.html'));
  const runtime=['app.css','offline-data.js','app.bundle.js'];
  requireThat(html.includes('<head>')&&readTextLF(path.join(info.dir,'src/review-shell.tsx')).includes('@review-save'),'只支持标准评审外壳');
  for(const [,url] of html.matchAll(/(?:src|href)=["']([^"']+)["']/gi))
    requireThat(runtime.includes(url.replace(/^\.\//,'')),'需单独核对外部资源 '+url);
  const files=new Map([['index.html',html.replace('<head>','<head>\n    <meta name="review-readonly" content="true">')]]);
  for(const name of runtime)files.set(name,readTextLF(path.join(info.dir,name)));
  const manifest=Object.fromEntries([...files].map(([name,content])=>[name,sha256Tag(content)]));
  fs.mkdirSync(out);
  for(const [name,content] of files)fs.writeFileSync(path.join(out,name),content,{flag:'wx'});
  fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  console.log('内部只读预览含示例数据及评审内容，外发前须另行脱敏与审批。');
}
