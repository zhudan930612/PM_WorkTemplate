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
    assert.ok(
      fs.existsSync(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策索引.md')),
      'init-system 未自动生成 04_决策术语/决策索引.md'
    );
    mustPass(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), 'baseline lint');
    mustPass(runNode(CLI_PATH, ['post-check', '--system', 'DemoSys'], tmpRoot), 'baseline post-check');

    // 提交初始基线
    mustPass(runGit(['add', '-A'], tmpRoot), 'git add baseline');
    mustPass(runGit(['commit', '-m', 'init'], tmpRoot), 'git commit baseline');

    // #9 同一暂存内容不应随工作区变化。新增、删除、改名也按提交树核对。
    const src = path.join(tmpRoot,'DemoSys','02_现行原型','管理后台','src');
    const routes = path.join(src,'routes.ts');
    const before = readTextLF(routes);
    const staged = () => runNode(CLI_PATH,['lint','--staged'],tmpRoot);
    writeTextLF(routes,before+'\n// staged\n');
    mustPass(runGit(['add',routes],tmpRoot),'暂存路由');
    writeTextLF(routes,before);
    mustFail(staged(),'编译过期','部分暂存');
    assert.equal(readTextLF(routes),before);
    mustPass(runGit(['add',routes],tmpRoot),'还原暂存');
    writeTextLF(routes,before+'\n// unstaged\n');
    mustPass(staged(),'忽略未暂存修改');
    assert.ok(readTextLF(routes).includes('unstaged'));
    writeTextLF(routes,before);
    const extra=path.join(src,'new-file.ts');
    writeTextLF(extra,'// example\n');
    mustPass(runGit(['add',extra],tmpRoot),'新增暂存');
    fs.unlinkSync(extra);
    mustFail(staged(),'编译过期','新增后工作区删除');
    mustPass(runGit(['add','-A'],tmpRoot),'清理暂存');
    const moved=path.join(src,'renamed.ts');
    mustPass(runGit(['mv',routes,moved],tmpRoot),'改名');
    fs.renameSync(moved,routes);
    mustFail(staged(),null,'改名后恢复工作区');
    mustPass(runGit(['add','-A'],tmpRoot),'还原文件名');

    // #3 无页面规则与新增权限的正反例，#4 取消单、错误验收不能迁走原件。
    const noUI=path.join(tmpRoot,'DemoSys','03_需求变更','0010-定时清理');
    const bg=['--system','DemoSys','--change','0010'];
    const call=(cmd,...extra)=>runNode(CLI_PATH,[cmd,...bg,...extra],tmpRoot);
    writeTextLF(path.join(noUI,'需求草稿.md'),'---\nchangeId: 0010-定时清理\n变更状态: 设计中\n目标Sprint: S10\n---\n每晚清理过期申请。\n');
    mustFail(call('sync-prep'),'全局规则.json','后台规则不可漏入');
    const globalFile=path.join(noUI,'全局规则.json');
    const row={module:'核心概览',id:'RULE-10',role:'后台任务',rule:'每晚23点清理过期申请',acceptance:'未过期申请保留'};
    writeTextLF(globalFile,JSON.stringify([row,{...row,id:'PERM-03',role:'复核员',rule:'仅查看清理结果'}]));
    mustPass(call('promote-draft'),'纯后台转正');
    mustPass(call('post-check'),'纯后台入规');
    const spec=path.join(tmpRoot,'DemoSys','01_现行规格','核心概览','模块规格.md');
    const snapshot=readTextLF(spec);
    assert.ok(snapshot.includes(row.rule));
    writeTextLF(spec,snapshot.replace('每晚23点','每晚22点'));
    mustFail(call('post-check'),'全局规则','规则正文漂移');
    writeTextLF(spec,snapshot);
    const card=path.join(noUI,'变更摘要.md');
    const saved=readTextLF(card);
    writeTextLF(card,saved.replace('已同步主干','已取消'));
    writeTextLF(path.join(noUI,'evidence.txt'),'keep');
    mustFail(call('archive'),'仅已同步主干','拒绝已取消');
    assert.ok(fs.existsSync(path.join(noUI,'evidence.txt')));
    writeTextLF(card,saved);
    mustPass(call('unsync','--step','finish'),'无页面规则回退');
    assert.ok(!readTextLF(spec).includes(row.rule));
    assert.equal(mustPass(runNode(CLI_PATH,['next-id','--system','DemoSys'],tmpRoot),'不复用废弃号').trim(),'0011');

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
      `---\nchangeId: 0001-导出优化\n变更状态: 设计中\n目标Sprint: 2026-S01\n---\n# 导出优化\n\n## 1. 背景与目标\n- 优化导出。\n`
    );
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0001-导出优化', '术语与决策.md'),
      `# 0001-导出优化 待沉淀术语与决策\n\n## 1. 新增或调整术语\n| 术语/枚举 | 所属范畴 | 口径定义与计算规则 |\n|---|---|---|\n| \`测试术语\` | 口径 | 新口径定义V2 |\n\n## 2. 关键决策\n- **DEC-0001-01｜导出范围**\n  - **决策人**：产品经理\n  - **日期**：2026-12-07\n  - **依据**：调研\n  - **影响范围**：核心概览\n  - **结论与理由**：按条件导出。\n`
    );
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0002-概览增强', '需求草稿.md'),
      `---\nchangeId: 0002-概览增强\n变更状态: 设计中\n目标Sprint: 2026-S01\n---\n# 概览增强\n\n## 1. 背景与目标\n- 增强概览。\n`
    );
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0002-概览增强', '术语与决策.md'),
      `# 0002-概览增强 待沉淀术语与决策\n\n## 1. 新增或调整术语\n| 术语/枚举 | 所属范畴 | 口径定义与计算规则 |\n|---|---|---|\n| \`测试术语\` | 口径 | 初版定义V1 |\n\n## 2. 关键决策\n- **DEC-0002-01｜概览决策**\n  - **决策人**：产品经理\n  - **日期**：2026-12-07\n  - **依据**：调研\n  - **影响范围**：核心概览\n  - **结论与理由**：保留卡片。\n`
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

    const depDir=path.join(tmpRoot,'DemoSys','03_需求变更','0002-概览增强');
    const depFile=path.join(depDir,'待沟通.md');
    const two=(command)=>runNode(CLI_PATH,[command,'--system','DemoSys','--change','0002'],tmpRoot);
    writeTextLF(depFile,'| DEP-001 | 待回复 | 客户 | cmt-0002-01 | 问题 | 待回填 | 2026-12-07 |\n');
    mustFail(two('promote-draft'),'绑定错误','缺少 DEP 不得销项');
    assert.ok(readTextLF(depFile).includes('待回复'));
    cmtJson.items[1].depId='DEP-001';
    const validText=cmtJson.items[1].body;
    cmtJson.items[1].body='  ';
    writeTextLF(commentFile,JSON.stringify(cmtJson,null,2)+'\n');
    mustFail(two('promote-draft'),'正文不能为空','空白确认拦截');
    cmtJson.items[1].body=validText;
    cmtJson.items[1].ruleRefs=['PERM-03'];
    writeTextLF(commentFile,JSON.stringify(cmtJson,null,2)+'\n');
    mustFail(two('sync-prep'),'权限断引','未声明权限');
    writeTextLF(path.join(depDir,'全局规则.json'),JSON.stringify([{...row,id:'PERM-03',role:'复核员',rule:'查看最新待办'}]));
    mustPass(two('sync-prep'),'本单权限预检');
    const decisionSource=path.join(depDir,'术语与决策.md');
    const originalDecision=readTextLF(decisionSource);
    writeTextLF(decisionSource,originalDecision.replace('**DEC-0002-01','DEC-0002-01'));
    mustFail(two('promote-draft'),'DEC-0002-01','格式漏读拦截');
    writeTextLF(decisionSource,originalDecision);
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
    const reviewDir = path.join(tmpRoot, 'DemoSys', '02_现行原型', '管理后台');
    assert.ok(readTextLF(path.join(reviewDir, 'app.bundle.js')).includes('list-heading-title'), '新系统缺少公共标注清单');
    assert.ok(readTextLF(path.join(reviewDir, 'app.css')).includes('.review-drawer .list-filters'), '新系统缺少双行筛选样式');
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot), 'stamp 0002');
    mustPass(runNode(CLI_PATH, ['post-check', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot), 'post-check 0002');

    assert.ok(readTextLF(depFile).includes('已确认'));
    const stamped=readTextLF(overviewSpecPath);
    assert.ok(stamped.includes(validText) && !stamped.includes('导出上限5000条'));
    writeTextLF(decisionSource,originalDecision.replace('保留卡片。','删除卡片。'));
    mustFail(two('promote-draft'),'正文冲突','同号异文拒绝');
    writeTextLF(decisionSource,originalDecision);
    writeTextLF(overviewSpecPath,stamped.replace(validText,'相反的规则'));
    mustFail(runNode(CLI_PATH,['stamp-sync','--system','DemoSys','--routes','#/overview'],tmpRoot),'第五段原文','禁止错误重签');
    mustFail(two('post-check'),'原文','逐条核验正文');
    writeTextLF(overviewSpecPath,stamped);
    mustPass(two('stamp-sync'),'重复签章');
    assert.equal(readTextLF(overviewSpecPath),stamped);

    // 验证二次调整维护同包 术语与决策.md 后重跑 promote-draft：更新口径 + 自动替代旧决策
    const termDec0002Path = path.join(tmpRoot, 'DemoSys', '03_需求变更', '0002-概览增强', '术语与决策.md');
    writeTextLF(
      termDec0002Path,
      readTextLF(termDec0002Path).replace('初版定义V1', '二次修订口径V1.5') +
        `\n- **DEC-0002-02｜概览替代决策**\n  - **决策人**：产品经理\n  - **日期**：2026-12-08\n  - **依据**：评审调整\n  - **影响范围**：核心概览\n  - **替代旧决策**：DEC-0002-01\n  - **结论与理由**：改用精简统计条。\n`
    );
    mustPass(runNode(CLI_PATH, ['promote-draft', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot), 're-promote 0002');
    const glossaryPath = path.join(tmpRoot, 'DemoSys', '04_决策术语', '术语与口径表.md');
    assert.ok(readTextLF(glossaryPath).includes('二次修订口径V1.5'), '二次 promote-draft 未更新术语口径');
    const summary0002Path = path.join(tmpRoot, 'DemoSys', '03_需求变更', '0002-概览增强', '变更摘要.md');
    const summary0002Text = readTextLF(summary0002Path);
    assert.ok(summary0002Text.includes('DEC-0002-01') && summary0002Text.includes('DEC-0002-02'), '变更摘要.md 未合并新旧关联决策');
    const decDir04 = path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录');
    const dec201File = fs.readdirSync(decDir04).find((f) => f.startsWith('DEC-0002-01'));
    const dec202File = fs.readdirSync(decDir04).find((f) => f.startsWith('DEC-0002-02'));
    assert.ok(dec202File, '二次 promote-draft 未生成新决策 DEC-0002-02');
    const dec201Text = readTextLF(path.join(decDir04, dec201File));
    assert.ok(dec201Text.includes('状态: 已被替代') && dec201Text.includes('替代决策: DEC-0002-02'), '旧决策未自动标为已被替代');
    assert.ok(dec201Text.includes('保留卡片。'), '旧决策正文被意外修改');
    const decIndexPath = path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策索引.md');
    const decIndexAfterRe = readTextLF(decIndexPath);
    const [activeSection, historySection] = decIndexAfterRe.split('## 历史决策');
    assert.ok(activeSection.includes('DEC-0002-02') && !activeSection.includes('DEC-0002-01'), '决策索引有效区未正确更新');
    assert.ok(historySection && historySection.includes('DEC-0002-01') && historySection.includes('已被替代'), '决策索引历史区未收录旧决策');

    // S1 验证：对 0001 跑 sync-prep，必须判为 [CHANGED  ]
    const prep0001 = mustPass(runNode(CLI_PATH, ['sync-prep', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'S1 sync-prep 0001');
    assert.ok(prep0001.includes('[CHANGED  ]'), 'S1 失败：0001 未判为 CHANGED');

    // 另一端的历史独立工程应出现在全仓体检，不应阻断单据的前后检查。
    const unrelatedEnd = path.join(tmpRoot, 'DemoSys', '02_现行原型', '旧端');
    writeTextLF(path.join(unrelatedEnd, 'package.json'), '{}\n');
    // 变更摘要生成后，同名路由仍须按所属端区分。旧端未关联本单。
    writeTextLF(path.join(unrelatedEnd, 'src', 'routes.ts'),
      'export const ROUTES = [{"route":"#/overview","module":"核心概览","title":"旧概览","pageFile":"旧页面.html","changeId":"INIT"}];\n');
    writeTextLF(path.join(unrelatedEnd, '旧页面.html'), '<p>历史原型</p>\n');
    try {
      mustPass(runNode(CLI_PATH, ['sync-prep', '--system', 'DemoSys', '--change', '0001'], tmpRoot), '异端目录与当前单无关');
      mustPass(runNode(CLI_PATH, ['post-check', '--system', 'DemoSys', '--change', '0002'], tmpRoot), '异端派生产物与当前单无关');
      mustFail(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), '旧端/package.json', '全仓体检仍须报告异端问题');
    } finally {
      fs.unlinkSync(path.join(unrelatedEnd, 'package.json'));
      fs.unlinkSync(path.join(unrelatedEnd, '旧页面.html'));
      fs.unlinkSync(path.join(unrelatedEnd, 'src', 'routes.ts'));
      fs.rmdirSync(path.join(unrelatedEnd, 'src'));
      fs.rmdirSync(unrelatedEnd);
    }

    // 再同步 0001 并验证同名术语更新
    const promo0001 = mustPass(runNode(CLI_PATH, ['promote-draft', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'promote 0001');
    assert.ok(promo0001.includes('更新已有术语口径 [测试术语]'), '同名术语调整未触发更新');
    const glossaryText = readTextLF(path.join(tmpRoot, 'DemoSys', '04_决策术语', '术语与口径表.md'));
    assert.ok(glossaryText.includes('新口径定义V2'), '术语表未更新为新口径');

    // 验证跨单术语冲突保护：0001 已更新 测试术语 为 V2，0002 持旧值 V1.5 重跑 promote-draft 必须阻断
    mustFail(
      runNode(CLI_PATH, ['promote-draft', '--system', 'DemoSys', '--change', '0002-概览增强'], tmpRoot),
      '检查2-术语冲突',
      '跨单术语冲突保护'
    );
    assert.ok(readTextLF(glossaryPath).includes('新口径定义V2'), '术语冲突后 04 被错误覆写');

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
    const warning=mustPass(runNode(CLI_PATH,['lint','--system','DemoSys'],tmpRoot),'未登记组件仅告警');
    assert.match(warning,/组件未登记.*demo-widget\.tsx/);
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
    const failureFile=path.join(tmpRoot,'DemoSys','06_日常事务','fail.html');
    writeTextLF(failureFile,'<html></html>');
    mustFail(runNode(CLI_PATH,['unsync','--system','DemoSys','--change','0002','--step','finish'],tmpRoot),'散装HTML','失败不迁出原包');
    assert.ok(fs.existsSync(depDir) && readTextLF(path.join(decDir04,dec202File)).includes('状态: 有效'));
    fs.unlinkSync(failureFile);
    mustPass(
      runNode(CLI_PATH, ['unsync', '--system', 'DemoSys', '--change', '0002-概览增强', '--step', 'finish'], tmpRoot),
      'S7 unsync finish'
    );
    const discardedFile = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '05_历史归档', '已废弃变更'))
      .find((f) => f.includes('0002-概览增强') && f.endsWith('.md'));
    assert.ok(discardedFile, 'S7 未生成废弃归档单文件');
    assert.ok(!fs.existsSync(path.join(tmpRoot, 'DemoSys', '03_需求变更', '0002-概览增强')), 'S7 未清理 03 原变更目录');
    const dec2File = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录'))
      .find((f) => f.startsWith('DEC-0002-01'));
    const dec22File = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录'))
      .find((f) => f.startsWith('DEC-0002-02'));
    assert.ok(
      readTextLF(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录', dec2File)).includes('状态: 已废止'),
      'S7 DEC-0002-01 未置为已废止'
    );
    assert.ok(
      readTextLF(path.join(tmpRoot, 'DemoSys', '04_决策术语', '决策记录', dec22File)).includes('状态: 已废止'),
      'S7 DEC-0002-02 未置为已废止'
    );
    const decIndexAfterUnsync = readTextLF(decIndexPath);
    const [activeAfterUnsync, historyAfterUnsync] = decIndexAfterUnsync.split('## 历史决策');
    assert.ok(!activeAfterUnsync.includes('DEC-0002-02'), 'unsync 后 DEC-0002-02 仍留在有效决策区');
    assert.ok(historyAfterUnsync.includes('DEC-0002-02') && historyAfterUnsync.includes('已废止'), 'unsync 后决策索引未标已废止');

    // 9. S8：归档只读保护与 tag-prod 分离校验
    // 先清理测试用 0003 保持只有 0001，验证 archive 拒绝 待排期 & 脏工作区拒绝 tag-prod
    fs.rmSync(pureUiDir, { recursive: true, force: true });
    writeTextLF(widgetPath, `export function DemoWidget() { return <span>v3</span>; }\n`);
    mustPass(runNode(BUILD_PATH, ['--system', 'DemoSys'], tmpRoot), 'rebuild before archive');
    mustPass(runNode(CLI_PATH, ['stamp-sync', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'stamp before archive');
    // 验证归档前防漏同步校验：术语与决策.md 存在未 sync 项时拦截 archive
    const termDec0001Path = path.join(tmpRoot, 'DemoSys', '03_需求变更', '0001-导出优化', '术语与决策.md');
    const origTermDec0001 = readTextLF(termDec0001Path);
    writeTextLF(termDec0001Path, origTermDec0001.replace('| `测试术语` | 口径 | 新口径定义V2 |', '| `测试术语` | 口径 | 新口径定义V2 |\n| `未同步术语` | 口径 | 漏跑sync |'));
    mustFail(
      runNode(CLI_PATH, ['archive', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot),
      '检查2-未同步术语',
      '归档前未同步术语拦截'
    );
    writeTextLF(termDec0001Path, origTermDec0001);
    writeTextLF(
      path.join(tmpRoot, 'DemoSys', '03_需求变更', '0001-导出优化', '待沟通.md'),
      `# 0001-导出优化 - 待沟通事项\n\n| 登记编号 | 状态 | 提问对象 | 关联气泡ID | 待沟通问题 | 外部答复与销项记录 | 更新日期 |\n|---|---|---|---|---|---|---|\n| \`DEP-001\` | 已确认 | 监管部门 | 无 | 单次导出上限是否固定 5000 条？ | 确认按 5000 条执行 | 2026-12-08 |\n`
    );
    const scope=['--system','DemoSys','--change','0001'];
    mustFail(runNode(CLI_PATH,['archive',...scope],tmpRoot),'缺少产品验收','未验收拦截');
    mustPass(runNode(CLI_PATH,['handoff',...scope,'--init'],tmpRoot),'生成验收草稿');
    const evidence=path.join(path.dirname(termDec0001Path),'产品验收.json');
    const accepted=JSON.parse(readTextLF(evidence));
    Object.assign(accepted,{变更差异:'新增导出',回归范围:'筛选'});
    for (const row of accepted.用例) row.前置条件='有权限';
    writeTextLF(evidence,JSON.stringify(accepted));
    const delivery=(...options)=>runNode(CLI_PATH,['handoff',...scope,...options],tmpRoot);
    const depPath=path.join(path.dirname(evidence),'待沟通.md');
    const answered=readTextLF(depPath);
    const awaiting=answered.replace('已确认','待回复').replace('确认按 5000 条执行','待回填');
    for (const raw of [awaiting,awaiting.replace(/ *\| */g,'|')]) {
      writeTextLF(depPath,raw);
      const report=JSON.parse(mustPass(delivery(),'待回复仍可查看清单'));
      assert.deepEqual(report.待回复.map(d=>d.depId),['DEP-001']);
      mustFail(delivery('--check'),'DEP-001','全局待回复禁止交付');
      mustFail(delivery('--check-release'),'DEP-001','全局待回复禁止上线');
    }
    writeTextLF(depPath,answered.replace('确认按 5000','确认按 1000'));
    mustFail(delivery('--check'),'交付依据变化','答复发生变化必须复核');
    writeTextLF(depPath,answered.replace(/ *\| */g,'|'));
    const checked=JSON.parse(mustPass(delivery('--check'),'仅调整排版可交付'));
    assert.ok(checked.交付范围.回归范围.页面.includes('#/overview'));
    assert.equal(checked.交付范围.规则差异[0].对比,'未指定基线');
    writeTextLF(depPath,answered);
    mustFail(delivery('--check-release'),'未通过','待处理不可上线');
    mustFail(runNode(CLI_PATH,['archive',...scope],tmpRoot),'未通过','待处理拦截');
    accepted.用例[0].结果='未通过';
    accepted.用例[0].缺陷='https://example.org/bugs/1';
    writeTextLF(evidence,JSON.stringify(accepted));
    mustFail(delivery('--check-release'),'未通过','存在缺陷未通过');
    for (const row of accepted.用例) row.结果='通过';
    writeTextLF(evidence,JSON.stringify(accepted));
    mustFail(delivery('--check-release'),'人工验收人','缺少验收人');
    accepted.验收人='隔离测试';
    writeTextLF(evidence,JSON.stringify(accepted));
    mustPass(delivery('--check-release'),'上线前无需提前填写上线结果');
    mustFail(runNode(CLI_PATH,['archive',...scope],tmpRoot),'实际上线','未上线不可归档');
    accepted.实际上线=true;
    writeTextLF(evidence,JSON.stringify(accepted));
    mustPass(runNode(CLI_PATH,['handoff',...scope,'--check'],tmpRoot),'验收覆盖');
    mustPass(runNode(CLI_PATH, ['archive', '--system', 'DemoSys', '--change', '0001-导出优化'], tmpRoot), 'archive 0001');
    const archived0001File = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '05_历史归档', '已合并变更'))
      .find((f) => f.includes('0001-导出优化') && f.endsWith('.md'));
    assert.ok(archived0001File, '未生成 0001 归档单文件');
    const retained = path.join(tmpRoot, 'DemoSys', '05_历史归档', '01_版本归档', '变更原件', '已合并变更', path.basename(archived0001File, '.md'));
    for (const name of ['需求草稿.md','变更摘要.md','待沟通.md','术语与决策.md']) {
      assert.ok(fs.existsSync(path.join(retained,name)), '未保留原始文件 '+name);
    }
    assert.ok(!fs.existsSync(path.join(tmpRoot,'DemoSys','03_需求变更','0001-导出优化')), '已归档变更仍在在途目录');
    const archived0001Text = readTextLF(path.join(tmpRoot, 'DemoSys', '05_历史归档', '已合并变更', archived0001File));
    assert.ok(
      archived0001Text.includes('变更状态: 已归档') &&
        archived0001Text.includes('## 1. 变更摘要') &&
        archived0001Text.includes('## 2. 最终确认气泡规则快照') &&
        archived0001Text.includes('## 3. 外部确认销项记录') &&
        archived0001Text.includes('DEP-001'),
      '归档单文件缺少预期章节、状态或待沟通销项'
    );
    assert.ok(!fs.existsSync(path.join(tmpRoot, 'DemoSys', '03_需求变更', '0001-导出优化')), '归档后未清理 03 原变更目录');
    // 工作区未提交时 tag-prod 必失败
    mustFail(runNode(CLI_PATH, ['tag-prod', '--sprint', '2026-S01'], tmpRoot), '工作区存在未提交改动', 'S8 脏工作区打标阻断');
    // 提交后干净 main 上 tag-prod 成功，再重复执行拒绝覆盖
    const held=path.join(tmpRoot,'DemoSys','03_需求变更','0011-顺延功能','变更摘要.md');
    writeTextLF(held,'---\nchangeId: 0011-顺延功能\n变更状态: 已同步主干\n目标Sprint: 2026-S01\n影响路由: [#/overview]\n---\n仅顺延单可见的功能说明\n');
    mustPass(runNode(BUILD_PATH,['--system','DemoSys'],tmpRoot),'同页顺延');
    mustPass(runGit(['add', '-A'], tmpRoot), 'git add archive');
    mustPass(runGit(['commit', '-m', 'archive 0001'], tmpRoot), 'git commit archive');
    const partial=['tag-prod','--sprint','2026-S01'];
    mustFail(runNode(CLI_PATH,partial,tmpRoot),'--deferred','禁止默认把同批在途当上线');
    mustPass(runNode(CLI_PATH,[...partial,'--deferred','0011-顺延功能'],tmpRoot),'S8 干净 main 部分上线');
    mustFail(runNode(CLI_PATH, [...partial,'--deferred','0011-顺延功能'], tmpRoot), '已存在', 'S8 禁止静默覆盖旧标签');

    mustFail(runNode(CLI_PATH,['tag-prod','--sprint','2099-S99'],tmpRoot),'无对应归档','虚假生产基线');
    const live=mustPass(runNode(CLI_PATH,['prod-view','--system','DemoSys'],tmpRoot),'还原生产基线');
    assert.ok(live.includes('新增导出') && !live.includes('展示最新待办'));
    assert.ok(live.includes('0011-顺延功能') && !live.includes('仅顺延单可见的功能说明'));
    const compare=['handoff','--system','DemoSys','--change','0011','--baseline'];
    const diff=JSON.parse(mustPass(runNode(CLI_PATH,[...compare,'prod-DemoSys-2026-S01'],tmpRoot),'按发布快照比对'));
    assert.equal(diff.交付范围.规则差异[0].对比,'该批次无同源规则');
    const savedComments=readTextLF(commentFile);
    const edited=JSON.parse(savedComments);
    const priorRule=edited.items.find(c=>c.id==='cmt-0001-01');
    const priorBody=priorRule.body;
    Object.assign(priorRule,{changeId:'0011-顺延功能',body:'历史数据导出超时可重试。'});
    writeTextLF(commentFile,JSON.stringify(edited));
    const changed=JSON.parse(mustPass(runNode(CLI_PATH,[...compare,'prod-DemoSys-2026-S01'],tmpRoot),'对比同源规则')).交付范围;
    assert.equal(changed.规则差异[0].对比,'有变化');
    assert.equal(changed.规则差异[0].原规则.预期,priorBody);
    assert.equal(changed.异常分支线索[0].原文,priorRule.body);
    assert.equal(changed.兼容性线索[0].原文,priorRule.body);
    writeTextLF(commentFile,savedComments);
    mustFail(runNode(CLI_PATH,[...compare,'prod-DemoSys-missing'],tmpRoot),'找不到指定生产标签','禁止推测旧版');
    fs.mkdirSync(path.join(tmpRoot,'DemoSys2','01_现行规格'),{recursive:true});
    mustFail(runNode(CLI_PATH,['prod-view','--system','DemoSys2'],tmpRoot),'无可核验','多系统隔离');
    fs.rmdirSync(path.join(tmpRoot,'DemoSys2','01_现行规格'));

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

    const origDecIndex = readTextLF(decIndexPath);
    writeTextLF(decIndexPath, origDecIndex + '\n<!-- tampered -->\n');
    mustFail(runNode(CLI_PATH, ['lint', '--system', 'DemoSys'], tmpRoot), '决策索引.md', 'S10 决策索引防手改');
    writeTextLF(decIndexPath, origDecIndex);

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
    const archivedSnapFile = fs
      .readdirSync(path.join(tmpRoot, 'DemoSys', '05_历史归档', '已合并变更'))
      .find((f) => f.includes('0001-导出优化') && f.endsWith('.md'));
    const snapFile = path.join(tmpRoot, 'DemoSys', '05_历史归档', '已合并变更', archivedSnapFile);
    writeTextLF(snapFile, readTextLF(snapFile) + '\n- tamper\n');
    mustPass(runGit(['add', snapFile], tmpRoot), 'git add tampered archive');
    mustFail(
      runNode(CLI_PATH, ['lint', '--staged', '--system', 'DemoSys'], tmpRoot),
      '检查5-历史冻结',
      'staged 篡改 05_历史归档 拦截'
    );

    console.log('原有场景与暂存、规则、决策、销项、回退及验收回归全部通过。');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main();
