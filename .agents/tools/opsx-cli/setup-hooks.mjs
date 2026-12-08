import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..', '..');
const hooksDir = path.join(repoRoot, '.githooks');

function ensureLfHook(filePath) {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  fs.writeFileSync(filePath, raw, 'utf8');
  try {
    fs.chmodSync(filePath, 0o755);
  } catch {
    // Windows 下忽略 chmod
  }
}

if (fs.existsSync(path.join(repoRoot, '.git')) && fs.existsSync(hooksDir)) {
  ensureLfHook(path.join(hooksDir, 'pre-commit'));
  ensureLfHook(path.join(hooksDir, 'post-merge'));

  const res = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (res.status === 0) {
    console.log('已配置 Git core.hooksPath = .githooks');
  } else {
    console.warn(`跳过 Git hook 自动配置: ${res.stderr?.trim() || 'git config 返回非零'}`);
  }
}
