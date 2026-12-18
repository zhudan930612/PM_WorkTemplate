import { archiveEvidence, review, releaseSystem, releasePlan, productionTag, showProduction } from './release.mjs';
import { pageRules, rules, syncGlobal } from './rules.mjs';
import { numbers, reserve, checkDecisions, rollbackDecisions } from './decisions.mjs';
import { lintIndex, transition } from './snapshot.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  TOOLS_DIR,
  buildDecisionIndexContent,
  collectModuleComments,
  collectRouteDependencyFiles,
  computeCommentFingerprint,
  computeRouteInputHash,
  computeSrcFingerprint,
  formatLocalDate,
  isPathInside,
  isReservedChangeId,
  listEndDirs,
  listSystems,
  normalizeLF,
  parseCliFlags,
  parseFrontmatter,
  parseRoutesFromFile,
  readArchivedChanges,
  readChanges,
  readTextLF,
  serializeFrontmatter,
  sha256Tag,
  writeDecisionIndex,
  writeTextLF,
} from '../lib/shared.mjs';
import { buildOfflineDataContent, generateOfflineDataForEndDir } from '../prototype-compiler/generate-offline-data.mjs';
import { createNewSystemSkeleton } from './scaffold.mjs';

const FORBIDDEN_FILENAME_RE = /(?:[-_.]v\d+|\d{4}[-_]\d{2}[-_]\d{2}|临时|草稿|最终版|确认版|副本|backup)/i;
const FORBIDDEN_PLACEHOLDER_RE = /(?:【待确认】|【待定】|（待确认）|（待定）|\bTBD\b|\bTODO\b|暂定待定)/;
const DRIVE_PATH_RE = /(?:[A-Za-z]:\\|\/Users\/|\/home\/)/;
const VALID_COMMENT_STATUSES = new Set(['pending', 'confirmed', 'needs-review', 'question']);
const VALID_DEC_STATUSES = ['有效', '已被替代', '已废止'];
const EXTERNAL_HTML_CDN_RE = /<(?:script|link)\b[^>]*(?:src|href)\s*=\s*['"]https?:\/\/[^'"]+['"]/i;
const EXTERNAL_CSS_IMPORT_RE = /@import\s+(?:url\(\s*)?['"]?https?:\/\//i;

function runGit(args) {
  return spawnSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' });
}

function getProdTags() {
  const res = runGit(['tag', '-l', 'prod-*', '--sort=-creatordate']);
  if (res.status !== 0) return [];
  return res.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function hasGitHead() {
  const res = runGit(['rev-parse', '--verify', 'HEAD']);
  return res.status === 0;
}

function parseModuleCatalog(systemDir) {
  const catalogPath = path.join(systemDir, '01_现行规格', '产品模块.md');
  const modules = new Map();
  if (!fs.existsSync(catalogPath)) return modules;
  const text = readTextLF(catalogPath);
  let chapterTable = false;
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) {
      chapterTable = false;
      continue;
    }
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
    if (cols.join('|') === 'V2章节|模块|规格入口') {
      chapterTable = true;
      continue;
    }
    if (chapterTable && cols.length === 3 && /^\d+$/.test(cols[0]) && cols[1]) {
      modules.set(cols[1], { name: cols[1], entry: cols[2], initStatus: '未标注' });
      continue;
    }
    if (cols.length < 5) continue;
    const rawMod = cols[0].replace(/`/g, '').trim();
    if (!rawMod || rawMod === '模块名' || /^-+$/.test(rawMod)) continue;
    modules.set(rawMod, {
      name: rawMod,
      ends: cols[1],
      desc: cols[2],
      entry: cols[3],
      initStatus: cols[4],
    });
  }
  return modules;
}

function parseModulePermIds(systemDir, modName) {
  const specPath = path.join(systemDir, '01_现行规格', modName, '模块规格.md');
  const permIds = new Set();
  if (!fs.existsSync(specPath)) return permIds;
  const text = readTextLF(specPath);
  const startIdx = text.indexOf('<!-- AUTO-SYNC:START');
  const upper = startIdx !== -1 ? text.slice(0, startIdx) : text;
  const matches = [...upper.matchAll(/^\s*(?:\||-)\s*`?(PERM-[\w-]+)`?\s*(?:\||·)/gm)].map(m=>m[1]);
  if (new Set(matches).size!==matches.length) throw Error('权限编号重复 '+modName);
  for (const id of matches) permIds.add(id);
  return permIds;
}

function resolveDepFilePath(changeFolderPath) {
  const preferred = path.join(changeFolderPath, '待沟通.md');
  if (fs.existsSync(preferred)) return preferred;
  const legacy = path.join(changeFolderPath, '待确认.md');
  if (fs.existsSync(legacy)) return legacy;
  return preferred;
}

function parseChangeExternalDeps(changeFolderPath, changeId = '') {
  const depPath = resolveDepFilePath(changeFolderPath);
  const deps = new Map();
  if (!fs.existsSync(depPath)) return deps;
  const text = readTextLF(depPath);
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
    if (cols.length < 6) continue;
    const depId = cols[0].replace(/`/g, '').trim();
    if (!depId || depId === '登记编号' || /^-+$/.test(depId)) continue;
    if (deps.has(depId)) throw Error(changeId+' 待沟通.md 重复 '+depId);
    deps.set(depId, {
      depId,
      status: cols[1],
      targetPerson: cols[2],
      changeId,
      bubbleId: cols[3].replace(/`/g, '').trim(),
      question: cols[4],
      answer: cols[5],
    });
  }
  return deps;
}

function collectAllChangeExternalDeps(changes) {
  const byChange = new Map();
  let total = 0;
  let pending = 0;
  for (const ch of changes) {
    const map = parseChangeExternalDeps(ch.folderPath, ch.changeId);
    byChange.set(ch.changeId, map);
    for (const d of map.values()) {
      total++;
      if (d.status === '待回复') pending++;
    }
  }
  return { byChange, total, pending };
}

/**
 * 查找将被自动销项的 DEP 项（仅当同一 changeId + depId + bubbleId 严格匹配且原型已确认）
 */
function findAutoResolvableDeps(sysDir, targetChanges) {
  if (!targetChanges || targetChanges.length === 0) return [];
  const confirmedByChangeAndId = new Map();
  for (const endDir of listEndDirs(sysDir)) {
    const comments = collectModuleComments(endDir);
    for (const modData of Object.values(comments)) {
      for (const item of modData.items || []) {
        if (!item.deleted && item.status === 'confirmed') {
          confirmedByChangeAndId.set(`${item.changeId}::${item.id}`, item);
        }
      }
    }
  }

  const matches = [];
  for (const ch of targetChanges) {
    const depPath = resolveDepFilePath(ch.folderPath);
    if (!fs.existsSync(depPath)) continue;
    const raw = readTextLF(depPath);
    for (const line of raw.split('\n')) {
      if (!line.trim().startsWith('|')) continue;
      const cols = line
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      if (cols.length < 7) continue;
      const depId = cols[0].replace(/`/g, '').trim();
      if (!depId || depId === '登记编号' || /^-+$/.test(depId)) continue;
      if (cols[1] !== '待回复') continue;
      const bubbleId = cols[3].replace(/`/g, '').trim();
      if (!/^cmt-/.test(bubbleId)) continue;
      const confirmedItem = confirmedByChangeAndId.get(`${ch.changeId}::${bubbleId}`);
      if (!confirmedItem) continue;
      if (!confirmedItem.body?.trim() || confirmedItem.depId !== depId) continue;
      matches.push({ change: ch, depId, bubbleId, confirmedItem });
    }
  }
  return matches;
}

function autoResolveConfirmedDeps(sysDir, targetChanges) {
  const matches = findAutoResolvableDeps(sysDir, targetChanges);
  if (matches.length === 0) return 0;
  const byChange = new Map();
  for (const m of matches) {
    const list = byChange.get(m.change.changeId) || [];
    list.push(m);
    byChange.set(m.change.changeId, list);
  }

  const today = formatLocalDate();
  let resolvedCount = 0;
  for (const ch of targetChanges) {
    const list = byChange.get(ch.changeId);
    if (!list || list.length === 0) continue;
    const depMap = new Map(list.map((m) => [m.depId, m]));
    const depPath = resolveDepFilePath(ch.folderPath);
    const raw = readTextLF(depPath);
    let changed = false;

    const updatedLines = raw.split('\n').map((line) => {
      if (!line.trim().startsWith('|')) return line;
      const cols = line
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      if (cols.length < 7) return line;
      const depId = cols[0].replace(/`/g, '').trim();
      const hit = depMap.get(depId);
      if (!hit || cols[1] !== '待回复') return line;

      const compactBody = normalizeLF(hit.confirmedItem.body || '')
        .replace(/\n+/g, ' ')
        .replace(/\|/g, '｜')
        .trim()
        .slice(0, 120);
      cols[1] = '已确认';
      cols[5] = `已在原型气泡 ${hit.bubbleId} 直接修订确认${compactBody ? `：${compactBody}` : ''}`;
      cols[6] = today;
      changed = true;
      resolvedCount++;
      console.log(`自动销项: ${ch.changeId}/${path.basename(depPath)} 中 ${depId}（关联气泡 ${hit.bubbleId} 已在原型确认）`);
      return `| ${cols.join(' | ')} |`;
    });

    if (changed) {
      writeTextLF(depPath, updatedLines.join('\n'));
    }
  }
  return resolvedCount;
}

/**
 * 解析 模块规格.md AUTO-SYNC 区域内的路由段落和双哈希标记
 */
function parseSyncSections(specText) {
  const text = normalizeLF(specText);
  const startIdx = text.indexOf('<!-- AUTO-SYNC:START');
  const endIdx = text.indexOf('<!-- AUTO-SYNC:END');
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return { hasSyncBlock: false, sections: [] };
  }
  const syncBlock = text.slice(startIdx, endIdx);
  const headingRe = /^###\s+【([^】]+)】([^\n（(]+)[（(]路由：\s*(#\/[^\s）)]+)[）)]\s*$/gm;
  const matches = [...syncBlock.matchAll(headingRe)];
  const sections = [];

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : syncBlock.length;
    const sectionRaw = syncBlock.slice(m.index, nextStart);
    const lines = sectionRaw.split('\n');
    const headingLine = lines[0];
    const rest = lines.slice(1).join('\n');

    const stampMatch = rest.match(/^<!--\s*sync:([^\n>]+)\s*-->\n?/);
    let recordedInput = null;
    let recordedOutput = null;
    const recordedChanges = [];
    const recordedItems = new Map();
    if (stampMatch) {
      const attrs = stampMatch[1].split(',');
      for (const attr of attrs) {
        const eq = attr.indexOf('=');
        if (eq <= 0) continue;
        const k = attr.slice(0, eq).trim();
        const v = attr.slice(eq + 1).trim();
        if (k === 'input') recordedInput = v;
        else if (k === 'output') recordedOutput = v;
        else if (k === 'changes' && v) {
          for (const cid of v.split(';').map((s) => s.trim()).filter(Boolean)) {
            recordedChanges.push(cid);
          }
        } else if (k === 'items' && v) {
          for (const pair of v.split(';').filter(Boolean)) {
            const sep = pair.indexOf(':');
            if (sep > 0) recordedItems.set(pair.slice(0, sep), pair.slice(sep + 1));
          }
        }
      }
    }
    const bodyText = (stampMatch ? rest.slice(stampMatch[0].length) : rest).trim();

    sections.push({
      endType: m[1].trim(),
      title: m[2].trim(),
      route: m[3].trim(),
      recordedInput,
      recordedOutput,
      recordedChanges,
      recordedItems,
      hasStamp: Boolean(stampMatch),
      bodyText,
      absHeadingOffset: startIdx + m.index,
      absSectionEnd: startIdx + nextStart,
      headingLine,
    });
  }
  return { hasSyncBlock: true, sections };
}

function collectMarkdownFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdownFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

