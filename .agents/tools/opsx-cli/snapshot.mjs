import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { REPO_ROOT, TOOLS_DIR, isPathInside } from '../lib/shared.mjs';

const git = (...args) => execFileSync('git', args, { cwd: REPO_ROOT, encoding:'utf8', maxBuffer:64e6 });
const localCLI = path.join(TOOLS_DIR, 'opsx-cli/cli.mjs');
function temporary(work) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'opsx-'));
  try { return work(root); }
  finally { fs.rmSync(root,{recursive:true,force:true}); }
}

// Materialize exactly the index, including partially staged files. Never stash or switch the user's checkout.
export function lintIndex(args) {
  return temporary(root => {
    const index = path.join(root,'index');
    const tree = path.join(root,'tree');
    fs.mkdirSync(tree);
    fs.copyFileSync(git('rev-parse','--path-format=absolute','--git-path','index').trim(), index);
    const env = { ...process.env, GIT_DIR:git('rev-parse','--absolute-git-dir').trim(),
      GIT_WORK_TREE:tree, GIT_INDEX_FILE:index, OPSX_REPO_ROOT:tree, OPSX_INDEX_SNAPSHOT:tree };
    const read = (...a) => execFileSync('git',a,{cwd:tree,env,encoding:'utf8',maxBuffer:64e6});
    if (read('ls-files','-u') || /(?:^|\0)120000 /.test(read('ls-files','-s','-z')))
      throw Error('暂存区含冲突或符号链接，无法安全校验');
    read('checkout-index','--all','--ignore-skip-worktree-bits');
    const cli = path.join(tree,'.agents/tools/opsx-cli/cli.mjs');
    if (fs.existsSync(cli) && fs.existsSync(path.join(TOOLS_DIR,'node_modules'))) {
      fs.symlinkSync(path.join(TOOLS_DIR,'node_modules'),path.join(tree,'.agents/tools/node_modules'),'junction');
    }
    const res = spawnSync(process.execPath,[fs.existsSync(cli) ? cli : localCLI, ...args],{cwd:tree,env,stdio:'inherit'});
    if (res.status !== 0) throw Error('暂存快照校验失败');
  });
}

function manifest(root) {
  const files = new Map();
  function walk(dir) {
    for (const item of fs.readdirSync(dir,{withFileTypes:true})) {
      if (dir === root && ['.git','.agents','.githooks','node_modules'].includes(item.name)) continue;
      const file = path.join(dir,item.name);
      if (item.isDirectory()) walk(file);
      else if (item.isFile()) files.set(path.relative(root,file),createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
      else throw Error('无法保全链接或特殊文件 '+file);
    }
  }
  walk(root);
  return files;
}
function changed(a,b) {
  return [...new Set([...a.keys(),...b.keys()])].filter(k=>a.get(k)!==b.get(k));
}

// Run destructive transitions on a complete copy. Apply verified additions first, retire originals last.
export function transition(system,args) {
  const source = path.resolve(REPO_ROOT,system);
  if (!isPathInside(REPO_ROOT,source) || !fs.lstatSync(source).isDirectory() ||
      !fs.existsSync(path.join(source,'03_需求变更'))) throw Error('无效系统目录');
  const before = manifest(source);
  return temporary(root => {
    const dest = path.resolve(root,system);
    if (!isPathInside(root,dest)) throw Error('无效系统路径');
    fs.cpSync(source,dest,{recursive:true,filter:f=>path.dirname(f)!==source ||
      !['.git','.agents','.githooks','node_modules'].includes(path.basename(f))});
    if (source !== REPO_ROOT && fs.existsSync(path.join(REPO_ROOT,"AGENTS.md"))) fs.copyFileSync(path.join(REPO_ROOT,"AGENTS.md"),path.join(root,"AGENTS.md"));
    if (changed(before,manifest(dest)).length) throw Error('归档前副本校验失败');
    const env = {...process.env, OPSX_REPO_ROOT:root, OPSX_TRANSITION:root,
      OPSX_BASE_REV:spawnSync('git',['rev-parse','--short','HEAD'],{cwd:REPO_ROOT,encoding:'utf8'}).stdout?.trim() || 'uncommitted'};
    for (const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE']) delete env[key];
    const res = spawnSync(process.execPath,[localCLI,...args],{env,cwd:root,encoding:'utf8',maxBuffer:16e6});
    if (res.status !== 0) throw Error([res.stdout,res.stderr,res.error].filter(Boolean).join('\n'));
    const after = manifest(dest);
    const delta = changed(before,after);
    if (changed(before,manifest(source)).length) throw Error('原件并发变更，已停止写入');
    const undo = [];
    const backup = fs.mkdtempSync(path.join(path.dirname(source),'.opsx-restore-'));
    let keep = false;
    try {
      for (const name of delta.filter(k=>after.has(k))) {
        const file=path.join(source,name);
        fs.mkdirSync(path.dirname(file),{recursive:true});
        if (before.has(name)) {
          const saved=path.join(backup,name);
          fs.mkdirSync(path.dirname(saved),{recursive:true});
          fs.copyFileSync(file,saved);
          undo.push(()=>fs.copyFileSync(saved,file));
          fs.copyFileSync(path.join(dest,name),file);
        } else {
          fs.copyFileSync(path.join(dest,name),file,fs.constants.COPYFILE_EXCL);
          undo.push(()=>fs.unlinkSync(file));
        }
      }
      const written=manifest(source);
      if ([...after].some(([k,h])=>written.get(k)!==h)) throw Error('写入校验失败');
      const retiring = new Set();
      for (const name of delta.filter(k=>!after.has(k))) {
        const [parent,pkg] = name.split(path.sep);
        if (parent!=='03_需求变更' || !pkg || fs.existsSync(path.join(dest,parent,pkg)) ||
            written.get(name)!==before.get(name)) throw Error('无法安全迁出 '+name);
        retiring.add(path.join(parent,pkg));
      }
      if (changed(after,written).some(k=>!before.has(k))) throw Error('检测到并发新增资料');
      for (const name of retiring) {
        const file=path.join(source,name), saved=path.join(backup,name);
        fs.mkdirSync(path.dirname(saved),{recursive:true});
        fs.renameSync(file,saved);
        undo.push(()=>fs.renameSync(saved,file));
        const archived=path.join(source,'05_历史归档','01_版本归档','变更原件');
        const match=fs.readdirSync(archived).flatMap(dir=>fs.readdirSync(path.join(archived,dir))
          .map(f=>path.join(archived,dir,f))).find(f=>path.basename(f).slice(11)===path.basename(name) &&
            !before.has(path.join(path.relative(source,f),'需求草稿.md')));
        if (!match) throw Error('找不到归档原件 '+name);
        const missing=changed(manifest(saved),manifest(match)).filter(k=>!['待沟通.md','待确认.md'].includes(k));
        if (missing.length) throw Error('未保全资料 '+missing.join('、'));
      }
      if (changed(after,manifest(source)).length) throw Error('最终快照校验失败');
    } catch (e) {
      for (const rollback of undo.reverse()) try { rollback(); } catch { keep=true; }
      if (keep) throw Error(e.message+'，恢复副本保留在 '+backup);
      throw e;
    } finally { if (!keep) fs.rmSync(backup,{recursive:true,force:true}); }
    process.stdout.write(res.stdout);
  });
}
