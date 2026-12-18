import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const TOOLS_DIR = path.resolve(__dirname, '..');
export const REPO_ROOT = process.env.OPSX_REPO_ROOT
  ? path.resolve(process.env.OPSX_REPO_ROOT)
  : path.resolve(TOOLS_DIR, '..', '..');

export function normalizeLF(text) {
  return String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(normalizeLF(text), 'utf8').digest('hex');
}

export function sha256Tag(text) {
  return `sha256:${sha256Hex(text)}`;
}

export function formatLocalDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * 安全的目录边界校验（防止同名前缀目录绕过与路径穿越）
 */
export function isPathInside(parentDir, targetPath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedTarget = path.resolve(targetPath);
  const rel = path.relative(resolvedParent, resolvedTarget);
  if (!rel) return true;
  if (path.isAbsolute(rel)) return false;
  const parts = rel.split(path.sep);
  return parts[0] !== '..';
}

export function isReservedChangeId(changeId) {
  return changeId === 'INIT' || /^MINOR-\d{8}$/.test(String(changeId || ''));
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
 * 返回系统相对路径。独立系统使用 "."，产品线仓库按顶层子目录发现系统。
 */
export function listSystems(rootDir = REPO_ROOT) {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  if (entries.some(entry => entry.isDirectory() && entry.name === '01_现行规格')) return ['.'];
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
    .filter((d) => d.isDirectory() && d.name !== '80_共享资源')
    .map((d) => path.join(protoRoot, d.name))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

/**
 * 零依赖安全字面量解析器：仅允许 JS 数组/对象/字符串/数字/布尔/null 与注释，严禁代码执行
 */
export function parseJsLiteral(source) {
  let idx = 0;
  const len = source.length;

  function skipWsAndComments() {
    while (idx < len) {
      const ch = source[idx];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
        idx++;
        continue;
      }
      if (ch === '/' && source[idx + 1] === '/') {
        idx += 2;
        while (idx < len && source[idx] !== '\n') idx++;
        continue;
      }
      if (ch === '/' && source[idx + 1] === '*') {
        idx += 2;
        while (idx < len && !(source[idx] === '*' && source[idx + 1] === '/')) idx++;
        if (idx >= len) throw new Error('块注释未闭合');
        idx += 2;
        continue;
      }
      break;
    }
  }

  function parseString() {
    const quote = source[idx];
    idx++;
    let out = '';
    while (idx < len) {
      const ch = source[idx];
      if (ch === quote) {
        idx++;
        return out;
      }
      if (ch === '\\') {
        idx++;
        if (idx >= len) throw new Error('字符串转义未结束');
        const esc = source[idx];
        idx++;
        switch (esc) {
          case 'n': out += '\n'; break;
          case 'r': out += '\r'; break;
          case 't': out += '\t'; break;
          case 'b': out += '\b'; break;
          case 'f': out += '\f'; break;
          case '\\': out += '\\'; break;
          case "'": out += "'"; break;
          case '"': out += '"'; break;
          case 'x': {
            const hex = source.slice(idx, idx + 2);
            if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error('非法 \\x 转义');
            out += String.fromCharCode(parseInt(hex, 16));
            idx += 2;
            break;
          }
          case 'u': {
            if (source[idx] === '{') {
              const closeIdx = source.indexOf('}', idx + 1);
              if (closeIdx === -1) throw new Error('非法 \\u{} 转义');
              const hex = source.slice(idx + 1, closeIdx);
              if (!/^[0-9a-fA-F]+$/.test(hex)) throw new Error('非法 \\u{} 十六进制');
              out += String.fromCodePoint(parseInt(hex, 16));
              idx = closeIdx + 1;
            } else {
              const hex = source.slice(idx, idx + 4);
              if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error('非法 \\u 转义');
              out += String.fromCharCode(parseInt(hex, 16));
              idx += 4;
            }
            break;
          }
          default:
            out += esc;
        }
      } else if (ch === '\n' || ch === '\r') {
        throw new Error('普通字符串字面量禁止换行');
      } else {
        out += ch;
        idx++;
      }
    }
    throw new Error('字符串字面量未闭合');
  }

  function parseNumber() {
    const start = idx;
    const slice = source.slice(idx);
    const m = slice.match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/);
    if (!m) throw new Error(`非法数字字面量: 位置 ${start}`);
    idx += m[0].length;
    return Number(m[0]);
  }

  function parseIdentifier() {
    const start = idx;
    while (idx < len && /[A-Za-z0-9_$]/.test(source[idx])) idx++;
    return source.slice(start, idx);
  }

  function parseArray() {
    idx++; // skip '['
    const arr = [];
    skipWsAndComments();
    if (source[idx] === ']') {
      idx++;
      return arr;
    }
    while (idx < len) {
      skipWsAndComments();
      if (source[idx] === ']') {
        idx++;
        return arr;
      }
      arr.push(parseValue());
      skipWsAndComments();
      if (source[idx] === ',') {
        idx++;
        skipWsAndComments();
        if (source[idx] === ']') {
          idx++;
          return arr;
        }
      } else if (source[idx] === ']') {
        idx++;
        return arr;
      } else {
        throw new Error(`数组语法错误，位置 ${idx}`);
      }
    }
    throw new Error('数组未闭合');
  }

  function parseObject() {
    idx++; // skip '{'
    const obj = {};
    skipWsAndComments();
    if (source[idx] === '}') {
      idx++;
      return obj;
    }
    while (idx < len) {
      skipWsAndComments();
      if (source[idx] === '}') {
        idx++;
        return obj;
      }
      let key;
      if (source[idx] === "'" || source[idx] === '"') {
        key = parseString();
      } else if (/[A-Za-z_$]/.test(source[idx])) {
        key = parseIdentifier();
      } else {
        throw new Error(`非法对象键名，位置 ${idx}`);
      }
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        throw new Error(`禁止使用不安全键名: ${key}`);
      }
      skipWsAndComments();
      if (source[idx] !== ':') {
        throw new Error(`对象键值之间缺少冒号，位置 ${idx}`);
      }
      idx++;
      obj[key] = parseValue();
      skipWsAndComments();
      if (source[idx] === ',') {
        idx++;
        skipWsAndComments();
        if (source[idx] === '}') {
          idx++;
          return obj;
        }
      } else if (source[idx] === '}') {
        idx++;
        return obj;
      } else {
        throw new Error(`对象语法错误，位置 ${idx}`);
      }
    }
    throw new Error('对象未闭合');
  }

  function parseValue() {
    skipWsAndComments();
    if (idx >= len) throw new Error('意外的输入结束');
    const ch = source[idx];
    if (ch === '[') return parseArray();
    if (ch === '{') return parseObject();
    if (ch === "'" || ch === '"') return parseString();
    if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber();
    if (/[A-Za-z_$]/.test(ch)) {
      const ident = parseIdentifier();
      if (ident === 'true') return true;
      if (ident === 'false') return false;
      if (ident === 'null') return null;
      throw new Error(`routes.ts 禁止引用标识符或表达式: ${ident}`);
    }
    throw new Error(`routes.ts 禁止非字面量语法 '${ch}' (位置 ${idx})`);
  }

  const result = parseValue();
  skipWsAndComments();
  if (idx !== len) {
    throw new Error(`routes.ts 字面量后存在多余内容 (位置 ${idx})`);
  }
  return result;
}