function extractMarkdownLinks(mdText) {
  const links = [];
  const stripped = normalizeLF(mdText).replace(/```[\s\S]*?```/g, '').replace(/````[\s\S]*?````/g, '');
  const re = /(?<!!)\[[^\]]+\]\(([^)]+)\)/g;
  for (const m of stripped.matchAll(re)) {
    const raw = m[1].trim();
    if (!raw || /^(?:https?:|mailto:|#)/.test(raw)) continue;
    const clean = raw.split('#')[0].split('?')[0];
    if (clean) links.push(clean);
  }
  return links;
}

function stripInlineCode(text) {
  return normalizeLF(text).replace(/`[^`\n]+`/g, '');
}

function findForbiddenPackages(rootDir, errors) {
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(REPO_ROOT, full).replace(/\\/g, '/');
      if (rel === '.agents/tools' || rel.startsWith('.agents/tools/')) {
        continue;
      }
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.venv' || entry.name === 'outputs' || entry.name.startsWith('tmp_')) {
          errors.push(`[检查5-洁净度] 禁止在非工具目录放置依赖或临时目录: ${rel}`);
          continue;
        }
        walk(full);
      } else if (entry.isFile() && (entry.name === 'package.json' || entry.name === 'package-lock.json')) {
        errors.push(`[检查5-洁净度] 严禁在业务目录生成 ${entry.name}: ${rel}`);
      }
    }
  }
  walk(rootDir);
}

/**
 * 统一严格解析目标变更单（禁止 --change 与 --sprint 并用、禁止 --sprint 待排期、禁止歧义前缀匹配）
 */
function resolveChangeTargets(changes, flags, { strictSingle = true } = {}) {
  if (flags.change && flags.sprint) {
    throw new Error('不可同时指定 --change 与 --sprint，请择一指定明确作用域');
  }
  if (flags.change) {
    const query = String(flags.change).trim();
    if (!query) throw new Error('--change 不能为空');
    const exact = changes.filter((c) => c.changeId === query || c.folderName === query);
    if (exact.length === 1) return exact;
    if (exact.length > 1) {
      throw new Error(`--change "${query}" 精确命中多个变更单: ${exact.map((c) => c.folderName).join(', ')}`);
    }
    const prefixed = changes.filter((c) => c.folderName.startsWith(`${query}-`));
    if (prefixed.length === 1) return prefixed;
    if (prefixed.length > 1) {
      throw new Error(
        `--change "${query}" 存在歧义，命中多个变更包: ${prefixed.map((c) => c.folderName).join(', ')}，请传入完整单号`
      );
    }
    return [];
  }
  if (flags.sprint) {
    const sp = String(flags.sprint).trim();
    if (strictSingle && sp === '待排期') {
      throw new Error('严禁使用 --sprint 待排期 进行批量操作，请指定具体单号或有效迭代 Sprint');
    }
    return changes.filter((c) => c.sprint === sp);
  }
  return null;
}

function getSyncedChangeIdSet(sysDir, extraChangeIds = []) {
  const allowed = new Set(extraChangeIds);
  for (const ch of readChanges(sysDir)) {
    if (ch.status === '已同步主干') allowed.add(ch.changeId);
  }
  for (const arch of readArchivedChanges(sysDir)) {
    allowed.add(arch.changeId);
  }
  return allowed;
}

function scanDataChangeIdsInFiles(endDir, pageFile) {
  const found = new Set();
  const depFiles = collectRouteDependencyFiles(endDir, pageFile);
  const re = /data-change-id\s*=\s*["']([^"']+)["']/g;
  for (const rel of depFiles) {
    const content = readTextLF(path.join(endDir, rel));
    for (const m of content.matchAll(re)) {
      if (m[1]) found.add(m[1].trim());
    }
  }
  return found;
}

function resolveScopedRoutes(sysDir, flags) {
  if (!flags?.pages && !flags?.change && !flags?.sprint && !flags?.routes) return null;
  if (flags.pages && !flags.retiring) throw Error('--pages 仅供砍单收口');
  if (flags.pages) {
    const keys = new Set(String(flags.pages).split(','));
    return { targetChanges:[],targetChangeIds:new Set(),includes:(end,route)=>keys.has(end+'::'+route) };
  }
  if (flags.routes) {
    const scopedRoutes = new Set(
      String(flags.routes)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    return { targetChanges: [], targetChangeIds: new Set(), includes: (_end, route) => scopedRoutes.has(route) };
  }

  const allChanges = readChanges(sysDir);
  const targetChanges = resolveChangeTargets(allChanges, flags) || [];
  const targetChangeIds = new Set(targetChanges.map((c) => c.changeId));
  if (flags.change) {
    if (targetChangeIds.size === 0) {
      if (flags.restore && readArchivedChanges(sysDir).some(ch=>ch.changeId===flags.change)) {
        targetChangeIds.add(flags.change);
      } else if (isReservedChangeId(flags.change)) {
        targetChangeIds.add(flags.change);
      } else {
        throw new Error(`未找到匹配变更单: ${flags.change}`);
      }
    }
  } else if (flags.sprint && targetChanges.length === 0) {
    throw new Error(`未找到目标Sprint为 "${flags.sprint}" 的在途变更单`);
  }

  const declared = new Set();
  const summaryRoutes = [];
  const linked = new Set();
  const registered = new Map();
  const pages = new Set();
  const ends = new Set();
  const modules = new Set();
  function addPage(end, route, module) {
    pages.add(`${end}::${route}`);
    ends.add(end);
    modules.add(module);
  }
  for (const ch of targetChanges) {
    for (const fileName of ['变更摘要.md', '需求草稿.md']) {
      const p = path.join(ch.folderPath, fileName);
      if (fs.existsSync(p)) {
        const parsed = parseFrontmatter(readTextLF(p));
        const declaredRoutes = Array.isArray(parsed.data['影响路由']) ? parsed.data['影响路由'] : [];
        for (const sr of declaredRoutes) {
          if (!sr) continue;
          const route = String(sr).trim();
          if (fileName === '需求草稿.md') declared.add(route);
          else summaryRoutes.push({ changeId: ch.changeId, route });
        }
      }
    }
  }

  for (const endDir of listEndDirs(sysDir)) {
    const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
    const commentsByModule = collectModuleComments(endDir);
    for (const r of routes) {
      const end = path.basename(endDir);
      if (!registered.has(r.route)) registered.set(r.route, []);
      registered.get(r.route).push({ end, module: r.module });
      if (targetChangeIds.has(r.changeId)) {
        linked.add(r.changeId + '::' + r.route);
        addPage(end, r.route, r.module);
      }
      const dataChangeIds = scanDataChangeIdsInFiles(endDir, r.pageFile);
      for (const cid of targetChangeIds) {
        if (dataChangeIds.has(cid)) {
          linked.add(cid + '::' + r.route);
          addPage(end, r.route, r.module);
        }
      }
    }
    for (const [module, modData] of Object.entries(commentsByModule)) {
      for (const item of modData.items || []) {
        if (!item.deleted && targetChangeIds.has(item.changeId)) {
          linked.add(item.changeId + '::' + item.route);
          addPage(path.basename(endDir), item.route, module);
        }
      }
    }
  }
  // 摘要从各端汇总路由时丢失端名。已有本单端内依据时保留精确范围，
  // 仅对缺少直接关联的摘要路由和草稿显式声明的路由做全端匹配。
  for (const { changeId, route } of summaryRoutes) {
    if (!linked.has(changeId + '::' + route)) declared.add(route);
  }
  for (const route of declared) {
    if (!registered.has(route)) throw new Error(`未找到声明的影响路由: ${route}`);
    for (const { end, module } of registered.get(route)) addPage(end, route, module);
  }
  for (const ch of targetChanges) for (const row of rules(ch)) modules.add(row.module);
  return { targetChanges, targetChangeIds, pages, ends, modules, includes: (end, route) => pages.has(`${end}::${route}`) };
}

function collectSystemAllChangeIds(sysDir) {
  const activeChanges = readChanges(sysDir);
  const archivedChanges = readArchivedChanges(sysDir);
  const activeMap = new Map(activeChanges.map((c) => [c.changeId, c]));
  const archivedMap = new Map(archivedChanges.map((c) => [c.changeId, c]));
  return { activeChanges, archivedChanges, activeMap, archivedMap };
}

function checkRepositoryLayout(errors) {
  // 1. 根入口与多客户端单源校验
  const rootAgents = path.join(REPO_ROOT, 'AGENTS.md');
  const rootClaude = path.join(REPO_ROOT, 'CLAUDE.md');
  if (!fs.existsSync(rootAgents)) errors.push('[检查5-入口单源] 缺少产品线根 AGENTS.md');
  if (fs.existsSync(rootClaude)) {
    const cText = readTextLF(rootClaude).trim();
    if (cText !== '@AGENTS.md') {
      errors.push(`[检查5-入口单源] CLAUDE.md 必须仅单行引用 @AGENTS.md，当前内容: ${cText}`);
    }
  }
  const agentsSkillsDir = path.join(REPO_ROOT, '.agents', 'skills');
  const claudeSkillsDir = path.join(REPO_ROOT, '.claude', 'skills');
  if (fs.existsSync(claudeSkillsDir) && fs.existsSync(agentsSkillsDir)) {
    const aReal = fs.realpathSync(agentsSkillsDir).toLowerCase();
    const cReal = fs.realpathSync(claudeSkillsDir).toLowerCase();
    if (aReal !== cReal) {
      errors.push('[检查5-入口单源] .claude/skills 与 .agents/skills 未指向同一真实目录，存在重复副本风险');
    }
  }

  // 2. 非工具目录 node_modules / package.json 检查
  findForbiddenPackages(REPO_ROOT, errors);
}

function runPreCheck(flags) {
  const errors = [];
  const warnings = [];
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);

  const scopedSync = flags.mode === 'sync' && (flags.change || flags.sprint);
  if (scopedSync && (flags.routes || flags.pages)) throw new Error('按单同步不能用 --routes 覆盖单据范围');
  if (!scopedSync) checkRepositoryLayout(errors);

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    if (!fs.existsSync(sysDir)) {
      errors.push(`系统目录不存在: ${sysName}`);
      continue;
    }

    const catalog = parseModuleCatalog(sysDir);
    const { activeChanges: changes, archivedChanges, activeMap, archivedMap } = collectSystemAllChangeIds(sysDir);
    const { byChange: depsByChange } = collectAllChangeExternalDeps(changes);
    const endDirs = listEndDirs(sysDir);
    const scope = scopedSync ? resolveScopedRoutes(sysDir, flags) : null;
    try { numbers(sysDir); } catch (err) { errors.push(err.message); }
    const checkedChanges = scope ? changes.filter(ch => scope.targetChangeIds.has(ch.changeId)) : changes;
    const activeItems=endDirs.flatMap(end=>Object.values(collectModuleComments(end)).flatMap(m=>m.items.filter(i=>!i.deleted)));
    for (const ch of checkedChanges) {
      const deps=depsByChange.get(ch.changeId);
      for (const dep of deps.values()) {
        const label=ch.changeId+'/待沟通.md '+dep.depId;
        if (!dep.bubbleId || dep.bubbleId==='无') {
          if (dep.status!=='待回复' && (!dep.answer || /^(待回填|待定|无)$/.test(dep.answer))) errors.push(label+' 全局问题缺少结论');
          continue;
        }
        const linked=activeItems.filter(i=>i.changeId===ch.changeId && (i.id===dep.bubbleId || i.depId===dep.depId));
        if (linked.length!==1 || linked[0].id!==dep.bubbleId || linked[0].depId!==dep.depId)
          errors.push(label+' 关联气泡缺失、重复或绑定错误 '+dep.bubbleId);
      }
    }
    if (scope) for (const ch of checkedChanges) {
      if (ch.hasSummary && ch.status!=='已同步主干') errors.push(ch.changeId+' 状态不允许同步');
      if (!resolveScopedRoutes(sysDir,{change:ch.changeId}).ends.size && !rules(ch).length)
        errors.push(ch.changeId+' 未关联可核对的原型页面，请在同包声明全局规则.json');
      syncGlobal(sysDir,ch,'preview');
    }
    if (scope) errors.push(...checkAutoSyncTamper(sysDir, sysName, scope));
    const mode = flags.mode || 'all';
    const permIdsByMod = new Map();
    for (const modName of catalog.keys()) {
      permIdsByMod.set(modName, parseModulePermIds(sysDir, modName));
    }

    // 3. 系统级禁止子目录副本技能/.agents
    for (const badSub of ['.agents', '.claude', '.codex']) {
      if (!scope && sysDir !== REPO_ROOT && fs.existsSync(path.join(sysDir, badSub))) {
        errors.push(`[检查5-入口单源] 禁止在系统目录内重复存放 ${badSub}: ${sysName}/${badSub}`);
      }
    }

    // 4. 禁止 02_现行原型/{端型}/index.html 之外的散装 HTML
    function scanHtmlFiles(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scanHtmlFiles(full);
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
          const relFromSys = path.relative(sysDir, full).replace(/\\/g, '/');
          if (sysDir === REPO_ROOT && relFromSys === '操作流程图.html') continue;
          if (!/^02_现行原型\/[^/]+\/index\.html$/.test(relFromSys)) {
            errors.push(`[检查5-散装HTML] 禁止在 02 端型入口之外放置 HTML 文件: ${sysName}/${relFromSys}`);
          }
        }
      }
    }
    if (!scope) scanHtmlFiles(sysDir);

    // 5. 变更包空包、命名保留字、文件夹与 changeId 一致性、跨 03/05 防撞号
    const changeRoot = path.join(sysDir, '03_需求变更');
    const seenChangeIds = new Map();
    for (const arch of archivedChanges) {
      seenChangeIds.set(arch.changeId, `05_历史归档/已合并变更/${arch.folderName}`);
    }
    if (!scope && fs.existsSync(changeRoot)) {
      for (const entry of fs.readdirSync(changeRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const folderName = entry.name;
        const folderPath = path.join(changeRoot, folderName);
        if (isReservedChangeId(folderName)) {
          errors.push(`[检查2-保留单号] 禁止在 03_需求变更/ 为保留单号建目录: ${sysName}/03_需求变更/${folderName}`);
        }
        const hasDraft = fs.existsSync(path.join(folderPath, '需求草稿.md'));
        const hasSummary = fs.existsSync(path.join(folderPath, '变更摘要.md'));
        if (!hasDraft && !hasSummary) {
          errors.push(`[检查2-空变更包] 变更目录既无 需求草稿.md 也无 变更摘要.md: ${sysName}/03_需求变更/${folderName}`);
        }
      }
    }
    for (const ch of checkedChanges) {
      if (ch.changeId !== ch.folderName) {
        errors.push(`[检查2-单号一致] 目录名 ${ch.folderName} 与头部 changeId (${ch.changeId}) 不一致`);
      }
      if (FORBIDDEN_FILENAME_RE.test(ch.folderName)) {
        warnings.push(`[命名提示] 变更目录名含疑似版本/临时后缀: ${sysName}/03_需求变更/${ch.folderName}`);
      }
      if (seenChangeIds.has(ch.changeId)) {
        errors.push(`[检查2-单号撞号] changeId "${ch.changeId}" 同时存在于 ${seenChangeIds.get(ch.changeId)} 与 03_需求变更/${ch.folderName}`);
      } else {
        seenChangeIds.set(ch.changeId, `03_需求变更/${ch.folderName}`);
      }
    }

    // 6. 链接、盘符绝对路径、跨系统互引、04 起草期零污染检查
    const mdFiles = scope ? checkedChanges.flatMap(ch => collectMarkdownFiles(ch.folderPath)) : collectMarkdownFiles(sysDir);
    for (const mdPath of mdFiles) {
      const relFromRepo = path.relative(REPO_ROOT, mdPath).replace(/\\/g, '/');
      const relFromSys = path.relative(sysDir, mdPath).replace(/\\/g, '/');
      const content = readTextLF(mdPath);
      const strippedCode = content.replace(/```[\s\S]*?```/g, '').replace(/````[\s\S]*?````/g, '');

      if (DRIVE_PATH_RE.test(strippedCode)) {
        errors.push(`[检查1-绝对路径] 禁止本机盘符/用户目录绝对路径: ${relFromRepo}`);
      }

      for (const link of extractMarkdownLinks(content)) {
        const resolved = path.resolve(path.dirname(mdPath), link);
        if (!isPathInside(sysDir, resolved)) {
          errors.push(`[检查1-跨系统边界] 禁止跨出系统根目录或引用其他系统 (${link}): ${relFromRepo}`);
          continue;
        }
        if (!fs.existsSync(resolved)) {
          errors.push(`[检查1-断链] 引用目标不存在 (${link}): ${relFromRepo}`);
        }
      }

      // 现行规格文件名、YAML 头与占位词检查
      if (relFromSys.startsWith('01_现行规格/') && path.basename(mdPath) !== '产品模块.md') {
        const base = path.basename(mdPath, '.md');
        if (FORBIDDEN_FILENAME_RE.test(base)) {
          errors.push(`[检查2-命名污染] 01_现行规格 文件名禁止带版本/日期/临时后缀: ${relFromRepo}`);
        }
        const { data, body, hasFrontmatter } = parseFrontmatter(content);
        if (!hasFrontmatter || data['状态'] !== '现行') {
          errors.push(`[检查2-头部状态] 01_现行规格 文档头部 状态 必须为 现行: ${relFromRepo}`);
        }
        const bodyNoSyncMarker = stripInlineCode(body.replace(/<!--[\s\S]*?-->/g, ''));
        if (FORBIDDEN_PLACEHOLDER_RE.test(bodyNoSyncMarker)) {
          errors.push(`[检查5-正文占位] 01_现行规格 禁止残留独立占位词: ${relFromRepo}`);
        }
        // 检查依据决策有效性（精确分隔匹配）
        const refs = Array.isArray(data['依据决策']) ? data['依据决策'] : [];
        for (const decId of refs) {
          const decDir = path.join(sysDir, '04_决策术语', '决策记录');
          const decFiles = fs.existsSync(decDir)
            ? fs
                .readdirSync(decDir)
                .filter((f) => (f === `${decId}.md` || f.startsWith(`${decId}-`)) && f.endsWith('.md'))
            : [];
          if (decFiles.length === 0) {
            errors.push(`[检查1-决策引用] 引用的决策文件不存在 (${decId}): ${relFromRepo}`);
          } else {
            const decMeta = parseFrontmatter(readTextLF(path.join(decDir, decFiles[0]))).data;
            if (decMeta['状态'] !== '有效') {
              errors.push(`[检查1-失效引用] 01_现行规格 引用了非有效状态决策 (${decId}=${decMeta['状态']}): ${relFromRepo}`);
            }
          }
        }
      }

      // 04 决策文件校验（含起草期零污染）
      if (relFromSys.startsWith('04_决策术语/决策记录/') && !/^(README|AGENTS)\.md$/i.test(path.basename(mdPath))) {
        const { data, hasFrontmatter } = parseFrontmatter(content);
        if (!hasFrontmatter || !VALID_DEC_STATUSES.includes(data['状态']) || !data['关联变更']) {
          errors.push(`[检查2-决策头] 决策文件缺少有效 YAML 状态或 关联变更: ${relFromRepo}`);
        }
        if (data['状态'] === '已被替代' && !data['替代决策']) {
          errors.push(`[检查2-决策头] 状态为 已被替代 时必须填写 替代决策: ${relFromRepo}`);
        }
        const linkedChange = String(data['关联变更'] || '').trim();
        const activeLinked = activeMap.get(linkedChange);
        if (activeLinked && activeLinked.status === '设计中') {
          errors.push(`[检查2-起草期污染] 决策文件引用了尚未 sync 的设计中变更 (${linkedChange}): ${relFromRepo}`);
        }
      }

      // 04 术语与口径表起草期零污染校验
      if (relFromSys === '04_决策术语/术语与口径表.md') {
        for (const line of content.split('\n')) {
          if (!line.trim().startsWith('|')) continue;
          const cols = line
            .split('|')
            .map((c) => c.trim())
            .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
          if (cols.length < 4) continue;
          const term = cols[0];
          if (!term || term === '术语/枚举' || /^-+$/.test(term)) continue;
          const sources = cols[3]
            .split(/[,，、]|\/(?=\s*`?\d{4}-)(?![^()]*\))/)
            .map((s) => s.replace(/`/g, '').trim())
            .filter(Boolean);
          for (const srcId of sources) {
            const activeSrc = activeMap.get(srcId);
            if (activeSrc && activeSrc.status === '设计中') {
              errors.push(`[检查2-起草期污染] 术语与口径表中「${term}」引用了尚未 sync 的设计中变更 (${srcId})`);
            }
          }
        }
      }
    }

    // 检查 01_现行规格/{模块名} 是否全部在产品模块表中登记
    const specRoot = path.join(sysDir, '01_现行规格');
    for (const entry of fs.readdirSync(specRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || (scope && !scope.modules.has(entry.name))) continue;
      if (!catalog.has(entry.name)) {
        errors.push(`[检查3-模块字典] 01_现行规格/${entry.name} 未登记在 产品模块.md 模块表中`);
      }
    }

    // 检查 03_需求变更 各包头部枚举
    for (const ch of checkedChanges) {
      const summaryFile = path.join(ch.folderPath, '变更摘要.md');
      const draftFile = path.join(ch.folderPath, '需求草稿.md');
      if (fs.existsSync(summaryFile)) {
        const fm = parseFrontmatter(readTextLF(summaryFile)).data;
        if (!fm.changeId || !['已同步主干', '已归档', '已取消'].includes(fm['变更状态']) || !fm['目标Sprint']) {
          errors.push(`[检查2-变更摘要] 头部缺少必填字段或状态非法: ${sysName}/03_需求变更/${ch.folderName}/变更摘要.md`);
        }
      } else if (fs.existsSync(draftFile)) {
        const fm = parseFrontmatter(readTextLF(draftFile)).data;
        if (!fm.changeId || fm['变更状态'] !== '设计中' || !fm['目标Sprint']) {
          errors.push(`[检查2-需求草稿] 头部缺少必填字段或状态不为 设计中: ${sysName}/03_需求变更/${ch.folderName}/需求草稿.md`);
        }
      }
    }

    // 检查 02_现行原型/{端型} 唯一入口、CDN 扫描、路由与气泡 Schema 准入
    const targetChanges = resolveChangeTargets(changes, flags, { strictSingle: false });
    const targetChangeIds = targetChanges ? new Set(targetChanges.map((c) => c.changeId)) : null;
    if (flags.change && targetChangeIds && isReservedChangeId(flags.change)) {
      targetChangeIds.add(flags.change);
    }

    for (const endDir of endDirs) {
      const endName = path.basename(endDir);
      if (scope && !scope.ends.has(endName)) continue;
      const htmls = fs.readdirSync(endDir).filter((f) => f.endsWith('.html'));
      if (!scope && (htmls.length !== 1 || htmls[0] !== 'index.html')) {
        errors.push(`[检查3-唯一入口] ${sysName}/02_现行原型/${endName} 必须有且仅有唯一 index.html，当前: ${htmls.join(', ') || '无'}`);
      } else if (htmls.includes('index.html')) {
        const htmlContent = readTextLF(path.join(endDir, 'index.html'));
        if (EXTERNAL_HTML_CDN_RE.test(htmlContent)) {
          errors.push(`[检查5-外网CDN] ${sysName}/02_现行原型/${endName}/index.html 禁止引入外网运行时脚本或样式`);
        }
      }

      // 扫描 CSS @import 外网资源
      const srcDir = path.join(endDir, 'src');
      if (!scope && fs.existsSync(srcDir)) {
        (function walkCss(dir) {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walkCss(full);
            else if (entry.isFile() && entry.name.endsWith('.css')) {
              if (EXTERNAL_CSS_IMPORT_RE.test(readTextLF(full))) {
                errors.push(`[检查5-外网CDN] 禁止在样式文件中 @import 外网资源: ${path.relative(REPO_ROOT, full).replace(/\\/g, '/')}`);
              }
            }
          }
        })(srcDir);
      }

      const routesFile = path.join(endDir, 'src', 'routes.ts');
      if (!fs.existsSync(routesFile)) {
        errors.push(`[检查3-路由缺失] 缺少 ${sysName}/02_现行原型/${endName}/src/routes.ts`);
        continue;
      }
      const routes = parseRoutesFromFile(routesFile);
      const routeMap = new Map(routes.map((r) => [r.route, r]));

      for (const r of routes) {
        if (scope && !scope.includes(endName, r.route)) continue;
        if (!catalog.has(r.module)) {
          errors.push(`[检查3-野生模块] ${endName}/src/routes.ts 中路由 ${r.route} 的 module "${r.module}" 未在 产品模块.md 登记`);
        }
        const pageAbs = path.resolve(endDir, r.pageFile || '');
        if (!r.pageFile || !isPathInside(endDir, pageAbs) || !fs.existsSync(pageAbs)) {
          errors.push(`[检查3-断联页面] ${endName}/src/routes.ts 中路由 ${r.route} 指向的 pageFile 不存在或越界: ${r.pageFile}`);
        }
      }

      const commentsByModule = collectModuleComments(endDir);
      const seenCommentIds = new Set();
      const renderedTargets = [];
      const hasRuntimeAdapter = scope && fs.existsSync(path.join(endDir, 'review-adapter.json'));

      for (const [modName, modData] of Object.entries(commentsByModule)) {
        if (scope && !scope.modules.has(modName)) continue;
        const modMeta = catalog.get(modName);
        if (!modMeta) {
          errors.push(`[检查3-野生模块] comments/${modName}.json 未在 产品模块.md 中登记`);
          continue;
        }
        if (modMeta.initStatus === '待建库') continue;
        const modPerms = permIdsByMod.get(modName) || new Set();

        for (const item of modData.items || []) {
          if (scope && (item?.deleted || !scope.targetChangeIds.has(item?.changeId))) continue;
          // 全局 Schema 契约检查（包括未删与部分基础字段）
          if (!item || typeof item !== 'object') {
            errors.push(`[检查3-气泡Schema] ${endName}/comments/${modName}.json 存在非法条目`);
            continue;
          }
          if (!item.id || !/^cmt-/.test(String(item.id))) {
            errors.push(`[检查3-气泡Schema] ${endName}/comments/${modName}.json 存在无效气泡 id: ${item.id}`);
          } else if (seenCommentIds.has(item.id)) {
            errors.push(`[检查3-气泡重复ID] ${endName} 内存在重复气泡 id: ${item.id}`);
          } else {
            seenCommentIds.add(item.id);
          }
          if (Object.prototype.hasOwnProperty.call(item, 'sprint')) {
            errors.push(`[检查3-冗余字段] ${modName}/${item.id} 禁止在气泡 JSON 存储冗余 sprint 字段`);
          }
          if (!VALID_COMMENT_STATUSES.has(item.status)) {
            errors.push(`[检查3-非法状态] ${modName}/${item.id} status 非法 (${item.status})`);
          }
          if (item.deleted) continue;
          if (item.status==='confirmed') {
            if (!item.body?.trim()) errors.push(item.id+' 已确认正文不能为空');
            else if (/^\s*\d+\s*$|待拍板|尚需明确|方案[AB]|还是.*执行/.test(item.body)) warnings.push(item.id+' 请复核数值或未收敛方案');
          }
          if (/nth-(of-type|child)/.test(item.target?.selector)) warnings.push(item.id+' 行列序号可能漂移，请重绑稳定锚点');
          if (item.depId && activeMap.has(item.changeId) && depsByChange.get(item.changeId)?.get(item.depId)?.bubbleId!==item.id)
            errors.push(item.id+' 与 '+item.depId+' 双向绑定不一致');

          if (
            !item.changeId ||
            (!isReservedChangeId(item.changeId) && !activeMap.has(item.changeId) && !archivedMap.has(item.changeId))
          ) {
            errors.push(`[检查3-无效单号] ${modName}/${item.id} changeId "${item.changeId}" 不存在于 03/05 或保留单号中`);
          }

          if (item.status === 'question') {
            if (!item.depId) {
              errors.push(`[检查3-外部依赖缺失] ${modName}/${item.id} 状态为 question，但缺少 depId`);
            } else if (!isReservedChangeId(item.changeId)) {
              const changeDeps = depsByChange.get(item.changeId);
              const dep = changeDeps ? changeDeps.get(item.depId) : null;
              if (!dep) {
                errors.push(`[检查3-外部依赖缺失] ${modName}/${item.id} 引用了 ${item.depId}，但在 ${item.changeId}/待沟通.md 中未找到登记`);
              }
            }
          } else if (FORBIDDEN_PLACEHOLDER_RE.test(stripInlineCode(item.body || ''))) {
            errors.push(`[检查3-气泡占位] 非 question 气泡 ${modName}/${item.id} 正文禁止残留独立占位词`);
          }

          if (Array.isArray(item.ruleRefs)) {
            for (const ref of item.ruleRefs) {
              if (/^PERM-/.test(ref) && !modPerms.has(ref) &&
                !(mode!=='archive' && activeMap.has(item.changeId) && rules(activeMap.get(item.changeId)).some(r=>r.id===ref && r.module===modName))) {
                errors.push(`[检查3-权限断引] ${modName}/${item.id} 引用了未在 模块规格.md 上半段定义的权限 ${ref}`);
              }
            }
          }

          const rObj = routeMap.get(item.route);
          if (!rObj) {
            errors.push(`[检查3-断联路由] ${endName}/comments/${modName}.json 中 ${item.id} 指向不存在的路由 ${item.route}`);
            continue;
          }
          if (scope && rObj.module !== modName) errors.push(`气泡模块与路由不符: ${endName}/${modName}/${item.id}`);
          const anchorMatch = item.target?.selector?.match(/^\[data-comment-anchor="([^"]+)"\]$/);
          if (hasRuntimeAdapter && item.target?.selector) {
            renderedTargets.push({ id: item.id, route: item.route, target: item.target });
          } else if (anchorMatch) {
            const depFiles = collectRouteDependencyFiles(endDir, rObj.pageFile);
            const foundInClosure = depFiles.some((rel) =>
              ((source) => {
                const record=item.target.recordId;
                return source.includes(anchorMatch[1]) || (record && source.includes("'"+record+"'") &&
                  source.includes(anchorMatch[1].replace(record,'${item.id}')));
              })(readTextLF(path.join(endDir, rel)))
            );
            if (!foundInClosure) {
              errors.push(`[检查3-断联锚点] ${modName}/${item.id} 锚点 ${anchorMatch[1]} 未在 ${rObj.pageFile} 及其本地组件中找到`);
            }
          }

          const chObj = activeMap.get(item.changeId);
          if (chObj && chObj.status === '已同步主干' && item.status === 'pending') {
            warnings.push(`[气泡待审提醒] 已同步单 ${item.changeId} 下存在待审阅气泡 ${modName}/${item.id}`);
          }

          // 若指定了变更单或批次（sync / archive 准入检查）
          if (targetChangeIds && targetChangeIds.has(item.changeId)) {
            if (item.status === 'pending' || item.status === 'needs-review') {
              errors.push(`[检查3-气泡准入] ${item.changeId} 存在未确认气泡 ${modName}/${item.id} (${item.status})`);
            } else if (item.status === 'question') {
              if (mode === 'archive') {
                errors.push(`[检查3-归档拦截] ${item.changeId} 存在未销项待外部确认气泡 ${modName}/${item.id}，禁止归档`);
              } else {
                const changeDeps = depsByChange.get(item.changeId);
                const dep = item.depId && changeDeps ? changeDeps.get(item.depId) : null;
                if (!dep || dep.bubbleId !== item.id || dep.status !== '待回复') {
                  errors.push(`[检查3-外部依赖缺失] ${modName}/${item.id} 状态为 question，但未在所在变更包 待沟通.md 中登记有效的 待回复 DEP编号`);
                } else {
                  warnings.push(`[豁免提醒] ${item.changeId} 下 ${modName}/${item.id} 凭 ${item.depId} (待回复) 临时豁免通过 sync`);
                }
              }
            }
          }
        }
      }
      if (renderedTargets.length) {
        const probe = spawnSync(process.execPath, [path.join(TOOLS_DIR, 'opsx-cli', 'check-rendered-targets.mjs')], {
          input: JSON.stringify({ endDir, targets: renderedTargets }), encoding: 'utf8', timeout: 120000,
        });
        if (probe.status !== 0) errors.push(`[真实页面校验] ${endName}: ${probe.error?.message || probe.stderr.trim() || '校验未完成'}`);
      }
    }

    // archive 模式下，检查目标变更包 待沟通.md 是否仍有 待回复 项（扣除只读预演可自动销项的项）
    // 以及 术语与决策.md 是否存在未同步至 04_决策术语/ 的术语或决策
    if (mode === 'archive' && targetChanges) {
      const autoResolvable = new Set(
        findAutoResolvableDeps(sysDir, targetChanges).map((m) => `${m.change.changeId}::${m.depId}`)
      );
      const glossaryPath = path.join(sysDir, '04_决策术语', '术语与口径表.md');
      const glossaryMap = parseGlossaryMap(glossaryPath);
      const decDir = path.join(sysDir, '04_决策术语', '决策记录');
      const decFilesList = fs.existsSync(decDir)
        ? fs.readdirSync(decDir).filter((f) => f.endsWith('.md') && f !== '.gitkeep')
        : [];

      for (const ch of targetChanges) {
        const chDeps = depsByChange.get(ch.changeId);
        if (chDeps) {
          for (const dep of chDeps.values()) {
            if (dep.status === '待回复' && !autoResolvable.has(`${ch.changeId}::${dep.depId}`)) {
              if (!/^cmt-/.test(dep.bubbleId || '')) {
                const briefQ = String(dep.question || '').replace(/\s+/g, ' ').slice(0, 40);
                errors.push(
                  `[检查3-归档拦截] ${ch.changeId}/待沟通.md 中 ${dep.depId}（无关联气泡全局项：${briefQ}）仍为 待回复，请补充结论销项后再归档`
                );
              } else {
                errors.push(
                  `[检查3-归档拦截] ${ch.changeId}/待沟通.md 中 ${dep.depId}（关联气泡 ${dep.bubbleId} 尚未在原型确认）仍为 待回复，请确认销项后再归档`
                );
              }
            }
          }
        }

        for (const dep of depsByChange.get(ch.changeId).values()) {
          if (dep.status==='已确认' && dep.bubbleId && dep.bubbleId!=='无') {
            const item=activeItems.find(i=>i.changeId===ch.changeId && i.id===dep.bubbleId);
            if (!item || /待拍板|需由.*拍板|尚需.*明确|方案[AB]|还是.*执行/.test(item.body))
              errors.push(ch.changeId+' '+dep.depId+' '+dep.bubbleId+' 仍有候选口径');
            const glossary=path.join(sysDir,'04_决策术语','术语与口径表.md');
            if (fs.existsSync(glossary)) for (const [n,line] of readTextLF(glossary).split('\n').entries()) {
              if (line.includes(ch.changeId) && line.includes(dep.depId) && /待.*拍板|待确认|待定/.test(line))
                errors.push(ch.changeId+' '+dep.depId+' 术语与口径表.md:'+ (n+1)+' 仍待确认');
            }
          }
        }
        if (!fs.existsSync(path.join(ch.folderPath,'术语与决策.md'))) checkDecisions(sysDir,ch,[],true);
        if (fs.existsSync(path.join(ch.folderPath, '术语与决策.md'))) {
          const { termRows, decisions, unresolved } = parseTermAndDecisionSource(ch.folderPath);
          checkDecisions(sysDir,ch,decisions,true);
          if (unresolved.length) errors.push(ch.changeId+' 尚有未核实的决策 '+unresolved.join('、'));
          for (const row of termRows) {
            const cleanName = row.term.replace(/`/g, '').trim();
            const entry = glossaryMap.get(cleanName);
            if (
              !entry ||
              !entry.sources.includes(ch.changeId) ||
              (entry.lastSource === ch.changeId && (entry.category !== row.category || entry.definition !== row.definition))
            ) {
              errors.push(
                `[检查2-未同步术语] ${ch.changeId}/术语与决策.md 中术语「${cleanName}」尚未同步至 04_决策术语/术语与口径表.md，请先运行 /opsx-sync 再归档`
              );
            }
          }
          for (const dec of decisions) {
            const matchedFile = decFilesList.find((f) => f === `${dec.decId}.md` || f.startsWith(`${dec.decId}-`));
            if (!matchedFile) {
              errors.push(
                `[检查2-未同步决策] ${ch.changeId}/术语与决策.md 中决策 ${dec.decId} 尚未同步至 04_决策术语/决策记录/，请先运行 /opsx-sync 再归档`
              );
            }
            for (const oldDecId of dec.supersedes) {
              const oldFile = decFilesList.find((f) => f === `${oldDecId}.md` || f.startsWith(`${oldDecId}-`));
              if (oldFile) {
                const oldMeta = parseFrontmatter(readTextLF(path.join(decDir, oldFile))).data;
                if (oldMeta['状态'] !== '已被替代') {
                  errors.push(
                    `[检查2-未同步决策] ${ch.changeId}/术语与决策.md 中 ${dec.decId} 声明替代 ${oldDecId}，但 ${oldDecId} 状态仍为 ${oldMeta['状态']}，请先运行 /opsx-sync 再归档`
                  );
                }
              }
            }
          }
        }
      }
    }
  }

  return { errors, warnings };
}

