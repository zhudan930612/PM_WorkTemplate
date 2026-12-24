import fs from 'node:fs';
import path from 'node:path';
import { readTextLF } from '../lib/shared.mjs';

export function resolveDepFilePath(changeFolderPath) {
  const preferred = path.join(changeFolderPath, '待沟通.md');
  if (fs.existsSync(preferred)) return preferred;
  const legacy = path.join(changeFolderPath, '待确认.md');
  if (fs.existsSync(legacy)) return legacy;
  return preferred;
}

export function parseChangeExternalDeps(changeFolderPath, changeId = '') {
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
