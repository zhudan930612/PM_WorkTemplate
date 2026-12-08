import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  TOOLS_DIR,
  parseRoutesFromFile,
  readTextLF,
  writeTextLF,
} from '../lib/shared.mjs';

const CLI_PATH = path.join(TOOLS_DIR, 'opsx-cli', 'cli.mjs');
const BUILD_PATH = path.join(TOOLS_DIR, 'prototype-compiler', 'build.mjs');

function runNode(scriptPath, args, repoRoot, extraEnv = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    env: { ...process.env, OPSX_REPO_ROOT: repoRoot, ...extraEnv },
  });
}

function runGit(args, repoRoot) {
  return spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
}

function mustPass(res, label) {
  assert.equal(
    res.status,
    0,
    `${label} 预期退出码 0，实际 ${res.status}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`
  );
  return `${res.stdout}\n${res.stderr}`;
}

function mustFail(res, expectedText, label) {
  assert.notEqual(
    res.status,
    0,
    `${label} 预期失败阻断，但实际退出码为 0\nSTDOUT:\n${res.stdout}`
  );
  const combined = `${res.stdout}\n${res.stderr}`;
  if (expectedText) {
    assert.ok(
      combined.includes(expectedText),
      `${label} 报错信息未包含 "${expectedText}"\n实际输出:\n${combined}`
    );
  }
  return combined;
}