/**
 * 从端型 src/routes.ts 中静态解析 ROUTES 数组（严禁代码求值）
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
  let inLineComment = false;
  let inBlockComment = false;
  let endIdx = -1;
  for (let i = startIdx; i < raw.length; i++) {
    const ch = raw[i];
    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && raw[i + 1] === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (quote) {
      if (ch === '\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && raw[i + 1] === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      if (ch === '`') throw new Error(`routes.ts 禁止模板字符串: ${routesFile}`);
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
  const parsed = parseJsLiteral(arrayLiteral);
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
    const sourcePath = hasSummary ? summaryPath : hasDraft ? draftPath : null;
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
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isFile() && entry.name.endsWith('.md')) {
        const raw = readTextLF(fullPath);
        const { data, body } = parseFrontmatter(raw);
        const baseName = path.basename(entry.name, '.md');
        const headingMatch = body.match(/^#\s+(.+)$/m);
        const title = headingMatch ? headingMatch[1].trim() : baseName;
        results.push({
          folderName: entry.name,
          folderPath: fullPath,
          changeId: data.changeId || baseName,
          title,
          status: '已归档',
          sprint: data['目标Sprint'] || '已上线',
          mergeStage: 'archived',
        });
      } else if (entry.isDirectory()) {
        scanDir(fullPath, depth + 1);
      }
    }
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
  const sortedRuleRefs = Array.isArray(item?.ruleRefs) ? [...item.ruleRefs].sort() : [];
  const payload = JSON.stringify([
    item?.changeId || '',
    item?.route || '',
    String(item?.title || '').trim(),
    String(item?.body || '').replace(/\r\n?/g, '\n').trim(),
    item?.target?.selector || '',
    item?.target?.surface || '',
    item?.target?.when || '',
    sortedRuleRefs,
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
 * 静态收集路由页及其导入的本地依赖闭包（跳过评审外壳 review-shell.tsx）
 */
