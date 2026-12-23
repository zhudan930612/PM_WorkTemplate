import fs from 'node:fs';
import path from 'node:path';
import { formatLocalDate, isPathInside, writeDecisionIndex, writeTextLF } from '../lib/shared.mjs';

function assertSafeSegmentName(value, label) {
  const name = String(value || '').trim();
  if (
    !name ||
    name === '.' ||
    name === '..' ||
    name.startsWith('.') ||
    /[\\/:*?"<>|]/.test(name) ||
    name.includes('..')
  ) {
    throw new Error(`非法的${label}: ${value}`);
  }
  return name;
}

export function buildSystemAgentsMd(systemName, prefix = '0001', ends = ['管理后台']) {
  const endLines = ends.map((e) => `\`${e}\``).join('、');
  return `# ${systemName} - 系统协作入口

## 系统配置

- **需求池编号前缀**：\`${prefix}\`（变更包置于 \`03_需求变更/{单号}-{简称}/\`）
- **包含端型**：${endLines}

## 系统内导航

- 模块字典与流转入口：[产品模块.md](./01_现行规格/产品模块.md)
- 产品定位与战略边界：[产品定位.md](./产品定位.md)（仅大方向评估时读取，写对外操作手册禁读）
- 在途变更区：查看 \`03_需求变更/\` 或执行根总览命令 \`status\`
- 术语与有效决策：[术语与口径表.md](./04_决策术语/术语与口径表.md)、[决策索引.md](./04_决策术语/决策索引.md)（按需展开 \`04_决策术语/决策记录/\`）
- 开发提测后使用 product-acceptance 按批次任务实测，报告保存在本系统 06_日常事务/功能验收测试/，人工验收另行确认。
- 按产品线《使用指南》的“标注交付前五问”，只查本次新增或修改的标注。核对必要性、页面是否已说明、业务能否看懂、开发能否实现、测试能否判断对错。已有本次结果就直接沿用，不另填表。
- 拟单和交付时按仓库《使用指南》中的「开发任务的合并与命名」归组。同端同批、可一起领取和验收的小改动优先合并，逐项保留入口和验收点。

- 变更单默认选「全部变更」。从开发任务跨端跳转时保留批次、页面和场景，目标端也选全部。

## 本系统特有避坑

- （在此补充仅属于本系统的隐性业务约定或高频排雷点；全局治理规范见仓库根 \`AGENTS.md\`。）
`;
}

export function buildBlankPrototypeFiles(systemName, endType) {
  const pkgSpec = {
    compilerVersion: '1.0.0',
    endType,
    uiSkills: [],
    registries: {
      shadcn: 'https://ui.shadcn.com/r/styles/new-york/{name}.json',
    },
    components: [
      {
        name: 'button',
        source: 'builtin-shadcn-compatible',
        path: 'src/components/ui/button.tsx',
        note: '基础按钮组件',
      },
      {
        name: 'badge',
        source: 'builtin-shadcn-compatible',
        path: 'src/components/ui/badge.tsx',
        note: '状态徽章组件',
      },
    ],
  };

  const indexHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${systemName} · ${endType}评审原型</title>
    <link rel="stylesheet" href="./app.css" />
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased">
    <div id="root"></div>
    <script src="./offline-data.js"></script>
    <script defer src="./app.bundle.js"></script>
  </body>
</html>
`;

  const stylesCss = `@tailwind base;
@tailwind components;
@tailwind utilities;
`;

  const utilsTs = `import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
`;

  const buttonTsx = `import * as React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "outline" | "secondary" | "destructive" | "ghost";
  size?: "default" | "sm" | "lg";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", ...props }, ref) => {
    const variantCls = {
      default: "bg-slate-900 text-white hover:bg-slate-800",
      outline: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
      secondary: "bg-slate-100 text-slate-900 hover:bg-slate-200",
      destructive: "bg-rose-600 text-white hover:bg-rose-700",
      ghost: "text-slate-700 hover:bg-slate-100",
    }[variant];
    const sizeCls = {
      default: "h-9 px-4 py-2 text-sm",
      sm: "h-8 px-3 text-xs",
      lg: "h-10 px-6 text-base",
    }[size];
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center rounded-md font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:pointer-events-none disabled:opacity-50",
          variantCls,
          sizeCls,
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
`;

  const badgeTsx = `import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "default" | "secondary" | "outline" | "success" | "warning";
}) {
  const cls = {
    default: "bg-slate-900 text-white",
    secondary: "bg-slate-100 text-slate-700",
    outline: "border border-slate-300 text-slate-700",
    success: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    warning: "bg-amber-50 text-amber-700 border border-amber-200",
  }[variant];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        cls,
        className
      )}
      {...props}
    />
  );
}
`;

  return { pkgSpec, indexHtml, stylesCss, utilsTs, buttonTsx, badgeTsx };
}

export function createNewSystemSkeleton({ repoRoot, toolsDir, systemName, ends = ['管理后台'] }) {
  const safeSystemName = assertSafeSegmentName(systemName, '系统名');
  const safeEnds = ends.map((e) => assertSafeSegmentName(e, '端型名'));
  const sysDir = path.resolve(repoRoot, safeSystemName);
  if (!isPathInside(repoRoot, sysDir) || sysDir === path.resolve(repoRoot)) {
    throw new Error(`系统目录越出仓库边界: ${systemName}`);
  }
  if (fs.existsSync(sysDir)) {
    throw new Error(`系统目录已存在: ${safeSystemName}`);
  }
  const today = formatLocalDate();
  systemName = safeSystemName;
  ends = safeEnds;

  writeTextLF(path.join(sysDir, 'AGENTS.md'), buildSystemAgentsMd(systemName, '0001', ends));
  writeTextLF(
    path.join(sysDir, '产品定位.md'),
    `# ${systemName} - 产品定位

