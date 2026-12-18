---
name: prototype-design
description: >-
  按需求草稿与设计规范新建或迭代纯静态可交互原型（02_现行原型/{端型}/），涵盖组件拼装、多状态预设与本地离线编译（app.bundle.js / app.css）。
---

# 静态原型界面与多状态设计技能（prototype-design）

本技能是全仓库画原型的唯一入口。聊定 `需求草稿.md` 后直接调用，**中间不插入多余立项步骤**。

## 开工红线（严格遵守）

1. **禁止业务目录污染**：严禁在 `02_现行原型/` 下运行 `npx shadcn add` 或创建 `package.json` / `node_modules`；禁止引入任何外网运行时 CDN（Tailwind CDN、unpkg、Google Fonts 等）。
2. **先行读取**：必读目标系统的 `01_现行规格/产品模块.md`、关联 `模块规格.md`、`03_需求变更/` 目标 `需求草稿.md`，以及 `{端型}/设计规范/底座版本.json` 与 `通用交互与视觉规范.md`。
3. **单一页面演进原则**：同一路由只维护一份 React 页面组件（`src/pages/*.tsx`），严禁复制多份 HTML 或平铺散装单页；**近期的确认需求直接在主干增量改，几个月后的远期大改在独立 `git worktree` 分支中进行**。
4. **存量系统先还原后改**：若目标模块在 `产品模块.md` 中标为 `待建库`，须先依据现网截图与旧文档 1:1 整模块还原界面与路由并入库（气泡记 `INIT`，`0` 猜测隐性规则），再叠加本单新需求。

## 首次生成与调优期交互规范

- **首次生成新页面**：若用户指令未明确指定，提供一次二选一：
  - **仅生成界面（暂不生成气泡）**（适合仍需多轮调布局/交互的页面）
  - **同步生成界面与气泡**（页面编译通过后自动串联 `prototype-comments` 生成首批 `pending` 气泡）
- **后续多轮调整界面阶段**：默认**静默只改页面源码并重编**，不重复追问是否生成气泡，也不随意改写 `comments/*.json`，直到用户显式说出“生成气泡”或“补充气泡”。
- **术语与决策过程实时触发（归档前统一写同包 `术语与决策.md`）**：在调整原型期间，若用户拍板了新的跨页业务概念/状态枚举/指标计算口径，或做出方案取舍/跨模块约束/推翻已有 `有效` 决策的决定（纯视觉排版与无分歧常规字段增删不记），**无论该变更单处于 `设计中` 还是 `已同步主干`（未归档前），统一按需新建或追加至同包 `03_需求变更/{单号}-{简称}/术语与决策.md`**（若推翻已有决策，在新 `DEC` 中注明 `- **替代旧决策**：DEC-xxxx`），绝不直接手改 `04_决策术语/`，等待后续 `/opsx-sync` 单向同步转正。

## 分端 UI 与三阶组件拼装流程

### 管理后台端（有现成绝不手搓，自编必登记）
1. **复用本地已登记组件**：优先从 `src/components/` 与 `src/components/ui/` 导入；
2. **Registry JSON 拉取原版开源组件**：本地缺失时，运行仓库本地脚本拉取，不手写粗糙替代品：
   `node .agents/tools/prototype-compiler/fetch-registry.mjs --end-dir "<系统>/02_现行原型/<端型>" --component <name>`
3. **兜底自编必登记**：仅当现有及 Registry 均无合适能力时，参照现有 Tailwind 色阶/圆角在 `src/components/` 编写组件，并同步登记进 `设计规范/底座版本.json`。

### App / 小程序 / 官网 / 大屏端（创意视觉 + 规范锚定）
- 若当前运行环境已安装专用 UI 设计技能（如 `design-taste-frontend` / `baoyu-design` / `impeccable`），优先按需联动美化；
- 若未安装上述外部技能，**严格按本技能内置 [视觉与组件兜底基线](./references/ui-baseline.md) 独立完成设计**，确保当前模板在任何机器上自包含可用；首屏定稿后回写色板与圆角规范进 `设计规范/通用交互与视觉规范.md`。

## 工程契约与评审外壳单源复用

1. **0→1 复用标准外壳（严禁手搓外壳）**：
   - 新建系统用 `node .agents/tools/opsx-cli/cli.mjs init-system <系统名>` 初始化，自动带有标准 `src/review-shell.tsx`；
   - 已有系统新增端型时，必须直接复制仓库根 `.agents/tools/templates/review-shell.tsx` 到 `{端型}/src/review-shell.tsx`，**严禁手写替代外壳，日常开发业务页面时严禁修改外壳副本**。
   - 若确实需要从零重构评审外壳本身、升级通用评审能力或脱离本仓迁移，请按需读取 [评审外壳交互规格书](./references/review-shell-spec.md)。
2. **路由登记（`src/routes.ts`）**：新增或修改页面必须在 `ROUTES` 中声明 `{ route, module, title, pageFile, changeId, states }`；`module` 必须与 `产品模块.md` 完全同名。
3. **弹窗与状态预设**：弹窗/抽屉外层容器必加 `data-surface="<surfaceId>"`（如 `data-surface="filing-drawer"`）；多互斥视图通过 `ShellPageContext.pageState` 切换；**严禁在业务页面或菜单中添加非研发角标（如“本次调整”）或硬编码顶部评审控制条**。
4. **管理后台全屏布局约束**：管理后台端必须采用 **`100vw × 100vh` 全屏企业后台架构**（从 `y = 0` 贴顶渲染：56px 深蓝顶栏 `#1a2b4a` + 左侧 200px 可折叠浅色侧栏 + 右侧全宽面包屑/页签条与 `#f0f2f5` 内容区，研发需开发的全部元素在标准视口内直观呈现，严禁使用窄居中容器或留出非业务顶栏空白）。
5. **稳定控件锚点**：关键按钮、统计卡、筛选项、表单项尽量提前附加语义化 `data-comment-anchor="<kebab-id>"` 与 `data-change-id="<changeId>"`（避免无意义长类名或坐标定位）。
6. **本地秒级编译验证**：每次编辑 `src/` 后必须运行：
   `node .agents/tools/prototype-compiler/build.mjs --system <系统名>`
   确认零报错生成 IIFE 包 `app.bundle.js`、`app.css` 与 `offline-data.js`，可直接在浏览器打开 `index.html`（`file://`）查看。
