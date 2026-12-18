import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
import { numbers,reserve,rollbackDecisions } from './decisions.mjs';
import { parseFrontmatter,readTextLF,serializeFrontmatter,writeTextLF } from '../lib/shared.mjs';

for (const successor of [false,true]) test('跨单多级回退'+(successor?'保留下游替代':'恢复原决策'),t=>{
  const sys=fs.mkdtempSync(path.join(os.tmpdir(),'opsx-dec-'));
  t.after(()=>fs.rmSync(sys,{recursive:true,force:true}));
  const file=id=>path.join(sys,'04_决策术语','决策记录',id+'.md');
  const info=id=>parseFrontmatter(readTextLF(file(id))).data;
  const chain=['DEC-0002-01','DEC-0001-01','DEC-0001-02'];
  if (successor) chain.push('DEC-0003-01');
  for (const [i,id] of chain.entries()) {
    const next=chain[i+1];
    writeTextLF(file(id),serializeFrontmatter({关联变更:id.slice(4,8)+'-变更',状态:next?'已被替代':'有效',替代决策:next||''})+'# '+id+'：决策\n');
  }
  const target={changeId:'0001-变更'};
  rollbackDecisions(sys,target,[],false);
  assert.equal(info(chain[0]).替代决策,chain[1]);
  rollbackDecisions(sys,target,[],true);
  assert.equal(info(chain[0]).状态,successor?'已被替代':'有效');
  assert.equal(info(chain[0]).替代决策,chain[3]||'');
  assert.equal(info(chain[1]).状态,'已废止');
  assert.equal(info(chain[2]).状态,'已废止');
});

test('并行取号锁、废弃号和父子单',t=>{
  const sys=fs.mkdtempSync(path.join(os.tmpdir(),'opsx-num-'));
  t.after(()=>fs.rmSync(sys,{recursive:true,force:true}));
  const packages=path.join(sys,'03_需求变更');
  const lock=path.join(packages,'.next-id.lock');
  writeTextLF(path.join(sys,'05_历史归档','已废弃变更','2026-01-01-0009-示例.md'),'');
  writeTextLF(lock,'');
  assert.throws(()=>reserve(sys,'甲方需求'),/EEXIST/);
  fs.unlinkSync(lock);
  assert.equal(reserve(sys,'甲方需求'),'0010-甲方需求');
  writeTextLF(path.join(packages,'0010-01-子单','需求草稿.md'),'');
  assert.equal(numbers(sys),'0011');
  writeTextLF(path.join(packages,'0010-重号','需求草稿.md'),'');
  assert.throws(()=>numbers(sys),/撞号/);
});