> **当前阶段**：\`0阶段预判\`
> **画布版本**：\`v0（待梳理）\` · **更新日期**：\`${today}\`
> **一句话定位**：待补充（可使用 \`product-positioning\` 技能按五步法追问起草）。

## 1. 需求原点（目标用户 · 场景 · 天花板）
- **核心细分用户**：待明确主攻人群（排除泛化“所有人”）。
- **核心场景与真实问题**：\`[细分用户]\` 在 \`[场景]\` 下遇到 \`[问题]\`。
- **市场空间估算**：TAM / SAM / SOM 口径待定量。

## 2. 产品内核与取舍边界（最小解决方案）
- **核心价值属性（Top 3–5）**：待提炼决定性要素。
- **明确不做清单**：以高频核心闭环优先，明确刻意放弃的范围。

## 3. 商业模式与单元模型
- **最小核算单元与变现方式**：待明确单元公式与核心成本基准。

## 4. 增长路径与当前主要矛盾
- **当前增长周期与主矛盾**：待聚焦现阶段唯一瓶颈。

## 5. 项目壁垒与竞争终局
- **主攻壁垒与稀缺资源**：待从 6 大结构性护城河中明确主轴。

## 6. 待验证假设与关键转向
- **关键假设**：\`[H1]\` 待补充。
`
  );

  // 01_现行规格
  writeTextLF(
    path.join(sysDir, '01_现行规格', '产品模块.md'),
    `# ${systemName} - 产品模块总览

> **系统定位**：${systemName} 业务主干模块字典。
> **包含端型**：${ends.map((e) => `\`${e}\``).join('、')}

## 1. 核心角色
| 角色 | 使用端型 | 管辖与职责边界 |
|---|---|---|
| 系统管理员 | ${ends[0]} | 全局配置与日常审批 |