/**
 * 校验派生产物防篡改（app.bundle.js / app.css 双校验头，offline-data.js 全文一致）
 */
function checkDerivedArtifacts(sysDir, sysName, scope) {
  const errors = [];
  for (const endDir of listEndDirs(sysDir)) {
    const endName = path.basename(endDir);
    if (scope?.ends && !scope.ends.has(endName)) continue;
    const bundlePath = path.join(endDir, 'app.bundle.js');
    const cssPath = path.join(endDir, 'app.css');
    const offlinePath = path.join(endDir, 'offline-data.js');

    if (!fs.existsSync(bundlePath) || !fs.existsSync(cssPath) || !fs.existsSync(offlinePath)) {
      errors.push(`[检查4-派生产物] ${sysName}/02_现行原型/${endName} 缺少编译或离线产物（请先运行 build.mjs）`);
      continue;
    }

    const actualSrcFp = computeSrcFingerprint(endDir);

    // app.bundle.js 校验 src + out
    const bundleRaw = readTextLF(bundlePath);
    const nlIdxB = bundleRaw.indexOf('\n');
    const bundleHead = nlIdxB === -1 ? bundleRaw : bundleRaw.slice(0, nlIdxB);
    const bundleBody = nlIdxB === -1 ? '' : bundleRaw.slice(nlIdxB + 1);
    const bMatch = bundleHead.match(/^\/\*\s*build:src=(sha256:[a-z0-9]+)(?:,out=(sha256:[a-z0-9]+))?\s*\*\/$/);
    if (!bMatch || bMatch[1] !== actualSrcFp || !bMatch[2] || bMatch[2] !== sha256Tag(bundleBody)) {
      errors.push(`[检查4-编译过期] ${sysName}/02_现行原型/${endName}/app.bundle.js 与 src/ 不一致或被手改，请重跑 build.mjs`);
    }

    // app.css 校验 src + out
    const cssRaw = readTextLF(cssPath);
    const nlIdxC = cssRaw.indexOf('\n');
    const cssHead = nlIdxC === -1 ? cssRaw : cssRaw.slice(0, nlIdxC);
    const cssBody = nlIdxC === -1 ? '' : cssRaw.slice(nlIdxC + 1);
    const cMatch = cssHead.match(/^\/\*\s*build:src=(sha256:[a-z0-9]+),out=(sha256:[a-z0-9]+)\s*\*\/$/);
    if (!cMatch || cMatch[1] !== actualSrcFp || cMatch[2] !== sha256Tag(cssBody)) {
      errors.push(`[检查4-样式过期] ${sysName}/02_现行原型/${endName}/app.css 与 src/ 不一致或被手改，请重跑 build.mjs`);
    }

    const expectedOffline = buildOfflineDataContent(endDir);
    const actualOffline = readTextLF(offlinePath);
    if (expectedOffline !== actualOffline) {
      errors.push(`[检查4-数据包过期] ${sysName}/02_现行原型/${endName}/offline-data.js 与磁盘最新评论或变更单不一致，请刷新`);
    }
  }

  // 校验 04_决策术语/决策索引.md 防缺失与防手改
  const decDir = path.join(sysDir, '04_决策术语', '决策记录');
  const decIndexPath = path.join(sysDir, '04_决策术语', '决策索引.md');
  const hasDecFiles =
    fs.existsSync(decDir) && fs.readdirSync(decDir).some((f) => f.endsWith('.md') && f !== '.gitkeep');
  if (!fs.existsSync(decIndexPath)) {
    if (hasDecFiles) {
      errors.push(`[检查4-派生产物] ${sysName}/04_决策术语/决策索引.md 缺失（请运行 refresh-index 或 /opsx-sync 生成）`);
    }
  } else {
    const expectedIndex = buildDecisionIndexContent(sysDir, sysName);
    const actualIndex = readTextLF(decIndexPath);
    if (expectedIndex !== actualIndex) {
      errors.push(
        `[检查4-派生产物] ${sysName}/04_决策术语/决策索引.md 疑似被手改或已过期（严禁手改，请通过 /opsx-sync、/opsx-unsync 或 refresh-index 刷新）`
      );
    }
  }
  return errors;
}

