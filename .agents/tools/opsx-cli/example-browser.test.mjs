import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import url from 'node:url';
import assert from 'node:assert/strict';
import { REPO_ROOT } from '../lib/shared.mjs';

const b = await chromium.launch({channel:'chrome',headless:true});
const base = fs.mkdtempSync(path.join(os.tmpdir(),'pm-ui-check-'));
try {
  for(const file of ['app.bundle.js','app.css','index.html','offline-data.js']) fs.copyFileSync(path.join(REPO_ROOT,'示例系统/02_现行原型/管理后台',file),path.join(base,file));
  const p=await b.newPage({viewport:{width:1600,height:960}});
  p.setDefaultTimeout(6000);
  await p.route(/^https?:/,r=>r.abort());
  await p.goto(url.pathToFileURL(path.join(base,'index.html')).href+'#/filing/list');
  const btn=p.locator('button').filter({hasText:'区县审核员'});
  const txt=()=>p.locator('body').innerText();
  const kw=p.locator('[data-comment-anchor="search-keyword"]');
  for (const key of ['rec-5-code','rec-2-name','rec-4-type']) assert.equal(await p.locator('[data-comment-anchor="filing-'+key+'"]').count(),1);
  await kw.fill('BA-2026-038');
  assert.equal(await p.locator('[data-comment-anchor="filing-rec-5-code"]').innerText(),'BA-2026-038');
  assert.equal(await p.locator('[data-comment-anchor="filing-rec-2-name"]').count(),0);
  await kw.fill('NO-SUCH-CODE');
  assert.ok((await txt()).includes('暂无工程备案记录'));
  await kw.fill('');
  await p.evaluate(()=>{location.hash='#/filing/receipts'});
  const retired=p.locator('tr').filter({hasText:'BA-2026-037'});
  await retired.waitFor();
  assert.ok(await retired.getByText('下载PDF').isDisabled());
  await retired.getByText('预览凭证').click();
  await p.locator('[data-surface="receipt-preview"]').waitFor();
  await p.evaluate(()=>{location.hash='#/filing/list'});
  await kw.waitFor();
  console.log('筛选与空态、记录定位、已注销下载和预览通过');
  await btn.last().click();
  await p.locator('select').filter({has:p.locator('option',{hasText:'街镇巡查员'})}).first().selectOption({label:'街镇巡查员'});
  assert.match(await txt(),/在途备案数\s+1[\s\S]*已完成备案\s+1[\s\S]*共 2 条/);
  assert.equal(await p.getByText('新增备案',{exact:true}).count(),0);
  console.log('权限指标通过');
  await p.evaluate(()=>{location.hash='#/filing/receipts'});
  await p.getByText('BA-2026-038',{exact:true}).first().waitFor();
  assert.ok(!(await txt()).includes('香花桥街道'));
  console.log('凭证隔离通过');
} finally {
  await b.close();
  fs.rmSync(base,{recursive:true,force:true});
}