## 2. 模块目录（全库唯一模块字典）
| 模块名 | 涉及端型 | 核心职责与覆盖范围 | 规格入口 | 建库状态 |
|---|---|---|---|---|
| \`核心概览\` | ${ends[0]} | 系统默认欢迎页与基础概览指标 | [模块规格.md](./核心概览/模块规格.md) | 已建库 |

## 3. 模块间核心关系与流转
- **主业务链路**：\`核心概览\` → 按实际业务域扩充后续模块
- **跨模块关键耦合点**：暂无
`
  );

  writeTextLF(
    path.join(sysDir, '01_现行规格', '核心概览', '模块规格.md'),
    `---
状态: 现行
依据决策: []
---
# 核心概览
> 模块边界：系统初始化后的基础工作台概览页。

## 一、全局规则（人工与变更单维护区）
### 1. 角色与数据权限（全局规则带 ID，供气泡引用不双写）
| 规则ID | 角色 | 数据范围与权限边界 |
|---|---|---|
| \`PERM-01\` | 系统管理员 | 查看本系统全部概览数据 |

### 2. 跨页面状态流转
- 暂无跨页状态流转规则。

<!-- AUTO-SYNC:START（以下由 /opsx-sync 按页输入/输出双哈希增量同步，请勿直接手改） -->
## 二、各端页面与功能细则（原型与气泡自动同步区）
### 【${ends[0]}】系统工作台（路由：#/overview）
<!-- sync:input=sha256:0000,output=sha256:0000 -->
- **页面构成**：系统初始化欢迎卡片，展示当前端型与快速开始指引。
- **交互与规则**：暂无额外隐性规则（0 条气泡）。
<!-- AUTO-SYNC:END -->
`
  );

  // 02_现行原型
  writeTextLF(path.join(sysDir,'02_现行原型','启动标注服务.cmd'),"@echo off\nchcp 65001 >nul\nnode \"%~dp0..\\..\\.agents\\tools\\review-watch.cjs\" --start\nif errorlevel 1 pause\n");
  const reviewShellSrc = fs.readFileSync(path.join(toolsDir, 'templates', 'review-shell.tsx'), 'utf8');
  for (const endType of ends) {
    const endDir = path.join(sysDir, '02_现行原型', endType);
    const tpl = buildBlankPrototypeFiles(systemName, endType);
    writeTextLF(path.join(endDir, '设计规范', '底座版本.json'), JSON.stringify(tpl.pkgSpec, null, 2) + '\n');
    writeTextLF(
      path.join(endDir, '设计规范', '通用交互与视觉规范.md'),
      `# ${systemName} · ${endType} 通用交互与视觉规范

- 配色与圆角沿用 Tailwind 默认中性灰与 \`rounded-md\` / \`rounded-lg\` 层次。
- 空态与错误态统一通过评审工具栏预设与通用组件收口，不在单页重复堆砌。
- 变更单默认选「全部变更」。从开发任务跨端跳转时保留批次、页面和场景，目标端也选全部。
- 标注清单沿用公共 ReviewDrawer 和 useReviewDrawer。清单默认展示当前批次、变更单和其他筛选命中的全部页面。“只看当前页”默认不勾选，勾选后仅显示当前页，取消后恢复跨页查看。桌面靠右，窄屏靠下，打开时默认固定。审阅状态和规格阶段分两行对齐。点击条目保留清单并定位，取消固定后点选收起。
- 批次面板外的标注可单击打开。浮窗展示编号和标题、状态和阶段、变更单、正文及操作。使用公共保存组件自动连接本机服务，不选择目录。可写时原位编辑、自动保存，失败保留内容并可重试。人工确认与保存分开，发布版只读。
`
    );
    writeTextLF(path.join(endDir, 'index.html'), tpl.indexHtml);
    writeTextLF(
      path.join(endDir, 'src', 'styles.css'),
      `@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
  color: #303133;
  background: #f0f2f5;
}
`
    );
    writeTextLF(path.join(endDir, 'src', 'lib', 'utils.ts'), tpl.utilsTs);
    writeTextLF(path.join(endDir, 'src', 'components', 'ui', 'button.tsx'), tpl.buttonTsx);
    writeTextLF(path.join(endDir, 'src', 'components', 'ui', 'badge.tsx'), tpl.badgeTsx);
    writeTextLF(path.join(endDir, 'src', 'review-shell.tsx'), reviewShellSrc);
    writeTextLF(
      path.join(endDir, 'src', 'routes.ts'),
      `export const ROUTES = [
  {
    route: '#/overview',
    module: '核心概览',
    title: '系统工作台',
    pageFile: 'src/pages/overview.tsx',
    changeId: 'INIT',
    states: [
      { key: 'default', label: '默认视图' }
    ]
  }
];
`
    );
    writeTextLF(
      path.join(endDir, 'src', 'pages', 'overview.tsx'),
      `import React from 'react';
import { ShieldCheck, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { ShellPageContext } from '@/review-shell';

export function OverviewPage({ role }: { ctx: ShellPageContext; role: string }) {
  return (
    <div className="flex h-full w-full flex-col bg-[#f0f2f5] text-[#303133]">
      <header className="flex h-14 shrink-0 items-center justify-between bg-[#1a2b4a] px-5 text-white shadow-sm">
        <div className="flex items-center gap-2.5 font-semibold">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-[#409EFF] to-[#00c6ff]">
            <ShieldCheck className="h-4 w-4 text-white" />
          </span>
          <span>${systemName}</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <User className="h-4 w-4" />
          <span>{role}</span>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-[200px] shrink-0 border-r border-[#ebeef5] bg-white py-3">
          <div className="border-l-[3px] border-[#409EFF] bg-[#ecf3ff] px-4 py-2.5 text-sm font-semibold text-[#409EFF]">
            系统工作台
          </div>
        </aside>
        <main className="flex-1 overflow-auto p-5">
          <div className="rounded border border-[#ebeef5] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <h1 className="text-base font-semibold text-[#303133]">${systemName} · 工作台</h1>
              <Badge variant="success">当前视角：{role}</Badge>
            </div>
            <p className="mt-2 text-sm text-[#606266]">
              系统骨架已创建完成。在 \`03_需求变更/\` 创建需求草稿后，可调用 \`prototype-design\` 扩充业务页面。
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
`
    );
    writeTextLF(
      path.join(endDir, 'src', 'entry.tsx'),
      `import React from 'react';
import { createRoot } from 'react-dom/client';
import { ReviewShell } from './review-shell';
import { OverviewPage } from './pages/overview';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ReviewShell
      roles={['系统管理员', '业务经办人']}
      renderPage={(ctx) => {
        return <OverviewPage ctx={ctx} role={ctx.role} />;
      }}
    />
  );
}
`
    );
    writeTextLF(
      path.join(endDir, 'comments', '核心概览.json'),
      JSON.stringify({ schemaVersion: 1, module: '核心概览', updatedAt: `${today}T00:00:00.000Z`, items: [] }, null, 2) + '\n'
    );
  }

  // 03～06 标准骨架
  writeTextLF(path.join(sysDir, '03_需求变更', '.gitkeep'), '');
  writeTextLF(
    path.join(sysDir, '04_决策术语', '术语与口径表.md'),
    `# ${systemName} - 术语与口径表

| 术语/枚举 | 所属范畴 | 口径定义与计算规则 | 来源变更 |
|---|---|---|---|
`
  );
  writeTextLF(path.join(sysDir, '04_决策术语', '决策记录', '.gitkeep'), '');
  writeDecisionIndex(sysDir, systemName);
  writeTextLF(path.join(sysDir, '05_历史归档', '已合并变更', '.gitkeep'), '');
  writeTextLF(path.join(sysDir, '05_历史归档', '已废弃变更', '.gitkeep'), '');
  writeTextLF(path.join(sysDir, '06_日常事务', '.gitkeep'), '');

  return sysDir;
}