/**
 * 校验 AUTO-SYNC 同步段输出防手改与签章 items 自洽性（不含 input 同步新鲜度，可用于日常 pre-commit）
 */
function checkAutoSyncTamper(sysDir, sysName, scope) {
  const errors = [];
  const catalog = parseModuleCatalog(sysDir);
  const routeRegistry = new Map();
  for (const endDir of listEndDirs(sysDir)) {
    const endName = path.basename(endDir);
    const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
    for (const r of routes) {
      routeRegistry.set(`${endName}::${r.route}`, r);
    }
  }

  for (const [modName, modMeta] of catalog.entries()) {
    if (scope?.modules && !scope.modules.has(modName)) continue;
    if (modMeta.initStatus === '待建库') continue;
    const specPath = path.join(sysDir, '01_现行规格', modName, '模块规格.md');
    if (!fs.existsSync(specPath)) {
      errors.push(`[检查4-规格缺失] 已建库模块缺少规格文件: ${sysName}/01_现行规格/${modName}/模块规格.md`);
      continue;
    }
    const { hasSyncBlock, sections } = parseSyncSections(readTextLF(specPath));
    if (!hasSyncBlock) {
      errors.push(`[检查4-同步区缺失] ${sysName}/01_现行规格/${modName}/模块规格.md 缺少 AUTO-SYNC 同步区`);
      continue;
    }

    for (const sec of sections) {
      if (scope && !scope.includes(sec.endType, sec.route)) continue;
      if (!routeRegistry.has(`${sec.endType}::${sec.route}`)) {
        errors.push(`[检查4-同步区路由悬空] ${modName}/模块规格.md 中 【${sec.endType}】${sec.route} 在原型 routes.ts 中不存在`);
        continue;
      }
      const expectedOut = sha256Tag(sec.bodyText);
      if (sec.recordedOutput !== expectedOut) {
        errors.push(`[检查4-输出哈希失配] ${modName} 路由 ${sec.route} 同步区文本被手工修改，请恢复并由 sync 刷新`);
      }
      for (const itemId of sec.recordedItems.keys()) {
        if (!sec.bodyText.includes(itemId)) {
          errors.push(`[检查4-签章失配] ${modName} 路由 ${sec.route} 同步区声明了气泡 ${itemId}，但正文中未包含该编号`);
        }
      }
    }
  }
  return errors;
}

