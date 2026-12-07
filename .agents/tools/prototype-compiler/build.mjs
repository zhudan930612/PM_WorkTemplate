import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  REPO_ROOT,
  TOOLS_DIR,
  computeSrcFingerprint,
  parseCliFlags,
  readTextLF,
  resolveTargetEndDirs,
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

  // 1. 先计算源码指纹并写入 IIFE 包首行，保证 file:// 下零 CORS 报错
  const srcHash = computeSrcFingerprint(endDir);
  const bundleOut = path.join(endDir, 'app.bundle.js');

  await esbuild.build({
    entryPoints: [entryTsx],
    outfile: bundleOut,
    bundle: true,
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
    banner: {
      js: `/* build:src=${srcHash} */`,
    },
  });

  // 2. 使用本地 PostCSS + Tailwind 编程式编译样式（业务端无需 tailwind.config / node_modules）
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
  writeTextLF(cssOut, cssResult.css);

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
