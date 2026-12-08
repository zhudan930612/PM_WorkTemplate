import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TOOLS_DIR,
  computeSrcFingerprint,
  normalizeLF,
  parseCliFlags,
  readTextLF,
  resolveTargetEndDirs,
  sha256Tag,
  writeTextLF,
} from '../lib/shared.mjs';
import { generateOfflineDataForEndDir } from './generate-offline-data.mjs';

const requireFromTools = createRequire(path.join(TOOLS_DIR, 'package.json'));
const esbuild = requireFromTools('esbuild');
const postcss = requireFromTools('postcss');
const tailwindcss = requireFromTools('tailwindcss');
const autoprefixer = requireFromTools('autoprefixer');

export async function buildEndDir(endDir) {
  const entryTsx = path.join(endDir, 'src', 'entry.tsx');
  const stylesCss = path.join(endDir, 'src', 'styles.css');
  if (!fs.existsSync(entryTsx)) {
    throw new Error(`缺少入口文件: ${path.relative(REPO_ROOT, entryTsx)}`);
  }

  // 1. 先计算源码指纹并生成带 src + out 双校验头的 IIFE 包，保证 file:// 下零 CORS 报错
  const srcHash = computeSrcFingerprint(endDir);
  const bundleOut = path.join(endDir, 'app.bundle.js');

  const esbuildRes = await esbuild.build({
    entryPoints: [entryTsx],
    outfile: bundleOut,
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    target: ['chrome110', 'edge110'],
    jsx: 'automatic',
    sourcemap: false,
    minify: false,
    nodePaths: [path.join(TOOLS_DIR, 'node_modules')],
    alias: {
      '@': path.join(endDir, 'src'),
    },
    define: {
      'process.env.NODE_ENV': '"production"',
    },
  });

  const bundleBody = normalizeLF(esbuildRes.outputFiles?.[0]?.text || '');
  const bundleOutHash = sha256Tag(bundleBody);
  writeTextLF(bundleOut, `/* build:src=${srcHash},out=${bundleOutHash} */\n${bundleBody}`);

  // 2. 使用本地 PostCSS + Tailwind 编程式编译样式并写入 src + out 双校验头
  const cssOut = path.join(endDir, 'app.css');
  const rawCss = fs.existsSync(stylesCss)
    ? readTextLF(stylesCss)
    : '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n';
  const twConfig = {
    content: [
      path.join(endDir, 'index.html').replace(/\\/g, '/'),
      path.join(endDir, 'src/**/*.{ts,tsx,js,jsx}').replace(/\\/g, '/'),
    ],
    theme: {
      extend: {},
    },
    plugins: [],
  };
  const cssResult = await postcss([tailwindcss(twConfig), autoprefixer()]).process(rawCss, {
    from: stylesCss,
    to: cssOut,
  });
  const cssBody = normalizeLF(cssResult.css);
  const cssOutHash = sha256Tag(cssBody);
  writeTextLF(cssOut, `/* build:src=${srcHash},out=${cssOutHash} */\n${cssBody}`);

  // 3. 单向刷新 offline-data.js
  generateOfflineDataForEndDir(endDir);

  return {
    endDir,
    srcHash,
    bundleOut,
    cssOut,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const { flags } = parseCliFlags(process.argv.slice(2));
  const targetDirs = resolveTargetEndDirs(flags);
  if (targetDirs.length === 0) {
    console.log('未找到需要编译的端型目录。');
    process.exit(0);
  }
  for (const dir of targetDirs) {
    if (!fs.existsSync(path.join(dir, 'src', 'entry.tsx'))) continue;
    const res = await buildEndDir(dir);
    console.log(
      `编译完成: ${path.relative(REPO_ROOT, res.endDir)} (${res.srcHash.slice(0, 19)}...)`
    );
  }
}