function runPostCheck(flags) {
  const errors = [];
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    const catalog = parseModuleCatalog(sysDir);
    const endDirs = listEndDirs(sysDir);
    const routeRegistry = new Map();
    const scope = resolveScopedRoutes(sysDir, flags);
    const allowedChangeIds = getSyncedChangeIdSet(sysDir);

    for (const ch of scope?.targetChanges ?? readChanges(sysDir).filter(c=>c.hasSummary)) {
      if (ch.hasSummary) {
        syncGlobal(sysDir,ch,'check');
        if ((ch.meta.全局规则||[]).join()!==rules(ch).map(r=>r.id).join()) errors.push(ch.changeId+' 摘要规则未同步');
        if (!resolveScopedRoutes(sysDir,{change:ch.changeId}).ends.size && !rules(ch).length) errors.push(ch.changeId+' 缺少页面和全局规则');
      }
    }
    errors.push(...checkDerivedArtifacts(sysDir, sysName, scope));
    errors.push(...checkAutoSyncTamper(sysDir, sysName, scope));

    for (const endDir of endDirs) {
      const endName = path.basename(endDir);
      const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
      const commentsByModule = collectModuleComments(endDir);
      for (const r of routes) {
        routeRegistry.set(`${endName}::${r.route}`, { endDir, routeObj: r, commentsByModule });
      }
    }

    for (const [modName, modMeta] of catalog.entries()) {
      if (modMeta.initStatus === '待建库') continue;
      const specPath = path.join(sysDir, '01_现行规格', modName, '模块规格.md');
      if (!fs.existsSync(specPath)) continue;
      const { hasSyncBlock, sections } = parseSyncSections(readTextLF(specPath));
      if (!hasSyncBlock) continue;

      for (const sec of sections) {
        const reg = routeRegistry.get(`${sec.endType}::${sec.route}`);
        if (!reg) continue;
        if (scope && !scope.includes(sec.endType, sec.route)) continue;

        const expectedIn = computeRouteInputHash(reg.endDir, reg.routeObj, reg.commentsByModule, allowedChangeIds);
        if (sec.recordedInput !== expectedIn) {
          errors.push(`[检查4-输入哈希失配] ${modName} 路由 ${sec.route} 的原型源码或确认气泡已变化，请跑 sync 增量同步并 stamp-sync`);
        }

        // 检查作用域内已同步单的所有已确认气泡均已写进规格正文
        const modItems = reg.commentsByModule[modName]?.items || [];
        const expected=pageRules(sec,modItems,allowedChangeIds);
        if (!expected.valid) errors.push(modName+' '+sec.route+' 第五段原文或气泡指纹不一致，请按单同步');
        for (const item of expected.confirmed) for (const ref of item.ruleRefs||[]) {
          if (ref.startsWith('PERM-') && !parseModulePermIds(sysDir,modName).has(ref)) errors.push(item.id+' 未入规权限 '+ref);
        }
        for (const item of modItems) {
          if (item.deleted || item.status !== 'confirmed' || item.route !== sec.route) continue;
          if (!isReservedChangeId(item.changeId) && !allowedChangeIds.has(item.changeId)) continue;
          if (!sec.bodyText.includes(item.id)) {
            errors.push(`[检查4-气泡漏同步] ${modName} 路由 ${sec.route} 的已确认气泡 ${item.id} (${item.changeId}) 尚未写入 模块规格.md 正文`);
          }
        }
      }

      // 反向检查原型路由是否遗漏进规格同步区
      for (const reg of routeRegistry.values()) {
        if (reg.routeObj.module !== modName) continue;
        if (scope && !scope.includes(path.basename(reg.endDir), reg.routeObj.route)) continue;
        const found = sections.some((s) => s.endType === path.basename(reg.endDir) && s.route === reg.routeObj.route);
        if (!found) {
          errors.push(`[检查4-漏同步路由] 模块 ${modName} 原型路由 ${reg.routeObj.route} 尚未同步至 模块规格.md 下半段`);
        }
      }
    }
  }

  return { errors };
}

function runLint(flags) {
  const pre = runPreCheck(flags);
  const errors = [...pre.errors];
  const warnings = [...pre.warnings];
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);
  const templateShellPath = path.join(TOOLS_DIR, 'templates', 'review-shell.tsx');
  const templateShellHash = fs.existsSync(templateShellPath) ? sha256Tag(readTextLF(templateShellPath)) : null;

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    if (!fs.existsSync(sysDir)) continue;

    // 1. 派生产物与同步区防篡改（不含 input 新鲜度）
    errors.push(...checkDerivedArtifacts(sysDir, sysName));
    errors.push(...checkAutoSyncTamper(sysDir, sysName));

    // 2. Warning：模板外壳漂移 & 未登记组件
    for (const endDir of listEndDirs(sysDir)) {
      const endName = path.basename(endDir);
      const shellPath = path.join(endDir, 'src', 'review-shell.tsx');
      if (templateShellHash && fs.existsSync(shellPath)) {
        const shellContent = readTextLF(shellPath);
        if (!shellContent.startsWith('/* custom-shell */') && sha256Tag(shellContent) !== templateShellHash) {
          warnings.push(`[外壳漂移] ${sysName}/02_现行原型/${endName}/src/review-shell.tsx 与模板不一致（如确需定制请在首行加 /* custom-shell */）`);
        }
      }
      const baseSpecPath = path.join(endDir, '设计规范', '底座版本.json');
      const compDir = path.join(endDir, 'src', 'components');
      if (fs.existsSync(baseSpecPath) && fs.existsSync(compDir)) {
        const baseSpec = JSON.parse(readTextLF(baseSpecPath));
        const registered = new Set((baseSpec.components || []).map((c) => String(c.path || '').replace(/\\/g, '/')));
        (function walkComp(dir) {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walkComp(full);
            else if (entry.isFile() && /\.(tsx|ts|jsx|js)$/.test(entry.name)) {
              const rel = path.relative(endDir, full).replace(/\\/g, '/');
              if (!registered.has(rel)) {
                warnings.push(`[组件未登记] ${sysName}/02_现行原型/${endName}/${rel} 未登记在 底座版本.json`);
              }
            }
          }
        })(compDir);
      }
    }

    // 3. Warning：规格“四禁红线”启发式扫描
    const catalog = parseModuleCatalog(sysDir);
    for (const modName of catalog.keys()) {
      const specPath = path.join(sysDir, '01_现行规格', modName, '模块规格.md');
      if (!fs.existsSync(specPath)) continue;
      const { sections } = parseSyncSections(readTextLF(specPath));
      for (const sec of sections) {
        if (/\b(?:ctx\.[a-zA-Z_]+|[a-zA-Z_]+\.length|bg-(?:slate|gray|emerald|rose|amber)-|#1a2b4a|#409EFF)\b/.test(sec.bodyText)) {
          warnings.push(`[四禁红线-疑似代码/样式词] ${sysName}/${modName} ${sec.route} 同步区包含疑似前端标识符或 Tailwind/色值词`);
        }
      }
    }
  }

  // 4. 基于 Git 暂存区 diff 的流转保护（--staged）
  if (flags.staged) {
    const against=flags.base ? runGit(['rev-parse','--verify','--end-of-options',String(flags.base)+'^{commit}']) : null;
    if (against && against.status!==0) throw Error('合并基准提交无效');
    const baseline=against?.stdout.trim();
    const diffRes = runGit(['diff', '--cached', '--no-renames', '--name-status', '-z',...(baseline?[baseline]:[]),'--']);
    if (diffRes.status !== 0) throw Error('无法读取暂存变更');
    {
      const tokens = diffRes.stdout.split('\0').filter(Boolean);
      const allowArchiveEdit = process.env.OPSX_ALLOW_ARCHIVE_EDIT === '1';
      let i = 0;
      while (i < tokens.length) {
        const status = tokens[i++];
        const code = status[0];
        let filePath;
        if (code === 'R' || code === 'C') {
          i++; // skip old path
          filePath = tokens[i++];
        } else {
          filePath = tokens[i++];
        }
        if (!filePath) continue;
        const normPath = filePath.replace(/\\/g, '/');

        // 05_历史归档 禁止 M/D（允许 A / R）
        if (/^(?:[^/]+\/)?05_历史归档\//.test(normPath) && (code === 'M' || code === 'D') && !allowArchiveEdit) {
          errors.push(`[检查5-历史冻结] 禁止直接修改或删除只读归档区 ${normPath}（如确需历史纠错请设 OPSX_ALLOW_ARCHIVE_EDIT=1）`);
        }

        // 已有 变更摘要.md 的变更包禁止修改 需求草稿.md
        const draftMatch = normPath.match(/^((?:[^/]+\/)?03_需求变更\/[^/]+)\/需求草稿\.md$/);
        if (draftMatch && code === 'M') {
          const summaryPath = path.join(REPO_ROOT, draftMatch[1], '变更摘要.md');
          if (fs.existsSync(summaryPath)) {
            errors.push(`[检查2-草稿冻结] ${draftMatch[1]} 已同步生成 变更摘要.md，严禁回头修改 需求草稿.md`);
          }
        }

        // 列出本次新变成 confirmed 的气泡供产品经理复核
        if (/^(?:[^/]+\/)?02_现行原型\/[^/]+\/comments\/[^/]+\.json$/.test(normPath) && (code === 'M' || code === 'A')) {
          try {
            const stagedShow = runGit(['show', `:${normPath}`]);
            const stagedJson = JSON.parse(stagedShow.stdout || '{}');
            let headConfirmed = new Set();
            if (code === 'M' && hasGitHead()) {
              const headShow = runGit(['show', `${baseline||'HEAD'}:${normPath}`]);
              if (headShow.status === 0) {
                const headJson = JSON.parse(headShow.stdout || '{}');
                headConfirmed = new Set(
                  (headJson.items || []).filter((x) => !x.deleted && x.status === 'confirmed').map((x) => x.id)
                );
              }
            }
            const newlyConfirmed = (stagedJson.items || [])
              .filter((x) => !x.deleted && x.status === 'confirmed' && !headConfirmed.has(x.id))
              .map((x) => `${x.id}(${x.changeId})`);
            if (newlyConfirmed.length > 0) {
              warnings.push(`[确认复核清单] ${normPath} 本次新增已确认气泡: ${newlyConfirmed.join('、')}`);
            }
          } catch {
            // JSON 解析错误已在 pre-check 报告
          }
        }
      }
    }
  }

  return { errors, warnings };
}

function cmdStatus(flags) {
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);
  const tags = getProdTags();
  console.log(`仓库根: ${REPO_ROOT}`);
  console.log(`生产基线标签: ${tags.length ? tags.slice(0, 5).join(', ') : (hasGitHead() ? '尚无 prod-* 标签' : '尚无 Git 提交（本地初始化状态）')}\n`);

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    const catalog = parseModuleCatalog(sysDir);
    const changes = readChanges(sysDir);
    const { total: depTotal, pending: pendingDeps } = collectAllChangeExternalDeps(changes);
    const endDirs = listEndDirs(sysDir);

    console.log(`=== 系统：${path.basename(sysDir)} ===`);
    console.log(`模块字典 (${catalog.size}): ${[...catalog.entries()].map(([k, v]) => `${k}(${v.initStatus})`).join('、') || '无'}`);
    console.log(`变更区待外部确认：共 ${depTotal} 项，待回复 ${pendingDeps} 项`);

    const countByChange = new Map();
    for (const endDir of endDirs) {
      const comments = collectModuleComments(endDir);
      for (const modData of Object.values(comments)) {
        for (const item of modData.items || []) {
          if (item.deleted) continue;
          const bucket = countByChange.get(item.changeId) || { pending: 0, confirmed: 0, 'needs-review': 0, question: 0 };
          bucket[item.status] = (bucket[item.status] || 0) + 1;
          countByChange.set(item.changeId, bucket);
        }
      }
    }

    if (changes.length === 0) {
      console.log('在途变更 (03_需求变更)：无');
    } else {
      console.log('在途变更 (03_需求变更)：');
      for (const ch of changes) {
        const b = countByChange.get(ch.changeId) || { pending: 0, confirmed: 0, 'needs-review': 0, question: 0 };
        console.log(
          `  - ${ch.changeId}｜状态=${ch.status}｜目标Sprint=${ch.sprint}｜气泡[确认:${b.confirmed}, 待审:${b.pending}, 复核:${b['needs-review']}, 外部:${b.question}]`
        );
      }
    }

    const archived = readArchivedChanges(sysDir);
    if (archived.length > 0) {
      console.log(
        `已上线归档 (05_历史归档/已合并变更, ${archived.length} 个): ${archived
          .map((a) => `${a.changeId}(${a.sprint})`)
          .join('、')}`
      );
    }

    const post = runPostCheck({ system: sysName });
    if (post.errors.length === 0) {
      console.log('同步/产物状态：全部最新（Post-check 通过）\n');
    } else {
      console.log(`同步/产物状态：存在 ${post.errors.length} 项待同步/过期`);
      for (const err of post.errors) {
        console.log(`  ! ${err}`);
      }
      console.log('');
    }
  }
}

function cmdSyncPrep(flags) {
  if (!flags.system) throw new Error('sync-prep 需要指定 --system <系统名>');
  if (!flags.change && !flags.sprint) throw new Error('sync-prep 必须指定 --change <单号> 或 --sprint <Sprint>，严禁无差别处理全部变更');

  const sysDir = path.join(REPO_ROOT, flags.system);
  const scope = resolveScopedRoutes(sysDir, flags);
  for (const ch of scope.targetChanges) for (const r of rules(ch)) console.log('全局规则',ch.changeId,r.module,r.id,r.rule);

  const pre = runPreCheck({ ...flags, mode: 'sync' });
  if (pre.warnings.length) {
    console.log('前置豁免与提示:');
    pre.warnings.forEach((w) => console.log(`  ! ${w}`));
  }
  if (pre.errors.length) {
    console.error('Pre-check 未通过，请先修复以下阻塞项:');
    pre.errors.forEach((e) => console.error(`  x ${e}`));
    process.exit(1);
  }

  console.log(`目标变更 (${scope.targetChangeIds.size} 个): ${[...scope.targetChangeIds].join(', ')}`);

  const endDirs = listEndDirs(sysDir);
  const catalog = parseModuleCatalog(sysDir);
  const specSectionsByMod = new Map();
  for (const modName of catalog.keys()) {
    const p = path.join(sysDir, '01_现行规格', modName, '模块规格.md');
    if (fs.existsSync(p)) {
      specSectionsByMod.set(modName, parseSyncSections(readTextLF(p)).sections);
    }
  }

  const allowedChangeIds = getSyncedChangeIdSet(sysDir, [...scope.targetChangeIds]);

  console.log('\n页面双哈希增量比对结果:');
  for (const endDir of endDirs) {
    const endName = path.basename(endDir);
    const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
    const commentsByModule = collectModuleComments(endDir);
    for (const r of routes) {
      if (scope && !scope.includes(endName, r.route)) {
        console.log(`  - [SKIPPED  ] ${r.module} | 【${endName}】${r.title} (${r.route}) -> 非本次目标变更路由`);
        continue;
      }
      const actualIn = computeRouteInputHash(endDir, r, commentsByModule, allowedChangeIds);
      const sec = (specSectionsByMod.get(r.module) || []).find(
        (s) => s.endType === endName && s.route === r.route
      );

      let forceChanged = false;
      if (sec) {
        for (const cid of scope.targetChangeIds) {
          if (!isReservedChangeId(cid) && !sec.recordedChanges.includes(cid)) {
            forceChanged = true;
            break;
          }
          const modItems = commentsByModule[r.module]?.items || [];
          const hasUnsyncedConfirmed = modItems.some(
            (c) =>
              !c.deleted &&
              c.status === 'confirmed' &&
              c.route === r.route &&
              c.changeId === cid &&
              !sec.recordedItems.has(c.id)
          );
          if (hasUnsyncedConfirmed) {
            forceChanged = true;
            break;
          }
        }
      }

      const isSame =
        !forceChanged &&
        sec &&
        sec.recordedInput === actualIn &&
        sec.recordedOutput === sha256Tag(sec.bodyText);
      console.log(`  - [${isSame ? 'UNCHANGED' : 'CHANGED  '}] ${r.module} | 【${endName}】${r.title} (${r.route}) -> ${r.pageFile}`);
    }
  }
}

