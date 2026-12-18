import { numberReview } from '../lib/review-numbers.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  collectModuleComments,
  parseCliFlags,
  parseRoutesFromFile,
  readArchivedChanges,
  readChanges,
  readTextLF,
  resolveTargetEndDirs,
  writeTextLF,
} from '../lib/shared.mjs';

function collectSyncedCommentMeta(systemDir) {
  const specRoot = path.join(systemDir, '01_现行规格');
  if (!fs.existsSync(specRoot)) return { syncedCommentIds: [], syncedCommentFingerprints: {} };
  const syncedIds = new Set();
  const syncedCommentFingerprints = {};
  const entries = fs.readdirSync(specRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const dir of entries) {
    const modSpecPath = path.join(specRoot, dir.name, '模块规格.md');
    if (!fs.existsSync(modSpecPath)) continue;
    const text = readTextLF(modSpecPath);
    const startIdx = text.indexOf('<!-- AUTO-SYNC:START');
    const endIdx = text.indexOf('<!-- AUTO-SYNC:END');
    const syncSection =
      startIdx !== -1 && endIdx > startIdx ? text.slice(startIdx, endIdx) : text;
    const matches = syncSection.match(/\bcmt-[a-zA-Z0-9_-]+/g) || [];
    for (const id of matches) syncedIds.add(id);
    const stampRe = /<!--\s*sync:([^>]+?)\s*-->/g;
    for (const m of syncSection.matchAll(stampRe)) {
      const itemsMatch = String(m[1] || '').match(/(?:^|,)items=([^,\s>]+)/);
      if (!itemsMatch) continue;
      const pairs = itemsMatch[1].split(';').filter(Boolean);
      for (const pair of pairs) {
        const sepIdx = pair.indexOf(':');
        if (sepIdx > 0) {
          const id = pair.slice(0, sepIdx);
          const fp = pair.slice(sepIdx + 1);
          if (id && fp) syncedCommentFingerprints[id] = fp;
        }
      }
    }
  }
  return { syncedCommentIds: Array.from(syncedIds).sort(), syncedCommentFingerprints };
}

function readTaskCatalogs(systemDir) {
  const root = path.join(systemDir, '06_日常事务', '版本排期');
  if (!fs.existsSync(root)) return [];
  const catalogs = fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(root, entry.name, '开发任务.json'))
    .filter(file => fs.existsSync(file))
    .map(file => JSON.parse(readTextLF(file)));
  const tasks = catalogs.flatMap(group => group.tasks);
  // Resolve against the declared variants only, independent of batch order.
  // Never silently drop a linked example when its source is moved or renamed.
  for (const task of tasks) {
    for (const ref of task.sceneRefs || []) {
      const sources = tasks.filter(t => t.end === task.end && t.id === ref.task);
      const scenes = sources[0]?.scenes?.filter(s => s.page === ref.page) || [];
      if (sources.length !== 1 || !scenes.length || ref.states?.some(key => !scenes.some(s => s.state === key))) {
        throw new Error(`请检查 ${task.end} 任务 ${task.id} 的关联场景，无法唯一找到 ${ref.task} / ${ref.page} / ${ref.states?.join('、') || '全部场景'}`);
      }
    }
  }
  return catalogs;
}

const ledgerPath = dir => path.join(dir, 'review-numbering.json');
function readLedger(dir) {
  const file = ledgerPath(dir);
  return fs.existsSync(file) ? JSON.parse(readTextLF(file)) : {};
}
function saveLedger(dir, ledger) {
  const file = ledgerPath(dir);
  const text = JSON.stringify(ledger, null, 2) + '\n';
  if (!fs.existsSync(file) || readTextLF(file) !== text) writeTextLF(file, text);
}

export function buildOfflineDataContent(endDir, persist = false) {
  const endType = path.basename(endDir);
  const systemDir = path.resolve(endDir, '..', '..');
  const systemName = path.basename(systemDir);
  const routes = parseRoutesFromFile(path.join(endDir, 'src', 'routes.ts'));
  const activeChanges = readChanges(systemDir).map((c) => ({
    changeId: c.changeId,
    title: c.title,
    status: c.status,
    sprint: c.sprint,
    mergeStage: c.status === '已同步主干' ? 'synced' : 'draft',
  }));
  const archivedChanges = readArchivedChanges(systemDir).map((c) => ({
    changeId: c.changeId,
    title: c.title,
    status: c.status,
    sprint: c.sprint,
    mergeStage: 'archived',
  }));
  const changes = [...activeChanges, ...archivedChanges];
  const commentsByModule = collectModuleComments(endDir);
  const { syncedCommentIds, syncedCommentFingerprints } = collectSyncedCommentMeta(systemDir);

  const payload = {
    schemaVersion: 1,
    systemName,
    endType,
    taskCatalogs: readTaskCatalogs(systemDir),
    routes,
    changes,
    syncedCommentIds,
    syncedCommentFingerprints,
    commentsByModule,
  };

  payload.numbering = numberReview(payload, commentsByModule, readLedger(endDir)).ledger;
  if (persist) saveLedger(endDir, payload.numbering);
  return `// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY\nwindow.__PROTOTYPE_DATA__ = ${JSON.stringify(payload, null, 2)};\n`;
}

export function generateOfflineDataForEndDir(endDir) {
  const outPath = path.join(endDir, 'offline-data.js');
  const content = buildOfflineDataContent(endDir, true);
  writeTextLF(outPath, content);
  return outPath;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const { flags } = parseCliFlags(process.argv.slice(2));
  const targetDirs = resolveTargetEndDirs(flags);
  if (targetDirs.length === 0) {
    console.log('未找到可生成 offline-data.js 的端型目录。');
    process.exit(0);
  }
  for (const dir of targetDirs) {
    if (!fs.existsSync(path.join(dir, 'src', 'routes.ts'))) continue;
    const out = generateOfflineDataForEndDir(dir);
    console.log(`已生成离线数据包: ${path.relative(REPO_ROOT, out)}`);
  }
}
