import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const TOOLS_DIR = path.resolve(__dirname, '..');
export const REPO_ROOT = path.resolve(TOOLS_DIR, '..', '..');

export function normalizeLF(text) {
  return String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(normalizeLF(text), 'utf8').digest('hex');
}

export function sha256Tag(text) {
  return `sha256:${sha256Hex(text)}`;
}

export function readTextLF(filePath) {
  return normalizeLF(fs.readFileSync(filePath, 'utf8'));
}

export function writeTextLF(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, normalizeLF(content), 'utf8');
}

/**
 * 轻量解析 YAML Frontmatter（支持单行字符串、数字、布尔及 [a, b] 数组，不依赖第三方包）
 */
export function parseFrontmatter(markdown) {
  const text = normalizeLF(markdown);
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, body: text, hasFrontmatter: false };
  }
  const rawYaml = match[1];
  const body = match[2];
  const data = {};
  for (const rawLine of rawYaml.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim();
    let val = line.slice(colonIdx + 1).trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      data[key] = inner
        ? inner.split(',').map((item) => stripQuotes(item.trim())).filter(Boolean)
        : [];
    } else if (val === 'true') {
      data[key] = true;
    } else if (val === 'false') {
      data[key] = false;
    } else {
      data[key] = stripQuotes(val);
    }
  }
  return { data, body, hasFrontmatter: true };
}

export function stripQuotes(str) {
  if (
    (str.startsWith('"') && str.endsWith('"')) ||
    (str.startsWith("'") && str.endsWith("'"))
  ) {
    return str.slice(1, -1);
  }
  return str;
}

export function serializeFrontmatter(data, keyOrder = []) {
  const keys = [
    ...keyOrder.filter((k) => Object.prototype.hasOwnProperty.call(data, k)),
    ...Object.keys(data).filter((k) => !keyOrder.includes(k)),
  ];
  const lines = keys.map((key) => {
    const val = data[key];
    if (Array.isArray(val)) {
      return `${key}: [${val.join(', ')}]`;
    }
    if (typeof val === 'string' && val === '') {
      return `${key}: ""`;
    }
    return `${key}: ${val}`;
  });
  return `---\n${lines.join('\n')}\n---\n`;
}

/**
 * 查找产品线仓库下的所有具体系统目录（含 01_现行规格 目录的顶层子目录）
 */
export function listSystems(rootDir = REPO_ROOT) {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  const systems = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith('.')) continue;
    const sysPath = path.join(rootDir, entry.name);
    if (fs.existsSync(path.join(sysPath, '01_现行规格'))) {
      systems.push(entry.name);
    }
  }
  return systems.sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