function parseGlossaryMap(glossaryPath) {
  const map = new Map();
  if (!fs.existsSync(glossaryPath)) return map;
  const text = readTextLF(glossaryPath);
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
    if (cols.length < 4) continue;
    const cleanName = cols[0].replace(/`/g, '').trim();
    if (!cleanName || cleanName === '术语/枚举' || /^-+$/.test(cleanName)) continue;
    const sources = cols[3]
      .split(/[,，、]|\/(?=\s*`?\d{4}-)(?![^()]*\))/)
      .map((s) => s.replace(/`/g, '').trim())
      .filter(Boolean);
    map.set(cleanName, {
      rawTerm: cols[0],
      category: cols[1],
      definition: cols[2],
      sources,
      lastSource: sources.length > 0 ? sources[sources.length - 1] : '',
    });
  }
  return map;
}

function parseTermAndDecisionSource(folderPath) {
  const termDecisionPath = path.join(folderPath, '术语与决策.md');
  const draftPath = path.join(folderPath, '需求草稿.md');
  const hasStandaloneFile = fs.existsSync(termDecisionPath);
  let sourceBody = '';
  if (hasStandaloneFile) {
    sourceBody = parseFrontmatter(readTextLF(termDecisionPath)).body;
  } else if (fs.existsSync(draftPath)) {
    sourceBody = parseFrontmatter(readTextLF(draftPath)).body;
  }

  const termRows = [];
  const termSectionMatch = sourceBody.match(/##+\s+(?:1\.|3\.1)\s+新增或调整术语([\s\S]*?)(?=##+\s+(?:2\.|3\.2)\s+关键决策|$)/);
  if (termSectionMatch) {
    for (const line of termSectionMatch[1].split('\n')) {
      if (!line.trim().startsWith('|')) continue;
      const cols = line
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      if (cols.length < 3) continue;
      const term = cols[0];
      if (!term || term === '术语/枚举' || /^-+$/.test(term) || term.includes('{示例术语}')) continue;
      termRows.push({ term, category: cols[1], definition: cols[2] });
    }
  }

  const decisions = [];
  const decSectionMatch = sourceBody.match(/##+\s+(?:2\.|3\.2)\s+关键决策([\s\S]*?)(?=\n##\s+|$)/);
  if (decSectionMatch) {
    const decBlocks = decSectionMatch[1].split(/\n-\s+\*\*DEC-/).slice(1);
    for (const rawBlock of decBlocks) {
      const fullBlock = 'DEC-' + rawBlock;
      const headMatch = fullBlock.match(/^(DEC-[^｜|\n]+)[｜|]([^\n*]+)\*\*/);
      if (!headMatch) continue;
      const decId = headMatch[1].trim();
      const decTitle = headMatch[2].trim();
      if (decTitle.includes('{决策主题}')) continue;
      const pick = (label) => {
        const m = fullBlock.match(new RegExp(`\\*\\*${label}\\*\\*[：:]\\s*([^\\n]+)`));
        return m ? m[1].trim() : '';
      };
      const rawSupersedes = pick('替代旧决策') || pick('替代决策');
      const supersedes = rawSupersedes
        ? rawSupersedes
            .split(/[,，、/\s]+/)
            .map((s) => s.replace(/`/g, '').trim())
            .filter((s) => /^DEC-/.test(s))
        : [];
      decisions.push({
        decId,
        decTitle,
        decMaker: pick('决策人'),
        decDate: pick('日期'),
        decBasis: pick('依据'),
        decScope: pick('影响范围'),
        decConclusion: pick('结论与理由'),
        supersedes,
      });
    }
  }

  const unresolved = [];
  const lines=sourceBody.split('\n');
  const section=decSectionMatch?.[1]?.trim() || '';
  const entries=section.split(/\n(?=-\s+|(?:\*\*)?DEC-)/).filter(Boolean);
  for (const entry of entries) {
    const id=entry.match(/^- \*\*(DEC-[\w-]+)[｜|]/)?.[1];
    if ((id && decisions.some(d=>d.decId===id && d.decConclusion)) || entry.includes('{决策主题}') ||
        /^(?:- )?(?:无|暂无)[。.]?$/.test(entry.trim())) continue;
    unresolved.push((hasStandaloneFile?'术语与决策.md':'需求草稿.md')+':'+(1+lines.indexOf(entry.split('\n')[0]))+' '+entry.slice(0,60));
  }
  if (!decSectionMatch && /DEC-/.test(sourceBody) && hasStandaloneFile) unresolved.push('术语与决策.md 缺少规范的关键决策标题');
  return { hasStandaloneFile, termRows, decisions, unresolved };
}

function upsertGlossaryTerms(glossaryPath, systemName, termRows, changeId, { isReSync = false } = {}) {
  const defaultHeader = `# ${systemName} - 术语与口径表\n\n| 术语/枚举 | 所属范畴 | 口径定义与计算规则 | 来源变更 |\n|---|---|---|---|\n`;
  const text = fs.existsSync(glossaryPath) ? readTextLF(glossaryPath) : defaultHeader;
  const lines = text.split('\n');
  let added = 0;
  let updated = 0;
  const conflicts = [];

  for (const row of termRows) {
    const cleanName = row.term.replace(/`/g, '').trim();
    let matchedIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim().startsWith('|')) continue;
      const cols = lines[i]
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      if (cols.length >= 4 && cols[0].replace(/`/g, '').trim() === cleanName) {
        matchedIdx = i;
        break;
      }
    }

    if (matchedIdx === -1) {
      lines.push(`| ${row.term} | ${row.category} | ${row.definition} | \`${changeId}\` |`);
      added++;
    } else {
      const cols = lines[matchedIdx]
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      const oldCategory = cols[1];
      const oldDef = cols[2];
      const oldSourcesList = cols[3]
        .split(/[,，、]|\/(?=\s*`?\d{4}-)(?![^()]*\))/)
        .map((s) => s.replace(/`/g, '').trim())
        .filter(Boolean);
      const lastSource = oldSourcesList.length > 0 ? oldSourcesList[oldSourcesList.length - 1] : '';
      if (oldCategory !== row.category || oldDef !== row.definition) {
        if (isReSync && lastSource && lastSource !== changeId) {
          conflicts.push(
            `[检查2-术语冲突] ${changeId}/术语与决策.md 中术语「${cleanName}」与 04_决策术语/术语与口径表.md 不一致，且最新已由 ${lastSource} 更新，请先核对口径后再 sync`
          );
          continue;
        }
        const reorderedSources = [...oldSourcesList.filter((s) => s !== changeId), changeId];
        const mergedSource = reorderedSources.map((s) => /\]\(/.test(s) ? s : `\`${s}\``).join('、');
        lines[matchedIdx] = `| ${cols[0]} | ${row.category} | ${row.definition} | ${mergedSource} |`;
        console.log(`更新已有术语口径 [${cleanName}]：${oldDef} -> ${row.definition}`);
        updated++;
      }
    }
  }

  if (conflicts.length > 0) {
    return { added: 0, updated: 0, conflicts };
  }

  if (added > 0 || updated > 0) {
    writeTextLF(glossaryPath, lines.join('\n').trimEnd() + '\n');
  }
  return { added, updated, conflicts: [] };
}

function cmdPromoteDraft(flags) {
  if (!flags.system) throw new Error('promote-draft 需要指定 --system <系统名>');
  if (!flags.change && !flags.sprint) {
    throw new Error('promote-draft 必须指定 --change <单号> 或 --sprint <Sprint>');
  }
  const sysDir = path.join(REPO_ROOT, flags.system);
  if (flags.change && isReservedChangeId(flags.change)) {
    console.log(`保留单号 ${flags.change} 无 03_需求变更 目录，跳过草稿转正与 变更摘要.md 生成。`);
    return;
  }

  // 强制执行 sync 前置准入检查，防止绕过 sync-prep
  const pre = runPreCheck({ ...flags, mode: 'sync' });
  if (pre.warnings.length) {
    pre.warnings.forEach((w) => console.log(`  ! ${w}`));
  }
  if (pre.errors.length) {
    console.error('Pre-check 未通过，禁止草稿转正与写入 04_决策术语:');
    pre.errors.forEach((e) => console.error(`  x ${e}`));
    process.exit(1);
  }

  const targets = resolveChangeTargets(readChanges(sysDir), flags) || [];
  if (targets.length === 0) {
    throw new Error(`未找到匹配变更单: ${flags.change || flags.sprint}`);
  }

  for (const target of targets) {
    const {hasStandaloneFile,unresolved,decisions}=parseTermAndDecisionSource(target.folderPath);
    checkDecisions(sysDir,target,decisions);
    if (unresolved.length) throw Error(target.changeId+' 请先核实决策的有效范围和结论，按模板补齐或明确标为历史资料 '+unresolved.join('、'));
  }
  for (const target of targets) {
    autoResolveConfirmedDeps(sysDir, [target]);

    const draftPath = path.join(target.folderPath, '需求草稿.md');
    const summaryPath = path.join(target.folderPath, '变更摘要.md');
    const isReSync = fs.existsSync(summaryPath);
    let existingSummaryMeta = {};
    let existingSummaryBody = '';
    if (isReSync) {
      const parsedSummary = parseFrontmatter(readTextLF(summaryPath));
      existingSummaryMeta = parsedSummary.data;
      existingSummaryBody = parsedSummary.body || '';
    }

    let sprint = existingSummaryMeta['目标Sprint'] || target.sprint || '待排期';
    let draftBody = '';
    if (fs.existsSync(draftPath)) {
      const parsed = parseFrontmatter(readTextLF(draftPath));
      draftBody = parsed.body;
      if (!existingSummaryMeta['目标Sprint'] && parsed.data['目标Sprint']) {
        sprint = parsed.data['目标Sprint'];
      }
    }

    const existingDecIds = Array.isArray(existingSummaryMeta['关联决策']) ? existingSummaryMeta['关联决策'] : [];
    const decIdSet = new Set(existingDecIds);
    let termResult = { added: 0, updated: 0, conflicts: [] };
    const parsedSource = parseTermAndDecisionSource(target.folderPath);

    if (!isReSync || parsedSource.hasStandaloneFile) {
      const glossaryPath = path.join(sysDir, '04_决策术语', '术语与口径表.md');
      termResult = upsertGlossaryTerms(glossaryPath, flags.system, parsedSource.termRows, target.changeId, { isReSync });
      if (termResult.conflicts.length > 0) {
        termResult.conflicts.forEach((c) => console.error(`  x ${c}`));
        process.exit(1);
      }

      const today = formatLocalDate();
      const decDir = path.join(sysDir, '04_决策术语', '决策记录');
      for (const dec of parsedSource.decisions) {
        const safeTitle = dec.decTitle.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 28);
        const existingDecFiles = fs.existsSync(decDir)
          ? fs.readdirSync(decDir).filter((f) => (f === `${dec.decId}.md` || f.startsWith(`${dec.decId}-`)) && f.endsWith('.md'))
          : [];
        if (existingDecFiles.length === 0) {
          const decFile = path.join(decDir, `${dec.decId}-${safeTitle}.md`);
          const content =
            serializeFrontmatter(
              {
                状态: '有效',
                关联变更: target.changeId,
                决策人: dec.decMaker || '产品经理',
                日期: dec.decDate || today,
                依据: dec.decBasis || target.changeId,
                影响范围: dec.decScope ? `[${dec.decScope}]` : '[]',
                替代决策: '',
              },
              ['状态', '关联变更', '决策人', '日期', '依据', '影响范围', '替代决策']
            ) +
            `# ${dec.decId}：${dec.decTitle}\n\n## 1. 背景与分歧\n- 来自变更单 \`${target.changeId}\` 澄清沉淀。\n\n## 2. 拍板结论\n${dec.decConclusion || '详见依据。'}\n`;
          writeTextLF(decFile, content);
        }

        if (dec.supersedes.length > 0 && fs.existsSync(decDir)) {
          for (const oldDecId of dec.supersedes) {
            if (oldDecId === dec.decId) continue;
            const oldFiles = fs
              .readdirSync(decDir)
              .filter((f) => (f === `${oldDecId}.md` || f.startsWith(`${oldDecId}-`)) && f.endsWith('.md'));
            for (const f of oldFiles) {
              const p = path.join(decDir, f);
              const parsedOld = parseFrontmatter(readTextLF(p));
              if (parsedOld.data['状态'] !== '已被替代' || parsedOld.data['替代决策'] !== dec.decId) {
                parsedOld.data['状态'] = '已被替代';
                parsedOld.data['替代决策'] = dec.decId;
                writeTextLF(
                  p,
                  serializeFrontmatter(parsedOld.data, ['状态', '关联变更', '决策人', '日期', '依据', '影响范围', '替代决策']) +
                    parsedOld.body
                );
                console.log(`已将旧决策 ${oldDecId} 标记为 已被替代（替代决策=${dec.decId}）`);
              }
            }
          }
        }
        decIdSet.add(dec.decId);
      }
    } else {
      console.log(`${target.changeId} 无独立 术语与决策.md，跳过重读已冻结的旧草稿。`);
    }
    const decIds = [...decIdSet];

    // 3. 收集受影响路由与模块并生成 变更摘要.md（含 data-change-id 与草稿预设路由）
    syncGlobal(sysDir,target,'write');
    const modulesSet = new Set(resolveScopedRoutes(sysDir,{change:target.changeId}).modules);
    const routesSet = new Set();
    if (fs.existsSync(draftPath)) {
      const parsedDraft = parseFrontmatter(readTextLF(draftPath));
      if (Array.isArray(parsedDraft.data['影响路由'])) {
        for (const r of parsedDraft.data['影响路由']) {
          if (r) routesSet.add(String(r).trim());
        }
      }
    }
    for (const endDir of listEndDirs(sysDir)) {
      const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
      const commentsByModule = collectModuleComments(endDir);
      for (const r of routes) {
        const dataChangeIds = scanDataChangeIdsInFiles(endDir, r.pageFile);
        if (r.changeId === target.changeId || dataChangeIds.has(target.changeId)) {
          modulesSet.add(r.module);
          routesSet.add(r.route);
        }
      }
      for (const [mod, modFile] of Object.entries(commentsByModule)) {
        for (const item of modFile.items || []) {
          if (!item.deleted && item.changeId === target.changeId) {
            modulesSet.add(mod);
            routesSet.add(item.route);
          }
        }
      }
    }

    const reasonMatch = draftBody.match(/##\s+1\.\s+背景与目标\n([\s\S]*?)(?=\n##|$)/);
    const reasonLine = reasonMatch
      ? reasonMatch[1].replace(/\n+/g, ' ').replace(/^-\s*/, '').trim().slice(0, 120)
      : `同步 ${target.changeId} 变更进设计主干。`;
    const summaryBody = existingSummaryBody.trim()
      ? existingSummaryBody.trimEnd() + '\n'
      : `- **变更原因**：${reasonLine}\n`;

    const summaryContent =
      serializeFrontmatter(
        {
          changeId: target.changeId,
          变更状态: '已同步主干',
          目标Sprint: sprint,
          影响模块: [...modulesSet],
          影响路由: [...routesSet],
          关联决策: decIds,
          全局规则: rules(target).map(r=>r.id),
        },
        ['changeId', '变更状态', '目标Sprint', '影响模块', '影响路由', '关联决策']
      ) + summaryBody;

    writeTextLF(summaryPath, summaryContent);
    console.log(
      `已生成/更新 ${target.changeId}/变更摘要.md（目标Sprint=${sprint}，新增术语 ${termResult.added} 条、更新 ${termResult.updated} 条，决策 ${decIds.length} 条）。`
    );
  }
  for (const endDir of listEndDirs(sysDir)) {
    if (fs.existsSync(path.join(endDir, 'src', 'routes.ts'))) generateOfflineDataForEndDir(endDir);
  }
  console.log('已刷新 offline-data.js。');
  writeDecisionIndex(sysDir, flags.system);
  console.log('已刷新 04_决策术语/决策索引.md。');
}