export function collectRouteDependencyFiles(endDir, pageFile) {
  const entryAbs = path.resolve(endDir, pageFile);
  if (!isPathInside(endDir, entryAbs) || !fs.existsSync(entryAbs)) {
    return [];
  }
  const srcRoot = path.join(endDir, 'src');
  const visited = new Set();
  const queue = [entryAbs];
  const exts = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];
  const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

  function resolveLocalImport(fromFile, spec) {
    if (!spec) return null;
    let base;
    if (spec.startsWith('@/')) {
      base = path.resolve(srcRoot, spec.slice(2));
    } else if (spec.startsWith('./') || spec.startsWith('../')) {
      base = path.resolve(path.dirname(fromFile), spec);
    } else {
      return null;
    }
    for (const ext of exts) {
      const candidate = ext ? `${base}${ext}` : base;
      if (isPathInside(endDir, candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }

  while (queue.length > 0) {
    const current = queue.shift();
    const rel = path.relative(endDir, current).replace(/\\/g, '/');
    if (rel === 'src/review-shell.tsx') continue;
    if (visited.has(rel)) continue;
    visited.add(rel);

    const code = readTextLF(current);
    importRe.lastIndex = 0;
    let m;
    while ((m = importRe.exec(code)) !== null) {
      const spec = m[1] || m[2];
      const target = resolveLocalImport(current, spec);
      if (target) queue.push(target);
    }
  }

  return Array.from(visited).sort((a, b) => a.localeCompare(b));
}

/**
 * 计算页面输入哈希（LF 归一化依赖闭包源码 + 规范化作用域内已确认气泡序列）
 * @param {Set<string>|null} allowedChangeIds 仅计入已同步/已归档/保留号与当前作用域变更单，排除设计中变更
 */
export function computeRouteInputHash(endDir, routeObj, commentsByModule, allowedChangeIds = null) {
  const pageAbs = path.join(endDir, routeObj.pageFile);
  if (!fs.existsSync(pageAbs)) {
    throw new Error(`路由 ${routeObj.route} 指向的页面文件不存在: ${routeObj.pageFile}`);
  }
  const depFiles = collectRouteDependencyFiles(endDir, routeObj.pageFile);
  const sourceParts = depFiles.map((rel) => `=== ${rel} ===\n${readTextLF(path.join(endDir, rel))}`);
  const modComments = commentsByModule[routeObj.module]?.items || [];
  const confirmedItems = modComments
    .filter((c) => {
      if (c.deleted || c.status !== 'confirmed' || c.route !== routeObj.route) return false;
      if (allowedChangeIds instanceof Set) {
        return isReservedChangeId(c.changeId) || allowedChangeIds.has(c.changeId);
      }
      return true;
    })
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((c) => ({
      id: c.id,
      changeId: c.changeId || '',
      target: c.target,
      title: c.title || '',
      body: normalizeLF(c.body || ''),
      ruleRefs: Array.isArray(c.ruleRefs) ? [...c.ruleRefs].sort() : [],
    }));
  const payload = `${sourceParts.join('\n')}\n---COMMENTS---\n${JSON.stringify(confirmedItems)}`;
  return sha256Tag(payload);
}

/**
 * 解析 src/ 下所有代码文件拼接后的 LF 指纹（用于验证 app.bundle.js / app.css 与源码一致性）
 */
export const reviewNumbersSource = path.join(TOOLS_DIR, 'lib', 'review-numbers.mjs');

export function reviewDrawerSources(endDir) {
  const shell = path.join(endDir, 'src', 'review-shell.tsx');
  if (!fs.existsSync(shell) || !/from ['"]@review-drawer['"]/.test(readTextLF(shell))) return [];
  return ['review-drawer.tsx','review-drawer.css'].map(name => path.join(TOOLS_DIR, 'templates', name));
}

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
  const shared = reviewDrawerSources(endDir);
  const shell = path.join(srcDir, 'review-shell.tsx');
  if (fs.existsSync(shell)) {
    const shellSource = readTextLF(shell);
    if (shellSource.includes('@review-numbers')) shared.push(reviewNumbersSource);
    if (shellSource.includes('@scene-tools')) for(const name of ['scene-tools.tsx','scene-navigator.js','task-groups.tsx'])shared.push(path.join(TOOLS_DIR,'templates',name));
    if (shellSource.includes('@review-save')) shared.push(path.join(TOOLS_DIR,'templates','review-save.tsx'));
  }
  for (const file of shared) {
    parts.push('=== shared/' + path.basename(file) + ' ===\n' + readTextLF(file));
  }
  return sha256Tag(parts.join('\n'));
}

export function resolveTargetEndDirs(args) {
  if (args.endDir) {
    const resolved = path.resolve(REPO_ROOT, args.endDir);
    if (!isPathInside(REPO_ROOT, resolved)) {
      throw new Error(`--end-dir 不能越出仓库根目录: ${args.endDir}`);
    }
    return [resolved];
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

export function buildDecisionIndexContent(sysDir, systemName) {
  if (systemName === '.') systemName = path.basename(path.resolve(sysDir));
  const decDir = path.join(sysDir, '04_决策术语', '决策记录');
  const files = fs.existsSync(decDir)
    ? fs
        .readdirSync(decDir)
        .filter((f) => f.endsWith('.md') && !/^(README|AGENTS)\.md$/i.test(f))
        .sort((a, b) => a.localeCompare(b, 'en'))
    : [];

  const activeRows = [];
  const historyRows = [];

  for (const file of files) {
    const raw = readTextLF(path.join(decDir, file));
    const { data, body } = parseFrontmatter(raw);
    const status = String(data['状态'] || '').trim() || '待核对';
    const linkedChange = String(data['关联变更'] || '-').replace(/\|/g, '｜').trim() || '-';
    const rawScope = Array.isArray(data['影响范围'])
      ? data['影响范围'].join('、')
      : String(data['影响范围'] || '');
    const scopeText = rawScope.replace(/\|/g, '｜').trim() || '范围待核对';
    const supersededBy = String(data['替代决策'] || '-').replace(/\|/g, '｜').trim() || '-';

    const h1Match = body.match(/^#\s+(DEC-[^：:\s]+)[：:]\s*(.+)$/m);
    let decId = h1Match ? h1Match[1].trim() : '';
    let decTitle = h1Match ? h1Match[2].trim() : '';
    if (!decId) {
      const fnameMatch = file.match(/^(DEC-\d+-\d+|DEC-[A-Za-z0-9]+-\d+)(?:-(.+))?\.md$/);
      decId = fnameMatch ? fnameMatch[1] : path.basename(file, '.md');
      decTitle = fnameMatch && fnameMatch[2] ? fnameMatch[2] : path.basename(file, '.md');
    }
    decTitle = decTitle.replace(/\|/g, '｜').trim();

    const conclusionMatch = body.match(/##\s+2\.\s+拍板结论\n([\s\S]*?)(?=\n##\s+|$)/);
    let summary = conclusionMatch ? conclusionMatch[1] : '';
    if (!summary.trim()) {
      summary = body
        .split('\n')
        .filter((l) => l.trim() && !l.trim().startsWith('#'))
        .join(' ');
    }
    summary = summary
      .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1')
      .replace(/\n+/g, ' ')
      .replace(/^-\s*/, '')
      .replace(/\s+/g, ' ')
      .replace(/\|/g, '｜')
      .trim();
    if (summary.length > 90) summary = summary.slice(0, 89) + '…';
    if (!summary) summary = '详见详情';

    const link = `[查看](./决策记录/${file})`;

    if (status === '有效') {
      activeRows.push(`| \`${decId}\` | ${scopeText} | ${decTitle} | ${summary} | \`${linkedChange}\` | ${link} |`);
    } else {
      const subCell = supersededBy && supersededBy !== '-' ? `\`${supersededBy}\`` : '-';
      historyRows.push(`| \`${decId}\` | ${status} | ${subCell} | ${decTitle} | \`${linkedChange}\` | ${link} |`);
    }
  }

  const activeBlock =
    activeRows.length > 0
      ? `| 编号 | 影响范围 | 决策主题 | 核心结论摘要 | 来源变更 | 详情 |\n|---|---|---|---|---|---|\n${activeRows.join('\n')}`
      : '（暂无有效决策）';

  const historyBlock =
    historyRows.length > 0
      ? `| 编号 | 状态 | 替代决策 | 决策主题 | 来源变更 | 详情 |\n|---|---|---|---|---|---|\n${historyRows.join('\n')}`
      : '（暂无历史决策）';

  return (
    `<!-- AUTO-GENERATED: DO NOT EDIT. 由 opsx-cli 在 promote-draft / unsync / refresh-index 时自动从 决策记录/*.md 单向生成 -->\n` +
    `# ${systemName} - 决策索引\n\n` +
    `> AI 日常读取本表即可掌握全部有效决策，仅在存在冲突或需追溯详细背景时按需展开具体 DEC 文件。\n\n` +
    `## 有效决策（AI 日常必读）\n\n` +
    `${activeBlock}\n\n` +
    `## 历史决策与待核对记录（无明确状态的材料仅用于追溯）\n\n` +
    `${historyBlock}\n`
  );
}

export function writeDecisionIndex(sysDir, systemName) {
  const indexPath = path.join(sysDir, '04_决策术语', '决策索引.md');
  writeTextLF(indexPath, buildDecisionIndexContent(sysDir, systemName));
  return indexPath;
}
