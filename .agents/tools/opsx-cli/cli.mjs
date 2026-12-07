import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  REPO_ROOT,
  TOOLS_DIR,
  collectModuleComments,
  computeCommentFingerprint,
  computeRouteInputHash,
  computeSrcFingerprint,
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
  writeTextLF,
} from '../lib/shared.mjs';
import { buildEndDir } from '../prototype-compiler/build.mjs';
import { buildOfflineDataContent, generateOfflineDataForEndDir } from '../prototype-compiler/generate-offline-data.mjs';
import { createNewSystemSkeleton } from './scaffold.mjs';

const FORBIDDEN_FILENAME_RE = /(?:[-_.]v\d+|\d{4}[-_]\d{2}[-_]\d{2}|临时|草稿|最终版|确认版|副本|backup)/i;
const FORBIDDEN_PLACEHOLDER_RE = /(?:待确认|待定|TBD|TODO|暂定待定)/;
const DRIVE_PATH_RE = /(?:[A-Za-z]:\\|\/Users\/|\/home\/)/;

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
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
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

function parseChangeExternalDeps(changeFolderPath, changeId = '') {
  const depPath = path.join(changeFolderPath, '待确认.md');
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

function autoResolveConfirmedDeps(sysDir, targetChanges) {
  if (!targetChanges || targetChanges.length === 0) return 0;
  const confirmedById = new Map();
  for (const endDir of listEndDirs(sysDir)) {
    const comments = collectModuleComments(endDir);
    for (const modData of Object.values(comments)) {
      for (const item of modData.items || []) {
        if (!item.deleted && item.status === 'confirmed') {
          confirmedById.set(item.id, item);
        }
      }
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  let resolvedCount = 0;

  for (const ch of targetChanges) {
    const depPath = path.join(ch.folderPath, '待确认.md');
    if (!fs.existsSync(depPath)) continue;
    const raw = readTextLF(depPath);
    const lines = raw.split('\n');
    let changed = false;

    const updatedLines = lines.map((line) => {
      if (!line.trim().startsWith('|')) return line;
      const cols = line
        .split('|')
        .map((c) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      if (cols.length < 7) return line;
      const depId = cols[0].replace(/`/g, '').trim();
      if (!depId || depId === '登记编号' || /^-+$/.test(depId)) return line;
      if (cols[1] !== '待回复') return line;
      const bubbleId = cols[3].replace(/`/g, '').trim();
      if (!/^cmt-/.test(bubbleId)) return line;
      const confirmedItem = confirmedById.get(bubbleId);
      if (!confirmedItem) return line;

      const compactBody = normalizeLF(confirmedItem.body || '')
        .replace(/\n+/g, ' ')
        .replace(/\|/g, '｜')
        .trim()
        .slice(0, 120);
      cols[1] = '已确认';
      cols[5] = `已在原型气泡 ${bubbleId} 直接修订确认${compactBody ? `：${compactBody}` : ''}`;
      cols[6] = today;
      changed = true;
      resolvedCount++;
      console.log(`自动销项: ${ch.changeId}/待确认.md 中 ${depId}（关联气泡 ${bubbleId} 已在原型确认）`);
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
    let rest = lines.slice(1).join('\n');

    const stampMatch = rest.match(
      /^<!--\s*sync:input=(sha256:[a-zA-Z0-9]+),output=(sha256:[a-zA-Z0-9]+)(?:,items=([^\s>]*))?\s*-->\n?/
    );
    const recordedInput = stampMatch ? stampMatch[1] : null;
    const recordedOutput = stampMatch ? stampMatch[2] : null;
    const bodyText = (stampMatch ? rest.slice(stampMatch[0].length) : rest).trim();

    sections.push({
      endType: m[1].trim(),
      title: m[2].trim(),
      route: m[3].trim(),
      recordedInput,
      recordedOutput,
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
  // 忽略代码块内示例链接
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

function isReservedChangeId(changeId) {
  return changeId === 'INIT' || /^MINOR-\d{8}$/.test(String(changeId || ''));
}

function resolveChangeTargets(changes, flags) {
  if (flags.change) {
    return changes.filter((c) => c.changeId === flags.change || c.folderName.startsWith(flags.change));
  }
  if (flags.sprint) {
    return changes.filter((c) => c.sprint === flags.sprint);
  }
  return null;
}

function resolveScopedRoutes(sysDir, flags) {
  if (!flags?.change && !flags?.sprint) return null;
  const targetChanges = resolveChangeTargets(readChanges(sysDir), flags) || [];
  const targetChangeIds = new Set(targetChanges.map((c) => c.changeId));
  if (flags.change && targetChangeIds.size === 0) {
    if (isReservedChangeId(flags.change)) {
      targetChangeIds.add(flags.change);
    } else {
      throw new Error(`未找到匹配变更单: ${flags.change}`);
    }
  }
  const scopedRoutes = new Set();
  for (const ch of targetChanges) {
    const sumPath = path.join(ch.folderPath, '变更摘要.md');
    if (fs.existsSync(sumPath)) {
      const parsedSum = parseFrontmatter(readTextLF(sumPath));
      const sumRoutes = Array.isArray(parsedSum.data['影响路由']) ? parsedSum.data['影响路由'] : [];
      for (const sr of sumRoutes) {
        if (sr) scopedRoutes.add(String(sr).trim());
      }
    }
  }
  for (const endDir of listEndDirs(sysDir)) {
    const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
    const commentsByModule = collectModuleComments(endDir);
    for (const r of routes) {
      if (targetChangeIds.has(r.changeId)) scopedRoutes.add(r.route);
    }
    for (const modData of Object.values(commentsByModule)) {
      for (const item of modData.items || []) {
        if (!item.deleted && targetChangeIds.has(item.changeId) && item.route) {
          scopedRoutes.add(item.route);
        }
      }
    }
  }
  return { targetChanges, targetChangeIds, scopedRoutes };
}

function runPreCheck(flags) {
  const errors = [];
  const warnings = [];
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);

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

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    if (!fs.existsSync(sysDir)) {
      errors.push(`系统目录不存在: ${sysName}`);
      continue;
    }

    const catalog = parseModuleCatalog(sysDir);
    const changes = readChanges(sysDir);
    const { byChange: depsByChange } = collectAllChangeExternalDeps(changes);
    const endDirs = listEndDirs(sysDir);
    const mode = flags.mode || 'all';

    // 3. 系统级禁止子目录副本技能/.agents
    for (const badSub of ['.agents', '.claude', '.codex']) {
      if (fs.existsSync(path.join(sysDir, badSub))) {
        errors.push(`[检查5-入口单源] 禁止在系统目录内重复存放 ${badSub}: ${sysName}/${badSub}`);
      }
    }

    // 4. 链接、盘符绝对路径与跨系统互引检查（Pre-check 1）
    const mdFiles = collectMarkdownFiles(sysDir);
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
        if (!resolved.toLowerCase().startsWith(sysDir.toLowerCase())) {
          errors.push(`[检查1-跨系统边界] 禁止跨出系统根目录或引用其他系统 (${link}): ${relFromRepo}`);
          continue;
        }
        if (!fs.existsSync(resolved)) {
          errors.push(`[检查1-断链] 引用目标不存在 (${link}): ${relFromRepo}`);
        }
      }

      // 现行规格文件名、YAML 头与占位词检查（检查2 / 检查5）
      if (relFromSys.startsWith('01_现行规格/') && path.basename(mdPath) !== '产品模块.md') {
        const base = path.basename(mdPath, '.md');
        if (FORBIDDEN_FILENAME_RE.test(base)) {
          errors.push(`[检查2-命名污染] 01_现行规格 文件名禁止带版本/日期/临时后缀: ${relFromRepo}`);
        }
        const { data, body, hasFrontmatter } = parseFrontmatter(content);
        if (!hasFrontmatter || data['状态'] !== '现行') {
          errors.push(`[检查2-头部状态] 01_现行规格 文档头部 状态 必须为 现行: ${relFromRepo}`);
        }
        const bodyNoSyncMarker = body.replace(/<!--[\s\S]*?-->/g, '');
        if (FORBIDDEN_PLACEHOLDER_RE.test(bodyNoSyncMarker)) {
          errors.push(`[检查5-正文占位] 01_现行规格 禁止残留“待确认/TBD/TODO”占位词: ${relFromRepo}`);
        }
        // 检查依据决策有效性
        const refs = Array.isArray(data['依据决策']) ? data['依据决策'] : [];
        for (const decId of refs) {
          const decDir = path.join(sysDir, '04_决策术语', '决策记录');
          const decFiles = fs.existsSync(decDir)
            ? fs.readdirSync(decDir).filter((f) => f.startsWith(decId) && f.endsWith('.md'))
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

      if (relFromSys.startsWith('04_决策术语/决策记录/') && path.basename(mdPath) !== '.gitkeep') {
        const { data, hasFrontmatter } = parseFrontmatter(content);
        const validStates = ['有效', '已被替代'];
        if (!hasFrontmatter || !validStates.includes(data['状态']) || !data['关联变更']) {
          errors.push(`[检查2-决策头] 决策文件缺少有效 YAML 状态或 关联变更: ${relFromRepo}`);
        }
        if (data['状态'] === '已被替代' && !data['替代决策']) {
          errors.push(`[检查2-决策头] 状态为 已被替代 时必须填写 替代决策: ${relFromRepo}`);
        }
      }
    }

    // 检查 01_现行规格/{模块名} 是否全部在产品模块表中登记
    const specRoot = path.join(sysDir, '01_现行规格');
    for (const entry of fs.readdirSync(specRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (!catalog.has(entry.name)) {
        errors.push(`[检查3-模块字典] 01_现行规格/${entry.name} 未登记在 产品模块.md 模块表中`);
      }
    }

    // 检查 03_需求变更 各包头部枚举
    for (const ch of changes) {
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

    // 检查 02_现行原型/{端型} 唯一入口、模块表对齐与作用域内气泡准入
    const targetChanges = resolveChangeTargets(changes, flags);
    const targetChangeIds = targetChanges ? new Set(targetChanges.map((c) => c.changeId)) : null;
    if (flags.change && targetChangeIds && isReservedChangeId(flags.change)) {
      targetChangeIds.add(flags.change);
    }

    for (const endDir of endDirs) {
      const endName = path.basename(endDir);
      const htmls = fs.readdirSync(endDir).filter((f) => f.endsWith('.html'));
      if (htmls.length !== 1 || htmls[0] !== 'index.html') {
        errors.push(`[检查3-唯一入口] ${sysName}/02_现行原型/${endName} 必须有且仅有唯一 index.html，当前: ${htmls.join(', ') || '无'}`);
      }

      const routesFile = path.join(endDir, 'src', 'routes.ts');
      if (!fs.existsSync(routesFile)) {
        errors.push(`[检查3-路由缺失] 缺少 ${sysName}/02_现行原型/${endName}/src/routes.ts`);
        continue;
      }
      const routes = parseRoutesFromFile(routesFile);
      const routeMap = new Map(routes.map((r) => [r.route, r]));
      const commentsByModule = collectModuleComments(endDir);

      for (const [modName, modData] of Object.entries(commentsByModule)) {
        const modMeta = catalog.get(modName);
        if (!modMeta) {
          errors.push(`[检查3-野生模块] comments/${modName}.json 未在 产品模块.md 中登记`);
          continue;
        }
        if (modMeta.initStatus === '待建库') continue;

        for (const item of modData.items || []) {
          if (item.deleted) continue;
          const rObj = routeMap.get(item.route);
          if (!rObj) {
            errors.push(`[检查3-断联路由] ${endName}/comments/${modName}.json 中 ${item.id} 指向不存在的路由 ${item.route}`);
            continue;
          }
          // 检查 data-comment-anchor 是否在页面源码真实存在（针对 [data-comment-anchor="..."] 格式）
          const anchorMatch = item.target?.selector?.match(/^\[data-comment-anchor="([^"]+)"\]$/);
          if (anchorMatch) {
            const pagePath = path.join(endDir, rObj.pageFile);
            if (!fs.existsSync(pagePath) || !readTextLF(pagePath).includes(anchorMatch[1])) {
              errors.push(`[检查3-断联锚点] ${modName}/${item.id} 锚点 ${anchorMatch[1]} 未在 ${rObj.pageFile} 中找到`);
            }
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
                if (!dep || dep.status !== '待回复') {
                  errors.push(`[检查3-外部依赖缺失] ${modName}/${item.id} 状态为 question，但未在所在变更包 待确认.md 中登记有效的 待回复 DEP编号`);
                } else {
                  warnings.push(`[豁免提醒] ${item.changeId} 下 ${modName}/${item.id} 凭 ${item.depId} (待回复) 临时豁免通过 sync`);
                }
              }
            }
          }
        }
      }
    }
    // archive 模式下，检查目标变更包 待确认.md 是否仍有 待回复 项
    if (mode === 'archive' && targetChanges) {
      for (const ch of targetChanges) {
        const chDeps = depsByChange.get(ch.changeId);
        if (!chDeps) continue;
        for (const dep of chDeps.values()) {
          if (dep.status === '待回复') {
            if (!/^cmt-/.test(dep.bubbleId || '')) {
              const briefQ = String(dep.question || '').replace(/\s+/g, ' ').slice(0, 40);
              errors.push(
                `[检查3-归档拦截] ${ch.changeId}/待确认.md 中 ${dep.depId}（无关联气泡全局项：${briefQ}）仍为 待回复，请补充结论销项后再归档`
              );
            } else {
              errors.push(
                `[检查3-归档拦截] ${ch.changeId}/待确认.md 中 ${dep.depId}（关联气泡 ${dep.bubbleId} 尚未在原型确认）仍为 待回复，请确认销项后再归档`
              );
            }
          }
        }
      }
    }
  }

  return { errors, warnings };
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
    const scopedRoutes = scope ? scope.scopedRoutes : null;

    // 1. 校验每个端型的 app.bundle.js 指纹与 offline-data.js 一致性
    for (const endDir of endDirs) {
      const endName = path.basename(endDir);
      const bundlePath = path.join(endDir, 'app.bundle.js');
      const cssPath = path.join(endDir, 'app.css');
      const offlinePath = path.join(endDir, 'offline-data.js');

      if (!fs.existsSync(bundlePath) || !fs.existsSync(cssPath) || !fs.existsSync(offlinePath)) {
        errors.push(`[检查4-派生产物] ${sysName}/02_现行原型/${endName} 缺少编译或离线产物（请先运行 build.mjs）`);
        continue;
      }

      const bundleHead = readTextLF(bundlePath).split('\n')[0] || '';
      const fpMatch = bundleHead.match(/^\/\*\s*build:src=(sha256:[a-z0-9]+)\s*\*\//);
      const actualSrcFp = computeSrcFingerprint(endDir);
      if (!fpMatch || fpMatch[1] !== actualSrcFp) {
        errors.push(`[检查4-编译过期] ${sysName}/02_现行原型/${endName}/app.bundle.js 与当前 src/ 源码不一致，请重跑 build.mjs`);
      }

      const expectedOffline = buildOfflineDataContent(endDir);
      const actualOffline = readTextLF(offlinePath);
      if (expectedOffline !== actualOffline) {
        errors.push(`[检查4-数据包过期] ${sysName}/02_现行原型/${endName}/offline-data.js 与磁盘最新评论或变更单不一致，请刷新`);
      }

      const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
      const commentsByModule = collectModuleComments(endDir);
      for (const r of routes) {
        routeRegistry.set(`${endName}::${r.route}`, { endDir, routeObj: r, commentsByModule });
      }
    }

    // 2. 校验 01_现行规格/{模块名}/模块规格.md 下半段双哈希
    for (const [modName, modMeta] of catalog.entries()) {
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
        const reg = routeRegistry.get(`${sec.endType}::${sec.route}`);
        if (!reg) {
          errors.push(`[检查4-同步区路由悬空] ${modName}/模块规格.md 中 【${sec.endType}】${sec.route} 在原型 routes.ts 中不存在`);
          continue;
        }
        const expectedIn = computeRouteInputHash(reg.endDir, reg.routeObj, reg.commentsByModule);
        const expectedOut = sha256Tag(sec.bodyText);
        if ((!scopedRoutes || scopedRoutes.has(sec.route)) && sec.recordedInput !== expectedIn) {
          errors.push(`[检查4-输入哈希失配] ${modName} 路由 ${sec.route} 的原型源码或确认气泡已变化，请跑 sync 增量同步并 stamp-sync`);
        }
        if (sec.recordedOutput !== expectedOut) {
          errors.push(`[检查4-输出哈希失配] ${modName} 路由 ${sec.route} 同步区文本被手工修改，请恢复并由 sync 刷新`);
        }
      }

      // 反向检查原型路由是否遗漏进规格同步区
      for (const [key, reg] of routeRegistry.entries()) {
        if (reg.routeObj.module !== modName) continue;
        if (scopedRoutes && !scopedRoutes.has(reg.routeObj.route)) continue;
        const found = sections.some((s) => s.endType === path.basename(reg.endDir) && s.route === reg.routeObj.route);
        if (!found) {
          errors.push(`[检查4-漏同步路由] 模块 ${modName} 原型路由 ${reg.routeObj.route} 尚未同步至 模块规格.md 下半段`);
        }
      }
    }
  }

  return { errors };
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

    console.log(`=== 系统：${sysName} ===`);
    console.log(`模块字典 (${catalog.size}): ${[...catalog.entries()].map(([k, v]) => `${k}(${v.initStatus})`).join('、') || '无'}`);

    console.log(`变更区待外部确认：共 ${depTotal} 项，待回复 ${pendingDeps} 项`);

    // 统计气泡状态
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

  const pre = runPreCheck({ ...flags, mode: 'sync' });
  if (pre.warnings.length) {
    console.log('前置豁免提示:');
    pre.warnings.forEach((w) => console.log(`  ! ${w}`));
  }
  if (pre.errors.length) {
    console.error('Pre-check 未通过，请先修复以下阻塞项:');
    pre.errors.forEach((e) => console.error(`  x ${e}`));
    process.exit(1);
  }

  console.log(`目标变更 (${scope.targetChangeIds.size} 个): ${[...scope.targetChangeIds].join(', ')}`);

  // 比对路由级 input 哈希，列出 changed / unchanged / skipped 页面
  const endDirs = listEndDirs(sysDir);
  const catalog = parseModuleCatalog(sysDir);
  const specSectionsByMod = new Map();
  for (const modName of catalog.keys()) {
    const p = path.join(sysDir, '01_现行规格', modName, '模块规格.md');
    if (fs.existsSync(p)) {
      specSectionsByMod.set(modName, parseSyncSections(readTextLF(p)).sections);
    }
  }

  console.log('\n页面双哈希增量比对结果:');
  for (const endDir of endDirs) {
    const endName = path.basename(endDir);
    const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
    const commentsByModule = collectModuleComments(endDir);
    for (const r of routes) {
      if (scope && !scope.scopedRoutes.has(r.route)) {
        console.log(`  - [SKIPPED  ] ${r.module} | 【${endName}】${r.title} (${r.route}) -> 非本次目标变更路由`);
        continue;
      }
      const actualIn = computeRouteInputHash(endDir, r, commentsByModule);
      const sec = (specSectionsByMod.get(r.module) || []).find(
        (s) => s.endType === endName && s.route === r.route
      );
      const isSame = sec && sec.recordedInput === actualIn && sec.recordedOutput === sha256Tag(sec.bodyText);
      console.log(`  - [${isSame ? 'UNCHANGED' : 'CHANGED  '}] ${r.module} | 【${endName}】${r.title} (${r.route}) -> ${r.pageFile}`);
    }
  }
}

function cmdPromoteDraft(flags) {
  if (!flags.system) throw new Error('promote-draft 需要指定 --system <系统名>');
  if (!flags.change && !flags.sprint) {
    throw new Error('promote-draft 需要指定 --change <单号> 或 --sprint <Sprint>');
  }
  const sysDir = path.join(REPO_ROOT, flags.system);
  if (flags.change && isReservedChangeId(flags.change)) {
    console.log(`保留单号 ${flags.change} 无 03_需求变更 目录，跳过草稿转正与 变更摘要.md 生成。`);
    return;
  }
  const targets = resolveChangeTargets(readChanges(sysDir), flags) || [];
  if (targets.length === 0) {
    throw new Error(`未找到匹配变更单: ${flags.change || flags.sprint}`);
  }

  for (const target of targets) {
    autoResolveConfirmedDeps(sysDir, [target]);

    const draftPath = path.join(target.folderPath, '需求草稿.md');
    const summaryPath = path.join(target.folderPath, '变更摘要.md');
    let existingSummaryMeta = {};
    if (fs.existsSync(summaryPath)) {
      existingSummaryMeta = parseFrontmatter(readTextLF(summaryPath)).data;
    }

    let sprint = existingSummaryMeta['目标Sprint'] || target.sprint || '待排期';
    let draftMeta = {};
    let draftBody = '';
    if (fs.existsSync(draftPath)) {
      const parsed = parseFrontmatter(readTextLF(draftPath));
      draftMeta = parsed.data;
      draftBody = parsed.body;
      // 变更摘要.md 一旦存在，其 目标Sprint 为单源真值，不被停用草稿旧值覆盖
      if (!existingSummaryMeta['目标Sprint'] && draftMeta['目标Sprint']) {
        sprint = draftMeta['目标Sprint'];
      }
    }

    // 1. 提取 ### 3.1 新增或调整术语 写入 04_决策术语/术语与口径表.md
    const termSectionMatch = draftBody.match(/###\s+3\.1\s+新增或调整术语([\s\S]*?)(?=###\s+3\.2|$)/);
    const glossaryPath = path.join(sysDir, '04_决策术语', '术语与口径表.md');
    let glossaryText = fs.existsSync(glossaryPath)
      ? readTextLF(glossaryPath)
      : `# ${flags.system} - 术语与口径表\n\n| 术语/枚举 | 所属范畴 | 口径定义与计算规则 | 来源变更 |\n|---|---|---|---|\n`;

    let promotedTerms = 0;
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
        if (!glossaryText.includes(`| ${term} |`)) {
          glossaryText = glossaryText.trimEnd() + `\n| ${term} | ${cols[1]} | ${cols[2]} | \`${target.changeId}\` |\n`;
          promotedTerms++;
        }
      }
      if (promotedTerms > 0) writeTextLF(glossaryPath, glossaryText);
    }

    // 2. 提取 ### 3.2 关键决策 生成 DEC-*.md
    const decSectionMatch = draftBody.match(/###\s+3\.2\s+关键决策([\s\S]*)$/);
    const existingDecIds = Array.isArray(existingSummaryMeta['关联决策']) ? existingSummaryMeta['关联决策'] : [];
    const decIdSet = new Set(existingDecIds);
    if (decSectionMatch) {
      const decBlocks = decSectionMatch[1].split(/\n-\s+\*\*DEC-/).slice(1);
      for (const rawBlock of decBlocks) {
        const fullBlock = 'DEC-' + rawBlock;
        const headMatch = fullBlock.match(/^(DEC-[^｜\n]+)[｜|]([^\n*]+)\*\*/);
        if (!headMatch) continue;
        const decId = headMatch[1].trim();
        const decTitle = headMatch[2].trim();
        if (decTitle.includes('{决策主题}')) continue;
        const pick = (label) => {
          const m = fullBlock.match(new RegExp(`\\*\\*${label}\\*\\*[：:]\\s*([^\\n]+)`));
          return m ? m[1].trim() : '';
        };
        const safeTitle = decTitle.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 28);
        const decFile = path.join(sysDir, '04_决策术语', '决策记录', `${decId}-${safeTitle}.md`);
        if (!fs.existsSync(decFile)) {
          const content =
            serializeFrontmatter(
              {
                状态: '有效',
                关联变更: target.changeId,
                决策人: pick('决策人') || '产品经理',
                日期: pick('日期') || new Date().toISOString().slice(0, 10),
                依据: pick('依据') || target.changeId,
                影响范围: pick('影响范围') ? `[${pick('影响范围')}]` : '[]',
                替代决策: '',
              },
              ['状态', '关联变更', '决策人', '日期', '依据', '影响范围', '替代决策']
            ) +
            `# ${decId}：${decTitle}\n\n## 1. 背景与分歧\n- 来自变更单 \`${target.changeId}\` 澄清沉淀。\n\n## 2. 拍板结论\n${pick('结论与理由') || '详见依据。'}\n`;
          writeTextLF(decFile, content);
        }
        decIdSet.add(decId);
      }
    }
    const decIds = [...decIdSet];

    // 3. 收集受影响路由与模块并生成 变更摘要.md
    const modulesSet = new Set();
    const routesSet = new Set();
    for (const endDir of listEndDirs(sysDir)) {
      const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
      const commentsByModule = collectModuleComments(endDir);
      for (const r of routes) {
        if (r.changeId === target.changeId) {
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

    const summaryContent =
      serializeFrontmatter(
        {
          changeId: target.changeId,
          变更状态: '已同步主干',
          目标Sprint: sprint,
          影响模块: [...modulesSet],
          影响路由: [...routesSet],
          关联决策: decIds,
        },
        ['changeId', '变更状态', '目标Sprint', '影响模块', '影响路由', '关联决策']
      ) +
      `- **变更原因**：${reasonLine}\n`;

    writeTextLF(summaryPath, summaryContent);
    console.log(
      `已生成/更新 ${target.changeId}/变更摘要.md（目标Sprint=${sprint}，转正术语 ${promotedTerms} 条，决策 ${decIds.length} 条）。`
    );
  }
  for (const endDir of listEndDirs(sysDir)) {
    generateOfflineDataForEndDir(endDir);
  }
  console.log('已刷新 offline-data.js。');
}

function cmdStampSync(flags) {
  const systems = flags.system ? [flags.system] : listSystems(REPO_ROOT);
  let stampedCount = 0;

  for (const sysName of systems) {
    const sysDir = path.join(REPO_ROOT, sysName);
    const catalog = parseModuleCatalog(sysDir);
    const endDirs = listEndDirs(sysDir);
    const routeRegistry = new Map();
    const scope = resolveScopedRoutes(sysDir, flags);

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

      // 从后向前替换双哈希标记，保持偏移量稳定（若指定 --change/--sprint 则仅重签对应影响路由）
      for (let i = parsed.sections.length - 1; i >= 0; i--) {
        const sec = parsed.sections[i];
        if (scope && !scope.scopedRoutes.has(sec.route)) continue;
        const reg = routeRegistry.get(`${sec.endType}::${sec.route}`);
        if (!reg) continue;
        const inHash = computeRouteInputHash(reg.endDir, reg.routeObj, reg.commentsByModule);
        const outHash = sha256Tag(sec.bodyText);

        const modItems = reg.commentsByModule[reg.routeObj.module]?.items || [];
        const bodyIds = new Set(sec.bodyText.match(/\bcmt-[a-zA-Z0-9_-]+/g) || []);
        const itemPairs = modItems
          .filter((c) => !c.deleted && c.status === 'confirmed' && bodyIds.has(c.id))
          .sort((a, b) => String(a.id).localeCompare(String(b.id)))
          .map((c) => `${c.id}:${computeCommentFingerprint(c)}`);
        const itemsPart = itemPairs.length ? `,items=${itemPairs.join(';')}` : '';
        const newStamp = `<!-- sync:input=${inHash},output=${outHash}${itemsPart} -->`;

        const sectionChunk = text.slice(sec.absHeadingOffset, sec.absSectionEnd);
        const stampRe = /^<!--\s*sync:input=sha256:[^,]+,output=sha256:[^,\s>]+(?:,items=[^\s>]*)?\s*-->/m;
        let updatedChunk;
        if (stampRe.test(sectionChunk)) {
          updatedChunk = sectionChunk.replace(stampRe, newStamp);
        } else {
          updatedChunk = sectionChunk.replace(sec.headingLine, `${sec.headingLine}\n${newStamp}`);
        }
        text = text.slice(0, sec.absHeadingOffset) + updatedChunk + text.slice(sec.absSectionEnd);
        stampedCount++;
      }
      writeTextLF(specPath, text);
    }

    for (const endDir of endDirs) {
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
  autoResolveConfirmedDeps(sysDir, preTargets);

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

  const targets = resolveChangeTargets(readChanges(sysDir), flags) || [];
  if (targets.length === 0) throw new Error('未匹配到可归档的变更包');

  const today = new Date().toISOString().slice(0, 10);
  const sprintLabels = new Set();

  for (const ch of targets) {
    const summaryPath = path.join(ch.folderPath, '变更摘要.md');
    const draftPath = path.join(ch.folderPath, '需求草稿.md');
    if (!fs.existsSync(summaryPath)) {
      throw new Error(`变更 ${ch.changeId} 尚未运行 sync 生成 变更摘要.md，不可直接归档`);
    }

    const summaryParsed = parseFrontmatter(readTextLF(summaryPath));
    const sprint = summaryParsed.data['目标Sprint'] || 'unknown';
    sprintLabels.add(sprint);

    // 收集该单归档时点已确认气泡快照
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

    const headRev = hasGitHead() ? runGit(['rev-parse', '--short', 'HEAD']).stdout.trim() : 'uncommitted';
    const tagName = `prod-${sprint}`;
    const chDeps = [...parseChangeExternalDeps(ch.folderPath, ch.changeId).values()].map(
      (d) => `${d.depId}(${d.status})`
    );
    const snapshotContent =
      serializeFrontmatter(
        {
          changeId: ch.changeId,
          目标Sprint: sprint,
          生产基线标签: tagName,
          提交范围: headRev,
        },
        ['changeId', '目标Sprint', '生产基线标签', '提交范围']
      ) +
      `- **涉及页面与路由**：${(summaryParsed.data['影响路由'] || []).join('、') || '无'}\n` +
      `- **最终确认气泡规则清单（归档时点快照）**：\n${confirmedList.length ? confirmedList.join('\n') : '  - 本次无独立确认气泡'}\n` +
      `- **关联决策与外部确认销项**：决策 ${((summaryParsed.data['关联决策'] || []).join('、') || '无')}；外部确认 ${chDeps.length ? chDeps.join('、') : '无'}\n`;

    writeTextLF(path.join(ch.folderPath, '变更归档快照.md'), snapshotContent);

    // 更新 变更摘要.md 状态为 已归档
    summaryParsed.data['变更状态'] = '已归档';
    writeTextLF(
      summaryPath,
      serializeFrontmatter(summaryParsed.data, ['changeId', '变更状态', '目标Sprint', '影响模块', '影响路由', '关联决策']) +
        summaryParsed.body
    );

    // 删除过时 需求草稿.md
    if (fs.existsSync(draftPath)) fs.unlinkSync(draftPath);

    // 移入 05_历史归档/已合并变更/
    const archiveDest = path.join(sysDir, '05_历史归档', '已合并变更', `${today}-${ch.folderName}`);
    fs.mkdirSync(path.dirname(archiveDest), { recursive: true });
    fs.renameSync(ch.folderPath, archiveDest);
    console.log(`已归档: ${ch.folderName} -> ${path.relative(REPO_ROOT, archiveDest)}`);
  }

  for (const endDir of listEndDirs(sysDir)) {
    generateOfflineDataForEndDir(endDir);
  }

  // 打生产基线标签
  if (hasGitHead()) {
    for (const sp of sprintLabels) {
      if (!sp || sp === '待排期') continue;
      const tag = `prod-${sp}`;
      const res = runGit(['tag', '-f', tag]);
      if (res.status === 0) console.log(`已在当前 HEAD 打生产基线标签: ${tag}`);
    }
  } else {
    console.log(`提示：当前本地 Git 尚无 commit，提交后请补打标签: ${[...sprintLabels].map((s) => `git tag prod-${s}`).join(' ; ')}`);
  }
}

async function cmdInitSystem(positional, flags) {
  const systemName = positional[0] || flags.system;
  if (!systemName) throw new Error('用法: node cli.mjs init-system <系统名> [--ends 管理后台]');
  const ends = flags.ends ? String(flags.ends).split(',').map((s) => s.trim()).filter(Boolean) : ['管理后台'];
  const sysDir = createNewSystemSkeleton({ repoRoot: REPO_ROOT, toolsDir: TOOLS_DIR, systemName, ends });
  for (const endDir of listEndDirs(sysDir)) {
    await buildEndDir(endDir);
  }
  cmdStampSync({ system: systemName });
  console.log(`已成功初始化并编译系统骨架: ${systemName}`);
}

async function main() {
  const argv = process.argv.slice(2);
  const sub = argv[0];
  const { flags, positional } = parseCliFlags(argv.slice(1));

  switch (sub) {
    case 'status':
      cmdStatus(flags);
      break;
    case 'pre-check': {
      const { errors, warnings } = runPreCheck(flags);
      warnings.forEach((w) => console.log(`! ${w}`));
      if (errors.length) {
        console.error(`Pre-check 发现 ${errors.length} 项问题:`);
        errors.forEach((e) => console.error(`  x ${e}`));
        process.exit(1);
      }
      console.log('Pre-check 全部通过。');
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
      cmdStampSync(flags);
      break;
    case 'archive':
      cmdArchive(flags);
      break;
    case 'init-system':
      await cmdInitSystem(positional, flags);
      break;
    default:
      console.log(`用法: node .agents/tools/opsx-cli/cli.mjs <status|pre-check|post-check|sync-prep|promote-draft|stamp-sync|archive|init-system> [参数]`);
      process.exit(sub ? 1 : 0);
  }
}

main().catch((err) => {
  console.error(`执行失败: ${err.message}`);
  process.exit(1);
});
