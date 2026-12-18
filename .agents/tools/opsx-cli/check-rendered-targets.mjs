import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { isPathInside } from '../lib/shared.mjs';

// 独立浏览器上下文只读取原型，不触发评审保存。
const { endDir, targets } = JSON.parse(fs.readFileSync(0, 'utf8'));
const config = JSON.parse(fs.readFileSync(path.join(endDir, 'review-adapter.json'), 'utf8'));
const entry = path.resolve(endDir, config.entry);
if (!isPathInside(endDir, entry)) throw new Error('原型入口超出当前端目录');
const browser = await chromium.launch({ channel: config.browserChannel });
try {
  const page = await browser.newPage();
  await page.route(/^https?:/, request => request.abort());
  await page.goto(pathToFileURL(entry).href);
  for (const item of targets) {
    const found = await page.evaluate(({ adapterName, item }) => {
      const adapter = window[adapterName];
      return adapter.navigate(item.route, item.target) !== false
        && adapter.currentRoute() === item.route
        && document.querySelectorAll(item.target.selector).length === 1;
    }, { adapterName: config.adapter, item });
    if (!found) {
      console.error(`[断联锚点] ${item.id} 在 ${item.route} 的审阅场景中无法唯一定位 ${item.target.selector}`);
      process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