function main() {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'opsx-selftest-'));
  console.log(`运行隔离回归测试，临时目录: ${tmpRoot}`);

  try {
    // 1. 验证 cli.mjs 不在顶层静态导入 build.mjs（未装 esbuild 时只读命令可启动）
    const cliSource = readTextLF(CLI_PATH);
    assert.ok(
      !/^\s*import\s+[^;]*build\.mjs/m.test(cliSource),
      'cli.mjs 禁止顶层静态导入 build.mjs'
    );

    // 2. 验证 parseRoutesFromFile 拒绝执行表达式
    const badRoutesPath = path.join(tmpRoot, 'bad-routes.ts');
    writeTextLF(badRoutesPath, `export const ROUTES = [ (() => { globalThis.__hacked = true; return {}; })() ];`);
    assert.throws(() => parseRoutesFromFile(badRoutesPath), /禁止|错误/);
    assert.equal(globalThis.__hacked, undefined);

    // 初始化隔离 Git 仓与基础入口
    mustPass(runGit(['init', '-b', 'main'], tmpRoot), 'git init');
    mustPass(runGit(['config', 'user.email', 'test@example.com'], tmpRoot), 'git config email');
    mustPass(runGit(['config', 'user.name', 'Test'], tmpRoot), 'git config name');
    writeTextLF(path.join(tmpRoot, 'AGENTS.md'), '# 测试产品线\n');
    writeTextLF(path.join(tmpRoot, 'CLAUDE.md'), '@AGENTS.md\n');
    fs.mkdirSync(path.join(tmpRoot, '.agents', 'skills'), { recursive: true });

    // 3. init-system 创建测试系统并校验基线 lint/post-check
    mustPass(runNode(CLI_PATH, ['init-system', 'DemoSys'], tmpRoot), 'init-system DemoSys');
    mustPass(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), 'baseline lint');
    mustPass(runNode(CLI_PATH, ['post-check', '--system', 'DemoSys'], tmpRoot), 'baseline post-check');

    // 提交初始基线
    mustPass(runGit(['add', '-A'], tmpRoot), 'git add baseline');
    mustPass(runGit(['commit', '-m', 'init'], tmpRoot), 'git commit baseline');

    // 4. S4 阻断测试 & S5 歧义匹配 / 待排期禁止
    const draftPendingDir = path.join(tmpRoot, 'DemoSys', '03_需求变更', '0004-阻断测试');
    writeTextLF(
      path.join(draftPendingDir, '需求草稿.md'),
      `---\nchangeId: 0004-阻断测试\n变更状态: 设计中\n目标Sprint: 待排期\n---\n# 阻断测试\n\n## 1. 背景与目标\n- 测试。\n`
    );
    const commentFile = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台', 'comments', '核心概览.json');
    const cmtJson = JSON.parse(readTextLF(commentFile));
    cmtJson.items.push({
      id: 'cmt-0004-01',
      route: '#/overview',
      target: { selector: 'main h1', label: '标题' },
      title: '未确认规则',
      body: '1. 待审测试规则。',
      changeId: '0004-阻断测试',
      status: 'pending',
      author: 'AI',
      ruleRefs: [],
      depId: '',
      basis: null,
      reviewReason: '',
      deleted: false,
      updatedAt: '2026-12-07T00:00:00.000Z',
    });
    writeTextLF(commentFile, JSON.stringify(cmtJson, null, 2) + '\n');
    mustFail(
      runNode(CLI_PATH, ['promote-draft', '--system', 'DemoSys', '--change', '0004-阻断测试'], tmpRoot),
      '存在未确认气泡',
      'S4 promote-draft 阻断'
    );
    mustFail(
      runNode(CLI_PATH, ['sync-prep', '--system', 'DemoSys', '--sprint', '待排期'], tmpRoot),
      '待排期',
      'S5 禁止 --sprint 待排期'
    );

    // 歧义前缀测试
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0005-01-a', '需求草稿.md'),
      `---\nchangeId: 0005-01-a\n变更状态: 设计中\n目标Sprint: 2026-S01\n---\n# 子包1\n`
    );
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0005-02-b', '需求草稿.md'),
      `---\nchangeId: 0005-02-b\n变更状态: 设计中\n目标Sprint: 2026-S01\n---\n# 子包2\n`
    );
    mustFail(
      runNode(CLI_PATH, ['sync-prep', '--system', 'DemoSys', '--change', '0005'], tmpRoot),
      '存在歧义',
      'S5 歧义前缀拒绝'
    );

    // 清理 0004 / 0005 后测试 S1 + S2 + S3 + 术语更新 + S7 + S8
    fs.rmSync(draftPendingDir, { recursive: true, force: true });
    fs.rmSync(path.join(tmpRoot, 'DemoSys', '03_需求变更', '0005-01-a'), { recursive: true, force: true });
    fs.rmSync(path.join(tmpRoot, 'DemoSys', '03_需求变更', '0005-02-b'), { recursive: true, force: true });
    cmtJson.items = [];

    // 5. S1：同页 0001(设计中,已确认) 与 0002(待同步,已确认)
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0001-导出优化', '需求草稿.md'),
      `---\nchangeId: 0001-导出优化\n变更状态: 设计中\n目标Sprint: 2026-S01\n---\n# 导出优化\n\n## 1. 背景与目标\n- 优化导出。\n\n## 待沉淀术语与决策\n### 3.1 新增或调整术语\n| 术语/枚举 | 所属范畴 | 口径定义与计算规则 |\n|---|---|---|\n| \`测试术语\` | 口径 | 新口径定义V2 |\n\n### 3.2 关键决策\n- **DEC-0001-01｜导出范围**\n  - **决策人**：产品经理\n  - **日期**：2026-12-07\n  - **依据**：调研\n  - **影响范围**：核心概览\n  - **结论与理由**：按条件导出。\n`
    );
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0002-概览增强', '需求草稿.md'),
      `---\nchangeId: 0002-概览增强\n变更状态: 设计中\n目标Sprint: 2026-S01\n---\n# 概览增强\n\n## 1. 背景与目标\n- 增强概览。\n\n## 待沉淀术语与决策\n### 3.1 新增或调整术语\n| 术语/枚举 | 所属范畴 | 口径定义与计算规则 |\n|---|---|---|\n| \`测试术语\` | 口径 | 初版定义V1 |\n\n### 3.2 关键决策\n- **DEC-0002-01｜概览决策**\n  - **决策人**：产品经理\n  - **日期**：2026-12-07\n  - **依据**：调研\n  - **影响范围**：核心概览\n  - **结论与理由**：保留卡片。\n`
    );

    cmtJson.items = [
      {
        id: 'cmt-0001-01',
        route: '#/overview',
        target: { selector: 'main h1', label: '工作台标题' },
        title: '0001规则',
        body: '1. 导出上限5000条。',
        changeId: '0001-导出优化',
        status: 'confirmed',
        author: 'PM',
        ruleRefs: [],
        depId: '',
        basis: { route: '#/overview', title: '0001规则', source: 'human-confirm', ruleRefs: [] },
        reviewReason: '',
        deleted: false,
        updatedAt: '2026-12-07T00:00:00.000Z',
      },
      {
        id: 'cmt-0002-01',
        route: '#/overview',
        target: { selector: 'main h1', label: '工作台标题' },
        title: '0002规则',
        body: '1. 展示最新待办。',
        changeId: '0002-概览增强',
        status: 'confirmed',
        author: 'PM',
        ruleRefs: [],
        depId: '',
        basis: { route: '#/overview', title: '0002规则', source: 'human-confirm', ruleRefs: [] },
        reviewReason: '',
        deleted: false,
        updatedAt: '2026-12-07T00:00:00.000Z',
      },
    ];
    writeTextLF(commentFile, JSON.stringify(cmtJson, null, 2) + '\n');

    // 先同步 0002（此时 0001 是 设计中）
    mustPass(runNode(CLI_PATH, ['promote-draft', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot), 'promote 0002');
    const overviewSpecPath = path.join(tmpRoot, 'DemoSys', '01_现行规格', '核心概览', '模块规格.md');
    let specContent = readTextLF(overviewSpecPath);
    // 同步时写入 cmt-0002-01，且含反引号合法枚举 `待确认`
    specContent = specContent.replace(
      '- **交互与规则**：暂无额外隐性规则（0 条气泡）。',
      '- **交互与规则**：支持状态枚举 `待确认`；新增已确认气泡 `cmt-0002-01`。'
    );
    writeTextLF(overviewSpecPath, specContent);
    mustPass(runNode(BUILD_PATH, ['--system', 'DemoSys'], tmpRoot), 'build after 0002');
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot), 'stamp 0002');
    mustPass(runNode(CLI_PATH, ['post-check', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot), 'post-check 0002');

    // S1 验证：对 0001 跑 sync-prep，必须判为 [CHANGED  ]
    const prep0001 = mustPass(runNode(CLI_PATH, ['sync-prep', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'S1 sync-prep 0001');
    assert.ok(prep0001.includes('[CHANGED  ]'), 'S1 失败：0001 未判为 CHANGED');

    // 再同步 0001 并验证同名术语更新
    const promo0001 = mustPass(runNode(CLI_PATH, ['promote-draft', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'promote 0001');
    assert.ok(promo0001.includes('更新已有术语口径 [测试术语]'), '同名术语调整未触发更新');
    const glossaryText = readTextLF(path.join(tmpRoot, 'DemoSys', '04_决策术语', '术语与口径表.md'));
    assert.ok(glossaryText.includes('新口径定义V2'), '术语表未更新为新口径');

    specContent = readTextLF(overviewSpecPath).replace('`cmt-0002-01`。', '`cmt-0002-01`、`cmt-0001-01`。');
    writeTextLF(overviewSpecPath, specContent);
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'stamp 0001');
    mustPass(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), 'lint after 0001 & 0002 (含反引号枚举)');

    // 6. S2：页面导入的本地组件改动后必须影响输入哈希
    const widgetPath = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台', 'src', 'components', 'demo-widget.tsx');
    const overviewTsxPath = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台', 'src', 'pages', 'overview.tsx');
    writeTextLF(widgetPath, `export function DemoWidget() { return <span>v1</span>; }\n`);
    writeTextLF(
      overviewTsxPath,
      `import { DemoWidget } from '@/components/demo-widget';\n` + readTextLF(overviewTsxPath).replace('</p>', '<DemoWidget /></p>')
    );
    mustPass(runNode(BUILD_PATH, ['--system', 'DemoSys'], tmpRoot), 'build with widget');
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'stamp with widget');
    // 修改子组件
    writeTextLF(widgetPath, `export function DemoWidget() { return <span>v2</span>; }\n`);
    mustFail(
      runNode(CLI_PATH, ['post-check', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot),
      '输入哈希失配',
      'S2 子组件变更未触发哈希失配'
    );
    // 还原/重签恢复绿色
    mustPass(runNode(BUILD_PATH, ['--system', 'DemoSys'], tmpRoot), 'rebuild widget v2');
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'restamp widget v2');

    // 7. S3：0 气泡变更通过 data-change-id 进入作用域
    const pureUiDir = path.join(tmpRoot, 'DemoSys', '03_需求变更', '0003-纯界面');
    writeTextLF(
      path.join(pureUiDir, '需求草稿.md'),
      `---\nchangeId: 0003-纯界面\n变更状态: 设计中\n目标Sprint: 2026-S02\n---\n# 纯界面微调\n\n## 1. 背景与目标\n- 微调按钮。\n`
    );
    writeTextLF(widgetPath, `export function DemoWidget() { return <span data-change-id="0003-纯界面">v3</span>; }\n`);
    const prep0003 = mustPass(runNode(CLI_PATH, ['sync-prep', '--system', 'DemoSys', '--change', '0003-纯界面'], tmpRoot), 'S3 sync-prep 0003');
    assert.ok(prep0003.includes('[CHANGED  ] 核心概览'), 'S3 0 气泡 data-change-id 未命中作用域');

    // 8. S7：对 0002 执行 unsync 闭环
    const unsyncPrep = mustPass(
      runNode(CLI_PATH, ['unsync', '--system', 'DemoSys', '--change', '0002-概览增强', '--step', 'prep'], tmpRoot),
      'S7 unsync prep'
    );
    assert.ok(unsyncPrep.includes('DEC-0002-01'));
    // 移除 0002 气泡与正文引用
    cmtJson.items = cmtJson.items.filter((x) => x.changeId !== '0002-概览增强');
    writeTextLF(commentFile, JSON.stringify(cmtJson, null, 2) + '\n');
    writeTextLF(overviewSpecPath, readTextLF(overviewSpecPath).replace('`cmt-0002-01`、', ''));
    mustPass(
      runNode(CLI_PATH, ['unsync', '--system', 'DemoSys', '--change', '0002-概览增强', '--step', 'finish'], tmpRoot),
      'S7 unsync finish'
    );
    const dec2File = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录'))
      .find((f) => f.startsWith('DEC-0002-01'));
    assert.ok(
      readTextLF(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录', dec2File)).includes('状态: 已废止'),
      'S7 DEC 未置为已废止'
    );

    // 9. S8：归档只读保护与 tag-prod 分离校验
    // 先清理测试用 0003 保持只有 0001，验证 archive 拒绝 待排期 & 脏工作区拒绝 tag-prod
    fs.rmSync(pureUiDir, { recursive: true, force: true });
    writeTextLF(widgetPath, `export function DemoWidget() { return <span>v3</span>; }\n`);
    mustPass(runNode(BUILD_PATH, ['--system', 'DemoSys'], tmpRoot), 'rebuild before archive');
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'stamp before archive');
    mustPass(runNode(CLI_PATH, ['archive', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'archive 0001');
    // 工作区未提交时 tag-prod 必失败
    mustFail(runNode(CLI_PATH, ['tag-prod', '--sprint', '2026-S01'], tmpRoot), '工作区存在未提交改动', 'S8 脏工作区打标阻断');
    // 提交后干净 main 上 tag-prod 成功，再重复执行拒绝覆盖
    mustPass(runGit(['add', '-A'], tmpRoot), 'git add archive');
    mustPass(runGit(['commit', '-m', 'archive 0001'], tmpRoot), 'git commit archive');
    mustPass(runNode(CLI_PATH, ['tag-prod', '--sprint', '2026-S01'], tmpRoot), 'S8 干净 main 打标');
    mustFail(runNode(CLI_PATH, ['tag-prod', '--sprint', '2026-S01'], tmpRoot), '已存在', 'S8 禁止静默覆盖旧标签');

    // 10. S10 + S11 + CDN + 散装 HTML + 跨系统前缀 + 04 起草期污染 + --staged 历史冻结测试
    const bundlePath = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台', 'app.bundle.js');
    const origBundle = readTextLF(bundlePath);
    writeTextLF(bundlePath, origBundle + '\n// tampered\n');
    mustFail(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), 'app.bundle.js', 'S10 bundle 防手改');
    writeTextLF(bundlePath, origBundle);

    const cssPath = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台', 'app.css');
    const origCss = readTextLF(cssPath);
    writeTextLF(cssPath, origCss + '\n/* tampered */\n');
    mustFail(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), 'app.css', 'S10 app.css 防手改');
    writeTextLF(cssPath, origCss);

    // 跨系统前缀越界（DemoSys2）+ DEC 前缀碰撞（DEC-0001-1 vs DEC-0001-10）+ 散装 HTML + 外网 CDN
    writeTextLF(path.join(tmpRoot, 'DemoSys2', 'x.md'), '# DemoSys2\n');
    writeTextLF(path.join(tmpRoot, 'DemoSys', '06_日常事务', 'bad.html'), '<html></html>');
    writeTextLF(path.join(tmpRoot, 'DemoSys', '06_日常事务', 'link.md'), '[bad](../../DemoSys2/x.md)\n');
    const dec10 = path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录', 'DEC-0001-10-碰撞.md');
    writeTextLF(dec10, `---\n状态: 有效\n关联变更: INIT\n---\n# DEC-0001-10\n`);
    writeTextLF(
      overviewSpecPath,
      readTextLF(overviewSpecPath).replace('依据决策: []', '依据决策: [DEC-0001-1]')
    );
    const htmlPath = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台', 'index.html');
    const origHtml = readTextLF(htmlPath);
    writeTextLF(htmlPath, origHtml.replace('</head>', '<script src="https://cdn.example.com/a.js"></script></head>'));
    cmtJson.items.push({
      id: 'cmt-bad-01',
      route: '#/overview',
      target: { selector: 'main h1', label: 't' },
      title: 'bad',
      body: 'bad',
      changeId: '9999-不存在',
      sprint: '2026-S09',
      status: 'badstatus',
      author: 'AI',
      ruleRefs: ['PERM-99'],
      deleted: false,
      updatedAt: '2026-12-07T00:00:00.000Z',
    });
    writeTextLF(commentFile, JSON.stringify(cmtJson, null, 2) + '\n');

    const badLint = mustFail(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), null, '综合异常拦截');
    for (const expected of [
      '检查1-跨系统边界',
      '检查5-散装HTML',
      '检查5-外网CDN',
      '检查1-决策引用',
      '检查3-冗余字段',
      '检查3-非法状态',
      '检查3-无效单号',
      '检查3-权限断引',
    ]) {
      assert.ok(badLint.includes(expected), `lint 未拦截预期错误类型: ${expected}`);
    }

    // 测试 --staged 修改 05_历史归档 被拦截
    runGit(['reset', '--hard', 'HEAD'], tmpRoot);
    const archivedSnap = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '05_历史归档', '已合并变更'))
      .find((d) => d.includes('0001-导出优化'));
    const snapFile = path.join(tmpRoot, 'DemoSys', '05_历史归档', '已合并变更', archivedSnap, '变更归档快照.md');
    writeTextLF(snapFile, readTextLF(snapFile) + '\n- tamper\n');
    mustPass(runGit(['add', snapFile], tmpRoot), 'git add tampered archive');
    mustFail(
      runNode(CLI_PATH, ['lint', '--staged', '--system', 'DemoSys'], tmpRoot),
      '检查5-历史冻结',
      'staged 篡改 05_历史归档 拦截'
    );

    console.log('全部 10 组回归测试断言通过！');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main();