function cmdStampSync(flags) {
  if (!flags.pages && !flags.change && !flags.sprint && !flags.routes && !flags.all) {
    throw new Error('stamp-sync 必须指定 --change <单号>、--sprint <Sprint>、--routes <路由列表> 或显式 --all，严禁无范围重签');
  }
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);
  let stampedCount = 0;

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    const catalog = parseModuleCatalog(sysDir);
    const endDirs = listEndDirs(sysDir);
    const routeRegistry = new Map();
    const scope = flags.all ? null : resolveScopedRoutes(sysDir, flags);
    const allowedChangeIds = getSyncedChangeIdSet(sysDir);
    if (scope?.targetChanges.some(ch=>!allowedChangeIds.has(ch.changeId))) throw Error('请先按单完成 promote-draft');

    for (const endDir of endDirs) {
      const endName = path.basename(endDir);
      const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
      const commentsByModule = collectModuleComments(endDir);
      for (const r of routes) {
        routeRegistry.set(`${endName}::${r.route}`, { endDir, routeObj: r, commentsByModule });
      }
    }

    const modules = flags.module ? [flags.module] : [...catalog.keys()];
    for (const modName of modules) {
      const specPath = path.join(sysDir, '01_现行规格', modName, '模块规格.md');
      if (!fs.existsSync(specPath)) continue;
      let text = readTextLF(specPath);
      const parsed = parseSyncSections(text);
      if (!parsed.hasSyncBlock) continue;

      for (let i = parsed.sections.length - 1; i >= 0; i--) {
        const sec = parsed.sections[i];
        if (scope && !scope.includes(sec.endType, sec.route)) continue;
        const reg = routeRegistry.get(`${sec.endType}::${sec.route}`);
        if (!reg) continue;

        const modItems = reg.commentsByModule[reg.routeObj.module]?.items || [];
        if (flags.retiring) allowedChangeIds.delete(flags.retiring);
        const {confirmed:confirmedItems,text:bodyText}=pageRules(sec,modItems,allowedChangeIds);
        if (flags.routes && !flags.retiring && sec.bodyText!==bodyText)
          throw Error(sec.route+' 第五段原文已变化，禁止仅重签，请用 --change 或 --sprint 同步');
        const itemPairs = confirmedItems
          .sort((a, b) => String(a.id).localeCompare(String(b.id)))
          .map((c) => `${c.id}:${computeCommentFingerprint(c)}`);

        const changeIdSet = new Set(sec.recordedChanges.filter((cid) => isReservedChangeId(cid) || allowedChangeIds.has(cid)));
        if (isReservedChangeId(reg.routeObj.changeId) || allowedChangeIds.has(reg.routeObj.changeId)) {
          changeIdSet.add(reg.routeObj.changeId);
        }
        for (const c of confirmedItems) changeIdSet.add(c.changeId);
        if (scope) {
          for (const cid of scope.targetChangeIds) if (scope.targetChanges.length<=1 || resolveScopedRoutes(sysDir,{change:cid}).includes(sec.endType,sec.route)) changeIdSet.add(cid);
        }
        const sortedChanges = [...changeIdSet].sort();

        const inHash = computeRouteInputHash(reg.endDir, reg.routeObj, reg.commentsByModule, allowedChangeIds);
        const outHash = sha256Tag(bodyText);
        const changesPart = sortedChanges.length ? `,changes=${sortedChanges.join(';')}` : '';
        const itemsPart = itemPairs.length ? `,items=${itemPairs.join(';')}` : '';
        const newStamp = `<!-- sync:input=${inHash},output=${outHash}${changesPart}${itemsPart} -->`;

        const updatedChunk = [sec.headingLine,newStamp,bodyText,'',''].join('\n');
        text = text.slice(0, sec.absHeadingOffset) + updatedChunk + text.slice(sec.absSectionEnd);
        stampedCount++;
      }
      if (text !== readTextLF(specPath)) writeTextLF(specPath, text);
    }

    for (const endDir of endDirs) {
      if (!fs.existsSync(path.join(endDir, 'src', 'routes.ts'))) continue;
      generateOfflineDataForEndDir(endDir);
    }
  }
  console.log(`已完成双哈希签章：更新 ${stampedCount} 个路由同步段，并单向刷新 offline-data.js。`);
}

