// Optional, single-end review server. No write endpoint exists on static previews.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {parseCliFlags,REPO_ROOT,listEndDirs} from '../lib/shared.mjs';
const compiler=import('../prototype-compiler/generate-offline-data.mjs');
const {flags}=parseCliFlags(process.argv.slice(2));
if(!flags.system || !flags.end || !/^(?:\.|[^./\\:][^/\\:]*)$/.test(flags.system))throw Error('请指定 --system 系统目录 --end 端目录');
const sys=path.resolve(REPO_ROOT,flags.system);
const dir=listEndDirs(sys).find(d=>path.basename(d)===flags.end);
if(!dir || !fs.existsSync(path.join(dir,'app.bundle.js')))throw Error('请先编译指定端');
for(const name of [sys,path.dirname(dir),dir,path.join(dir,'comments')]){
  if(fs.existsSync(name)&&!fs.lstatSync(name).isDirectory())throw Error('服务目录不能使用链接');
}
const token=randomUUID();
let origin;
function fail(code, message) { throw Object.assign(new Error(message), {code}); }

let readyHash=0;
for(const c of dir.replaceAll('\\','/').toLowerCase())readyHash=(Math.imul(readyHash,31)+c.charCodeAt(0))>>>0;
function atomicWrite(file, contents) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, contents, {flag:'wx'});
    fs.renameSync(tmp,file);
  } finally { fs.rmSync(tmp,{force:true}); }
}
async function saveModule(req, endDir) {
  if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') fail(403,'仅支持本机审阅页保存。');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 524288) fail(413,'标注内容过长。');
    chunks.push(chunk);
  }
  let input;
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400,'标注格式无效。'); }
  const {module: mod, edits} = input || {};
  const {buildOfflineDataContent} = await compiler;
  // Nothing awaits between reading the baseline and replacing the files.
  const source = JSON.parse(buildOfflineDataContent(endDir).split('window.__PROTOTYPE_DATA__ = ')[1].trim().replace(/;$/,''));
  if (typeof mod !== 'string' || !source.routes.some(route => route.module === mod) || !Array.isArray(edits) || !edits.length) fail(400,'模块或编辑内容无效。');
  if (/[\\/:\x00]/.test(mod) || mod.startsWith('.')) fail(400,'模块名无效。');
  const file = path.join(endDir,'comments', mod + '.json');
  const previousText = fs.existsSync(file) ? fs.readFileSync(file,'utf8') : null;
  const data = previousText ? JSON.parse(previousText) : {schemaVersion:1,module:mod,items:[]};
  const items = new Map(data.items.map(it => [it.id,it]));
  const ledgerFile = path.join(endDir,'review-numbering.json');
  const priorLedger = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8') : null;
  const otherIds = new Set(Object.values(source.commentsByModule)
    .filter(group=>group.module!==mod).flatMap(group=>group.items.map(it=>it.id)));
  for (const {id,previous,next} of edits) {
    if (typeof id !== 'string' || !/^cmt-[a-zA-Z0-9_-]+$/.test(id)) fail(400,'标注编号无效。');
    const disk = items.get(id) || null;
    if (isDeepStrictEqual(disk,next)) continue;
    if (!isDeepStrictEqual(disk,previous)) fail(409,'同一条标注已被修改，请保留草稿并核对最新文件。');
    if (next === null) {
      if (!disk || disk.body || disk.basis) fail(400,'已填写的标注只能软删除。');
      items.delete(id); continue;
    }
    if (next.status==='confirmed' && !next.deleted && !String(next.body || '').trim()) fail(400,'确认前请填写正文');
    if (next.id !== id || typeof next.body !== 'string' || typeof next.target?.selector !== 'string' ||
        !source.routes.some(r => r.route === next.route && r.module === mod) ||
        !['confirmed','pending','needs-review','question'].includes(next.status) || (disk?.deleted && !next.deleted)) fail(400,'标注内容或所属页面无效。');
    if (!disk && otherIds.has(id)) fail(409,'标注 ID 已存在，请刷新后重新添加。');
    // Historic numbers are immutable aliases. The server allocates new batch slots under this synchronous save.
    if (disk && next.number !== disk.number) fail(409,'原标注编号不可改写。');
    if (!disk) delete next.number;
    items.set(id,next);
  }
  data.items = [...items.values()];
  data.updatedAt = new Date().toISOString();
  atomicWrite(file,JSON.stringify(data,null,2)+'\n');
  let numbering;
  try {
    const content = buildOfflineDataContent(endDir);
    numbering = JSON.parse(content.split('window.__PROTOTYPE_DATA__ = ')[1].trim().replace(/;$/,'')).numbering;
    atomicWrite(ledgerFile,JSON.stringify(numbering,null,2)+'\n');
    atomicWrite(path.join(endDir,'offline-data.js'),content);
  }
  catch (err) {
    if (priorLedger !== null) atomicWrite(ledgerFile,priorLedger); else if (fs.existsSync(ledgerFile)) fs.unlinkSync(ledgerFile);
    if (previousText === null) fs.unlinkSync(file); else atomicWrite(file,previousText);
    throw err;
  }
  return {...data, numbering};
}
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  try {
    if('http://'+req.headers.host!==origin)fail(403,'地址不匹配');
    const url=new URL(req.url,origin);
    if(url.origin!==origin)fail(403,'仅允许本机访问');
    if(req.method==='GET'&&url.pathname==='/review/ready'){
      // 只传递就绪信号。写入凭据仅供同源页面获取。
      res.removeHeader('X-Frame-Options');
      res.setHeader('Content-Type','text/html; charset=utf-8');
      return res.end('<!doctype html><script>parent.postMessage("review-ready-'+readyHash+'","*")</script>');
    }
    if(req.method==='GET'&&url.pathname==='/review/session'&&req.headers['x-review-session']==='1'){
      if(req.headers['sec-fetch-site']!=='same-origin')fail(403,'仅限同源评审页面');
      return res.end(JSON.stringify({token}));
    }
    if(req.method==='POST'&&url.pathname==='/review/module'){
      if(req.headers['x-review-token']!==token)fail(403,'请从本机评审入口重新打开');
      const result=await saveModule(req,dir);
      return res.end(JSON.stringify(result));
    }
    const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
    const types=new Map([['index.html','text/html'],['app.bundle.js','text/javascript'],['offline-data.js','text/javascript'],['app.css','text/css']]);
    if(req.method!=='GET'||!types.has(name))fail(404,'未找到资源');
    const file=path.join(dir,name);
    if(!fs.lstatSync(file).isFile())fail(403,'资源必须是普通文件');
    let body=fs.readFileSync(file,'utf8');
    if(name==='index.html' && url.searchParams.get('offline')!=='1')
      body=body.replace('</head>','<script>window.__LOCAL_REVIEW__='+JSON.stringify(token)+'</script></head>');
    res.setHeader('Content-Type',types.get(name)+'; charset=utf-8');
    res.end(body);
  }catch(err){
    res.statusCode=Number.isInteger(err.code)?err.code:500;
    res.end(JSON.stringify({error:res.statusCode===500?'保存或读取失败，请检查文件和权限':err.message}));
  }
});
server.listen(Number(flags.port||0),'127.0.0.1',()=>{
  origin='http://127.0.0.1:'+server.address().port;
  console.log(origin+'/index.html');
});
