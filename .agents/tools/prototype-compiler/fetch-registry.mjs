import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, isPathInside, parseCliFlags, readTextLF, writeTextLF } from '../lib/shared.mjs';

const DEFAULT_UTILS = `import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
`;

async function main() {
  const { flags } = parseCliFlags(process.argv.slice(2));
  if (!flags.endDir || !flags.component) {
    console.error('用法: node fetch-registry.mjs --end-dir <端型目录> --component <组件名> [--registry shadcn]');
    process.exit(1);
  }

  const endDir = path.resolve(REPO_ROOT, flags.endDir);
  if (!isPathInside(REPO_ROOT, endDir)) {
    throw new Error(`端型目录越出仓库边界: ${flags.endDir}`);
  }
  const specPath = path.join(endDir, '设计规范', '底座版本.json');
  if (!fs.existsSync(specPath)) {
    throw new Error(`找不到端型底座规范: ${specPath}`);
  }

  const spec = JSON.parse(readTextLF(specPath));
  const registryName = flags.registry || 'shadcn';
  const urlTemplate =
    spec.registries?.[registryName] || 'https://ui.shadcn.com/r/styles/new-york/{name}.json';
  const url = urlTemplate.replace('{name}', encodeURIComponent(flags.component));

  console.log(`正在从官方 Registry JSON 拉取组件 ${flags.component}: ${url}`);
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`拉取 Registry 失败 (${resp.status} ${resp.statusText}): ${url}`);
  }
  const item = await resp.json();

  // 先整批校验写入目标，防止路径穿越与部分写盘
  const plannedWrites = [];
  for (const file of item.files || []) {
    const fileName = path.basename(String(file.path || ''));
    const rawTarget = file.target
      ? String(file.target).replace(/^components\/ui\//, 'src/components/ui/')
      : `src/components/ui/${fileName}`;
    const targetAbs = path.resolve(endDir, rawTarget);
    if (!isPathInside(endDir, targetAbs) || targetAbs === path.resolve(endDir)) {
      throw new Error(`Registry 返回非法目标路径，已拦截写入: ${file.target || file.path}`);
    }
    const relPath = path.relative(endDir, targetAbs).replace(/\\/g, '/');
    const rewrittenContent = String(file.content || '')
      .replace(/@\/registry\/[^/]+\/ui\//g, '@/components/ui/')
      .replace(/@\/registry\/[^/]+\/lib\//g, '@/lib/');
    plannedWrites.push({ targetAbs, relPath, rewrittenContent });
  }

  const utilsPath = path.join(endDir, 'src', 'lib', 'utils.ts');
  if (!fs.existsSync(utilsPath)) {
    writeTextLF(utilsPath, DEFAULT_UTILS);
  }

  const writtenPaths = [];
  for (const w of plannedWrites) {
    writeTextLF(w.targetAbs, w.rewrittenContent);
    writtenPaths.push(w.relPath);
  }

  if (!Array.isArray(spec.components)) spec.components = [];
  const exists = spec.components.find((c) => c.name === flags.component);
  if (!exists) {
    spec.components.push({
      name: flags.component,
      source: registryName,
      path: writtenPaths[0] || `src/components/ui/${flags.component}.tsx`,
      note: item.description || `${registryName} 官方 Registry 原版组件`,
    });
  }
  writeTextLF(specPath, JSON.stringify(spec, null, 2) + '\n');

  console.log(`已写入组件文件: ${writtenPaths.join(', ')}`);
  console.log(`已登记到: ${path.relative(REPO_ROOT, specPath)}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