function cmdArchive(flags) {
  if (!flags.system) throw new Error('archive 需要指定 --system <系统名>');
  if (!flags.change && !flags.sprint) throw new Error('archive 必须指定 --change <单号> 或 --sprint <Sprint>');

  const sysDir = path.join(REPO_ROOT, flags.system);
  const preTargets = resolveChangeTargets(readChanges(sysDir), flags) || [];
  if (preTargets.length === 0) throw new Error('未匹配到可归档的变更包');

  for (const ch of preTargets) {
    if (!fs.existsSync(path.join(ch.folderPath, '变更摘要.md'))) {
      throw new Error(`变更 ${ch.changeId} 尚未运行 sync 生成 变更摘要.md，不可直接归档`);
    }
    if (ch.status !== '已同步主干') throw Error(ch.changeId+' 仅已同步主干可归档，当前为 '+ch.status);
    if (ch.sprint === '待排期') {
      throw new Error(`变更 ${ch.changeId} 目标Sprint 为 待排期，禁止归档上线`);
    }
  }

  // 只读预演期间直接进行 pre-check 与 post-check，全部通过后再写盘
  const pre = runPreCheck({ ...flags, mode: 'archive' });
  if (pre.errors.length) {
    console.error('Archive Pre-check 未通过:');
    pre.errors.forEach((e) => console.error(`  x ${e}`));
    process.exit(1);
  }
  const post = runPostCheck({ system: flags.system, change: flags.change, sprint: flags.sprint });
  if (post.errors.length) {
    console.error('Post-check 未通过，请先完成 sync 与编译:');
    post.errors.forEach((e) => console.error(`  x ${e}`));
    process.exit(1);
  }

  autoResolveConfirmedDeps(sysDir, preTargets);
  const recheck=runPreCheck({...flags,mode:'archive'});
  if (recheck.errors.length) throw Error(recheck.errors.join('\n'));

  const today = formatLocalDate();
  const sprintLabels = new Set();

  for (const ch of preTargets) {
    const summaryPath = path.join(ch.folderPath, '变更摘要.md');
    const summaryParsed = parseFrontmatter(readTextLF(summaryPath));
    const sprint = summaryParsed.data['目标Sprint'] || 'unknown';
    sprintLabels.add(sprint);

    const confirmedList = [];
    for (const endDir of listEndDirs(sysDir)) {
      const endName = path.basename(endDir);
      const comments = collectModuleComments(endDir);
      for (const [mod, modData] of Object.entries(comments)) {
        for (const item of modData.items || []) {
          if (!item.deleted && item.changeId === ch.changeId && item.status === 'confirmed') {
            confirmedList.push(
              `- **【${endName} / ${mod}】\`${item.id}\`**（\`${item.target?.label || ''}\` / \`${item.route}\`）：${normalizeLF(item.body).replace(/\n+/g, ' ')}`
            );
          }
        }
      }
    }

    const headRev = process.env.OPSX_BASE_REV || 'uncommitted';
    const tagName = productionTag(flags.system,sprint);
    const summaryBody = summaryParsed.body.trim() || `- **变更原因**：${ch.title}`;
    const depFilePath = resolveDepFilePath(ch.folderPath);
    let depSectionBody = '- 无外部待确认项。';
    if (fs.existsSync(depFilePath)) {
      const depBody = readTextLF(depFilePath).replace(/^#\s+[^\n]*\n+/, '').trim();
      if (depBody) depSectionBody = depBody;
    }

    const archivedContent =
      serializeFrontmatter(
        {
          changeId: ch.changeId,
          变更状态: '已归档',
          目标Sprint: sprint,
          生产基线标签: tagName,
          归档前基线提交: headRev,
          影响模块: summaryParsed.data['影响模块'] || [],
          影响路由: summaryParsed.data['影响路由'] || [],
          关联决策: summaryParsed.data['关联决策'] || [],
        },
        ['changeId', '变更状态', '目标Sprint', '生产基线标签', '归档前基线提交', '影响模块', '影响路由', '关联决策']
      ) +
      `# ${ch.changeId}（已归档）\n\n` +
      `## 1. 变更摘要\n\n` +
      `${summaryBody}\n\n` +
      `## 2. 最终确认气泡规则快照\n\n` +
      `${confirmedList.length ? confirmedList.join('\n') : '- 本次无独立确认气泡'}\n\n` +
      `## 3. 外部确认销项记录\n\n` +
      `${depSectionBody}\n` + archiveEvidence(sysDir,ch);

    const archiveDestFile = path.join(sysDir, '05_历史归档', '已合并变更', `${today}-${ch.folderName}.md`);
    keepArchiveSource(sysDir, ch.folderPath, archiveDestFile, archivedContent);
    console.log(`已归档为单文件: ${ch.folderName} -> ${path.relative(REPO_ROOT, archiveDestFile)}`);
  }

  for (const endDir of listEndDirs(sysDir)) {
    generateOfflineDataForEndDir(endDir);
  }

  const tagHints = [...sprintLabels]
    .filter((sp) => sp && sp !== '待排期')
    .map((sp) => `node .agents/tools/opsx-cli/cli.mjs tag-prod --system "${flags.system}" --sprint ${sp}`)
    .join(' && ');
  console.log(`\n归档文件已更新。请先 git add & git commit 归档改动，再执行打标命令：\n  ${tagHints || '（无有效 Sprint）'}`);
}

function cmdTagProd(flags) {
  const sprint = String(flags.sprint || '').trim();
  if (!sprint || sprint === '待排期') {
    throw new Error('tag-prod 必须指定有效 --sprint <Sprint>（禁止 待排期）');
  }
  const requiredBranch = 'main';
  if (!hasGitHead()) {
    throw new Error('当前仓库尚无任何 Git 提交，请先提交后再执行 tag-prod');
  }
  const branchRes = runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  const currentBranch = (branchRes.stdout || '').trim();
  if (currentBranch !== requiredBranch) {
    throw new Error(`tag-prod 必须在 ${requiredBranch} 分支上执行（当前分支: ${currentBranch}）`);
  }
  const statusRes = runGit(['status', '--porcelain']);
  if (statusRes.status !== 0 || (statusRes.stdout || '').trim() !== '') {
    throw new Error('当前工作区存在未提交改动，请先完成 commit 再打生产基线标签');
  }
  const name=releaseSystem(flags);
  const plan=releasePlan(name,sprint);
  const tagName=productionTag(name,sprint);
  plan.顺延=String(flags.deferred||'').split(',').filter(Boolean);
  console.log(JSON.stringify(plan,null,2));
  if (flags.preview) return;
  const eligible=new Set([...plan.同批未发布,...plan.其他在途]);
  if (plan.顺延.some(id=>!eligible.has(id)) || plan.同批未发布.some(id=>!plan.顺延.includes(id)))
    throw Error('同批未发布单须用 --deferred 明确顺延，单号须与在途记录一致');
  const existsRes = runGit(['tag', '-l', tagName]);
  if ((existsRes.stdout || '').trim() === tagName) {
    throw new Error(`生产基线标签 ${tagName} 已存在，为防止静默覆盖历史基线已拒绝操作`);
  }
  const tagArgs = ['tag', '-a',tagName,'-m','OPSX-PROD\n'+JSON.stringify(plan)];
  const res = runGit(tagArgs);
  if (res.status !== 0) {
    throw new Error(`创建标签失败: ${res.stderr}`);
  }
  console.log(`已在 ${currentBranch} 最新干净提交上打生产基线标签: ${tagName}`);
}

async function cmdUnsync(flags) {
  if (!flags.system) throw new Error('unsync 需要指定 --system <系统名>');
  if (!flags.change) throw new Error('unsync 必须指定精确 --change <单号>');
  const step = flags.step || 'prep';
  const sysDir = path.join(REPO_ROOT, flags.system);
  const targets = resolveChangeTargets(readChanges(sysDir), flags) || [];
  if (targets.length !== 1) {
    throw new Error(`unsync 需要唯一匹配的在途变更单: ${flags.change}`);
  }
  const target = targets[0];
  if (target.status !== '已同步主干') throw Error('仅已同步主干可砍单');
  const summaryPath = path.join(target.folderPath, '变更摘要.md');
  if (!fs.existsSync(summaryPath)) {
    throw new Error(`${target.changeId} 尚无 变更摘要.md（仅处理已入规格单据）`);
  }
  const summaryParsed = parseFrontmatter(readTextLF(summaryPath));
  const affected = resolveScopedRoutes(sysDir,{change:target.changeId}).pages;
  for (const page of String(flags.pages || '').split(',').filter(Boolean)) affected.add(page);
  for (const mod of parseModuleCatalog(sysDir).keys()) {
    const file = path.join(sysDir,'01_现行规格',mod,'模块规格.md');
    if (!fs.existsSync(file)) continue;
    for (const sec of parseSyncSections(readTextLF(file)).sections) {
      if (sec.recordedChanges.includes(target.changeId) || String(flags.routes||'').split(',').includes(sec.route))
        affected.add(sec.endType+'::'+sec.route);
    }
  }
  const affectedRoutes = [...affected];
  const decIds = Array.isArray(summaryParsed.data['关联决策']) ? summaryParsed.data['关联决策'] : [];

  // 收集原型中仍关联该单的气泡
  const lingeringBubbles = [];
  for (const endDir of listEndDirs(sysDir)) {
    const endName = path.basename(endDir);
    const comments = collectModuleComments(endDir);
    for (const [mod, modData] of Object.entries(comments)) {
      for (const item of modData.items || []) {
        if (!item.deleted && item.changeId === target.changeId) {
          lingeringBubbles.push(`${endName}/${mod}/${item.id}`);
        }
      }
    }
  }

  rollbackDecisions(sysDir,target,decIds,step==='finish');
  if (step === 'prep') {
    console.log(`=== unsync 回退准备清单：${target.changeId} ===`);
    console.log(`影响模块: ${(summaryParsed.data['影响模块'] || []).join('、') || '无'}`);
    console.log(`影响路由: ${affectedRoutes.join('、') || '无'}`);
    console.log(`关联决策 (${decIds.length}): ${decIds.join('、') || '无'}`);
    console.log(`现存未清理原型气泡 (${lingeringBubbles.length}): ${lingeringBubbles.join('、') || '已清理'}`);
    console.log('\n请先完成以下源码与规格正文回退（暂勿手动移动变更目录）：');
    console.log('1. 从 02_现行原型/{端型}/src/ 与 comments/*.json 移除或软删除该单变动；');
    console.log('2. 回退 01_现行规格/{模块}/模块规格.md 上半段增量，并从受影响路由下半段移除该单规则；');
    console.log('3. 核对 04_决策术语/术语与口径表.md 中仅属本单的新增术语；');
    console.log(
      `4. 完成后执行收口命令：\n   node .agents/tools/opsx-cli/cli.mjs unsync --system ${flags.system} --change ${target.changeId} --step finish${affectedRoutes.length ? ` --pages "${affectedRoutes.join(',')}"` : ''}`
    );
    return;
  }

  if (step !== 'finish') {
    throw new Error(`不支持的 --step 参数: ${step}（支持 prep | finish）`);
  }

  if (lingeringBubbles.length > 0) {
    throw new Error(`原型中仍存在未清理的 ${target.changeId} 气泡: ${lingeringBubbles.join('、')}`);
  }

  syncGlobal(sysDir,target,'remove');
  // 2. 重编原型并按影响路由重签模块规格
  const { buildEndDir } = await import('../prototype-compiler/build.mjs');
  for (const endDir of listEndDirs(sysDir)) {
    if (fs.existsSync(path.join(endDir, 'src', 'entry.tsx'))) {
      await buildEndDir(endDir);
    }
  }
  if (affectedRoutes.length > 0) {
    cmdStampSync({ system: flags.system, pages: affectedRoutes.join(','), retiring:target.changeId });
  }

  // 3. 标记变更摘要为 已取消 并合并单文件移入 05_历史归档/已废弃变更/
  const unsyncSummaryBody = summaryParsed.body.trim() || `- **废弃说明**：已通过 /opsx-unsync 彻底回退。`;
  const unsyncDepPath = resolveDepFilePath(target.folderPath);
  let unsyncDepBody = '';
  if (fs.existsSync(unsyncDepPath)) {
    const body = readTextLF(unsyncDepPath).replace(/^#\s+[^\n]*\n+/, '').trim();
    if (body) unsyncDepBody = `\n\n## 3. 原外部待确认记录\n\n${body}`;
  }
  const discardedContent =
    serializeFrontmatter(
      {
        changeId: target.changeId,
        变更状态: '已取消',
        目标Sprint: summaryParsed.data['目标Sprint'] || '待排期',
        影响模块: summaryParsed.data['影响模块'] || [],
        影响路由: summaryParsed.data['影响路由'] || [],
        关联决策: decIds,
      },
      ['changeId', '变更状态', '目标Sprint', '影响模块', '影响路由', '关联决策']
    ) +
    `# ${target.changeId}（已废弃）\n\n` +
    `## 1. 原变更摘要\n\n` +
    `${unsyncSummaryBody}\n\n` +
    `## 2. 已废止决策\n\n` +
    `${decIds.length ? decIds.map((d) => `- \`${d}\`（状态已置为 \`已废止\`）`).join('\n') : '- 无关联决策'}` +
    `${unsyncDepBody}\n`;

  const destFile = path.join(sysDir, '05_历史归档', '已废弃变更', `${formatLocalDate()}-${target.folderName}.md`);
  keepArchiveSource(sysDir, target.folderPath, destFile, discardedContent);
  console.log(`已废弃归档为单文件: ${target.folderName} -> ${path.relative(REPO_ROOT, destFile)}`);

  for (const endDir of listEndDirs(sysDir)) {
    generateOfflineDataForEndDir(endDir);
  }
  writeDecisionIndex(sysDir, flags.system);
  console.log('已刷新 04_决策术语/决策索引.md。');

  const lintRes = runLint({ system: flags.system });
  if (lintRes.errors.length > 0) {
    console.error('unsync 后一致性校验未通过:');
    lintRes.errors.forEach((e) => console.error(`  x ${e}`));
    process.exit(1);
  }
  console.log('unsync 收口完成并通过 lint 一致性检查。');
}

async function cmdInitSystem(positional, flags) {
  const systemName = positional[0] || flags.system;
  if (!systemName) throw new Error('用法: node cli.mjs init-system <系统名> [--ends 管理后台]');
  const ends = flags.ends ? String(flags.ends).split(',').map((s) => s.trim()).filter(Boolean) : ['管理后台'];
  const sysDir = createNewSystemSkeleton({ repoRoot: REPO_ROOT, toolsDir: TOOLS_DIR, systemName, ends });
  const { buildEndDir } = await import('../prototype-compiler/build.mjs');
  for (const endDir of listEndDirs(sysDir)) {
    await buildEndDir(endDir);
  }
  cmdStampSync({ system: systemName, all: true });
  console.log(`已成功初始化并编译系统骨架: ${systemName}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const sub = argv[0];
  const { flags, positional } = parseCliFlags(argv.slice(1));

  if (sub === 'lint' && flags.staged && process.env.OPSX_INDEX_SNAPSHOT !== REPO_ROOT) return lintIndex(argv);
  if (['archive','promote-draft'].includes(sub) || (sub === 'unsync' && flags.step === 'finish')) {
    if (flags.system && process.env.OPSX_TRANSITION !== REPO_ROOT) {
      if (!listSystems(REPO_ROOT).includes(flags.system)) throw Error('请输入系统目录名');
      if (sub!=='promote-draft') {
        const sys=path.join(REPO_ROOT,flags.system);
        for (const ch of resolveChangeTargets(readChanges(sys),flags)||[]) {
          const state=runGit(['-c','core.quotepath=false','status','--porcelain','--ignored','-uall','--',ch.folderPath]);
          if (state.status===0 && state.stdout) {
            console.log('将随原件迁移的未提交内容：\n'+state.stdout);
            if (/^!! /m.test(state.stdout)) throw Error('存在 Git 忽略的资料，请先保全再归档');
          }
        }
      }
      return transition(flags.system, argv);
    }
  }
  switch (sub) {
    case 'prod-view':
      showProduction(flags);
      break;
    case 'handoff': {
      if (!flags.system || !flags.change) throw Error('handoff 需要 --system 和 --change');
      const sys=path.join(REPO_ROOT,flags.system);
      const [ch]=resolveChangeTargets(readChanges(sys),flags);
      if (!ch) throw Error('未找到目标单');
      if (flags.check) {
        const errors=[...runPreCheck({...flags,mode:'sync'}).errors,...runPostCheck(flags).errors];
        if (errors.length) throw Error(errors.join('\n'));
      }
      review(sys,ch,flags);
      break;
    }
    case 'next-id': {
      if (!flags.system) throw Error('取号需指定 --system');
      const sys=path.join(REPO_ROOT,releaseSystem(flags));
      if (flags.reserve) {
        console.log(reserve(sys,flags.reserve));
        break;
      }
      const next=numbers(sys);
      if (next.length>4) throw Error('本系统编号已用完');
      console.log(next);
      break;
    }
    case 'status':
      cmdStatus(flags);
      break;
    case 'pre-check': {
      const mode = flags.mode || (flags.change || flags.sprint ? 'sync' : 'all');
      const { errors, warnings } = runPreCheck({ ...flags, mode });
      warnings.forEach((w) => console.log(`! ${w}`));
      if (errors.length) {
        console.error(`Pre-check 发现 ${errors.length} 项问题:`);
        errors.forEach((e) => console.error(`  x ${e}`));
        process.exit(1);
      }
      console.log('Pre-check 全部通过。');
      break;
    }
    case 'lint': {
      const { errors, warnings } = runLint(flags);
      warnings.forEach((w) => console.log(`! ${w}`));
      if (errors.length) {
        console.error(`Lint 发现 ${errors.length} 项阻断问题:`);
        errors.forEach((e) => console.error(`  x ${e}`));
        process.exit(1);
      }
      console.log(`Lint 通过${warnings.length ? `（含 ${warnings.length} 条告警）` : ''}。`);
      break;
    }
    case 'post-check': {
      const { errors } = runPostCheck(flags);
      if (errors.length) {
        console.error(`Post-check 发现 ${errors.length} 项问题:`);
        errors.forEach((e) => console.error(`  x ${e}`));
        process.exit(1);
      }
      console.log('Post-check 全部通过。');
      break;
    }
    case 'sync-prep':
      cmdSyncPrep(flags);
      break;
    case 'promote-draft':
      cmdPromoteDraft(flags);
      break;
    case 'stamp-sync':
      if (flags.all || flags.pages) throw Error('请指定具体单号、Sprint 或路由');
      cmdStampSync(flags);
      break;
    case 'archive':
      cmdArchive(flags);
      break;
    case 'tag-prod':
      cmdTagProd(flags);
      break;
    case 'unsync':
      await cmdUnsync(flags);
      break;
    case 'init-system':
      await cmdInitSystem(positional, flags);
      break;
    case 'refresh-index': {
      const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);
      for (const sysName of systems) {
        const sysDir = path.join(REPO_ROOT, sysName);
        if (!fs.existsSync(sysDir)) throw new Error(`未找到系统目录: ${sysName}`);
        writeDecisionIndex(sysDir, sysName);
        console.log(`已刷新 ${sysName}/04_决策术语/决策索引.md`);
      }
      break;
    }
    default:
      console.log(
        `用法: node .agents/tools/opsx-cli/cli.mjs <status|next-id|handoff|prod-view|lint|pre-check|post-check|sync-prep|promote-draft|stamp-sync|archive|tag-prod|unsync|refresh-index|init-system> [参数]`
      );
      process.exit(sub ? 1 : 0);
  }
}

main().catch((err) => {
  console.error(`执行失败: ${err.message}`);
  process.exit(1);
});

// 生成单文件供查询，完整原件单独保留，含旧草稿与沟通记录。
function keepArchiveSource(sysDir, source, dest, content) {
  const active = path.resolve(sysDir, '03_需求变更');
  const base = path.resolve(sysDir, '05_历史归档');
  const kind = path.basename(path.dirname(dest));
  const originals = path.join(base, '01_版本归档', '变更原件', kind);
  const saved = path.join(originals, path.basename(dest, '.md'));
  if (path.dirname(path.resolve(source)) !== active || !fs.lstatSync(source).isDirectory() ||
      !['已合并变更','已废弃变更'].includes(kind) || path.resolve(path.dirname(dest)) !== path.join(base, kind))
    throw new Error('变更路径异常，已停止归档');
  for (const dir of [active,base,path.dirname(dest),path.join(base,'01_版本归档'),path.dirname(originals),originals]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('归档目录不能是链接 ' + dir);
  }
  if (fs.existsSync(saved) || fs.existsSync(dest)) throw new Error('归档目标已存在，请先核对 ' + dest);
  const fd = fs.openSync(dest,'wx');
  try {
    try { fs.writeFileSync(fd, content.replace(/\r\n/g,'\n')); } finally { fs.closeSync(fd); }
    fs.renameSync(source,saved);
  } catch (err) {
    fs.unlinkSync(dest);
    throw err;
  }
}