export function listEndDirs(systemDir) {
  const protoRoot = path.join(systemDir, '02_现行原型');
  if (!fs.existsSync(protoRoot)) return [];
  return fs
    .readdirSync(protoRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => path.join(protoRoot, d.name))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/**
 * 从端型 src/routes.ts 中静态提取 ROUTES 数组（兼容标准 TS/JS 对象字面量）
 */
export function parseRoutesFromFile(routesFile) {
  if (!fs.existsSync(routesFile)) return [];
  const raw = readTextLF(routesFile);
  const headMatch = raw.match(/export\s+const\s+ROUTES(?:\s*:\s*[^=]+)?\s*=\s*\[/);
  if (!headMatch || headMatch.index === undefined) {
    throw new Error(`无法从路由文件解析 ROUTES 数组: ${routesFile}`);
  }
  const startIdx = headMatch.index + headMatch[0].length - 1;
  let depth = 0;
  let quote = null;
  let escaped = false;
  let endIdx = -1;
  for (let i = startIdx; i < raw.length; i++) {
    const ch = raw[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote) {
      if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        endIdx = i + 1;
        break;
      }
    }
  }
  if (endIdx === -1) {
    throw new Error(`ROUTES 数组括号未闭合: ${routesFile}`);
  }
  const arrayLiteral = raw.slice(startIdx, endIdx);
  const fn = new Function(`"use strict"; return (${arrayLiteral});`);
  const parsed = fn();
  if (!Array.isArray(parsed)) {
    throw new Error(`ROUTES 必须是数组: ${routesFile}`);
  }
  return parsed;
}

export function readChanges(systemDir) {
  const changeRoot = path.join(systemDir, '03_需求变更');
  if (!fs.existsSync(changeRoot)) return [];
  const dirs = fs
    .readdirSync(changeRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));

  const changes = [];
  for (const folderName of dirs) {
    const folderPath = path.join(changeRoot, folderName);
    const summaryPath = path.join(folderPath, '变更摘要.md');
    const draftPath = path.join(folderPath, '需求草稿.md');
    const hasSummary = fs.existsSync(summaryPath);
    const hasDraft = fs.existsSync(draftPath);
    let sourcePath = hasSummary ? summaryPath : hasDraft ? draftPath : null;
    if (!sourcePath) continue;

    const raw = readTextLF(sourcePath);
    const { data, body } = parseFrontmatter(raw);
    const headingMatch = body.match(/^#\s+(.+)$/m);
    const title = headingMatch ? headingMatch[1].trim() : folderName;
    const changeId = data.changeId || folderName;
    const status = hasSummary ? data['变更状态'] || '已同步主干' : data['变更状态'] || '设计中';
    const sprint = data['目标Sprint'] || '待排期';
    changes.push({
      folderName,
      folderPath,
      changeId,
      title,
      status,
      sprint,
      hasSummary,
      hasDraft,
      meta: data,
    });
  }
  return changes;
}

export function readArchivedChanges(systemDir) {
  const archiveRoot = path.join(systemDir, '05_历史归档', '已合并变更');
  if (!fs.existsSync(archiveRoot)) return [];
  const results = [];

  function scanDir(dir, depth) {
    if (depth > 2) return;
    const summaryPath = path.join(dir, '变更摘要.md');
    if (fs.existsSync(summaryPath)) {
      const folderName = path.basename(dir);
      const raw = readTextLF(summaryPath);
      const { data, body } = parseFrontmatter(raw);
      const headingMatch = body.match(/^#\s+(.+)$/m);
      const title = headingMatch ? headingMatch[1].trim() : folderName;
      results.push({
        folderName,
        folderPath: dir,
        changeId: data.changeId || folderName,
        title,
        status: '已归档',
        sprint: data['目标Sprint'] || '已上线',
        mergeStage: 'archived',
      });
      return;
    }
    const subDirs = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(dir, d.name));
    for (const sub of subDirs) scanDir(sub, depth + 1);
  }

  scanDir(archiveRoot, 0);
  return results.sort((a, b) => a.changeId.localeCompare(b.changeId, 'zh-CN'));
}

export function collectModuleComments(endDir) {
  const commentsDir = path.join(endDir, 'comments');
  const result = {};
  if (!fs.existsSync(commentsDir)) return result;
  const files = fs
    .readdirSync(commentsDir, { withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.json'))
    .map((f) => f.name)
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
  for (const fileName of files) {
    const fullPath = path.join(commentsDir, fileName);
    const modName = path.basename(fileName, '.json');
    const parsed = JSON.parse(readTextLF(fullPath));
    result[modName] = parsed;
  }
  return result;
}

export function computeCommentFingerprint(item) {
  const payload = JSON.stringify([
    item?.changeId || '',
    String(item?.title || '').trim(),
    String(item?.body || '').replace(/\r\n?/g, '\n').trim(),
    item?.target?.selector || '',
  ]);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * 按治理想法 5.3 / 7.6 计算页面输入哈希（LF 归一化 pageFile + 规范化已确认气泡序列）
 */
export function computeRouteInputHash(endDir, routeObj, commentsByModule) {
  const pageAbs = path.join(endDir, routeObj.pageFile);
  if (!fs.existsSync(pageAbs)) {
    throw new Error(`路由 ${routeObj.route} 指向的页面文件不存在: ${routeObj.pageFile}`);
  }
  const pageSource = readTextLF(pageAbs);
  const modComments = commentsByModule[routeObj.module]?.items || [];
  const confirmedItems = modComments
    .filter((c) => !c.deleted && c.status === 'confirmed' && c.route === routeObj.route)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((c) => ({
      id: c.id,
      target: c.target,
      title: c.title || '',
      body: normalizeLF(c.body || ''),
      ruleRefs: Array.isArray(c.ruleRefs) ? [...c.ruleRefs].sort() : [],
    }));
  const payload = `${pageSource}\n---COMMENTS---\n${JSON.stringify(confirmedItems)}`;
  return sha256Tag(payload);
}

/**
 * 解析 src/ 下所有代码文件拼接后的 LF 指纹（用于验证 app.bundle.js 与源码一致性）
 */
export function computeSrcFingerprint(endDir) {
  const srcDir = path.join(endDir, 'src');
  if (!fs.existsSync(srcDir)) return sha256Tag('');
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx|css)$/.test(entry.name)) files.push(full);
    }
  }
  walk(srcDir);
  files.sort((a, b) => a.localeCompare(b));
  const parts = files.map((file) => {
    const rel = path.relative(endDir, file).replace(/\\/g, '/');
    return `=== ${rel} ===\n${readTextLF(file)}`;
  });
  return sha256Tag(parts.join('\n'));
}

export function resolveTargetEndDirs(args) {
  if (args.endDir) {
    return [path.resolve(REPO_ROOT, args.endDir)];
  }
  const systems = args.system ? [args.system] : listSystems(REPO_ROOT);
  const dirs = [];
  for (const sys of systems) {
    const sysDir = path.join(REPO_ROOT, sys);
    for (const endDir of listEndDirs(sysDir)) {
      dirs.push(endDir);
    }
  }
  return dirs;
}

export function parseCliFlags(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(token);
    }
  }
  return { flags, positional };
}
