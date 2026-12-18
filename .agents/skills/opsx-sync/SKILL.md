---
name: opsx-sync
description: >-
  按指定单号或 Sprint 将已确认原型与气泡同步写入 模块规格.md 并转正 04_决策术语（草稿中 → 已入规格）。
---

# OPSX 增量同步主干规格（opsx-sync）

将指定变更单或 Sprint 批次从 **原型审阅态（`草稿中`）** 同步写入主干 **`模块规格.md`（`已入规格`）** 与 `04_决策术语/`。

**严格作用域红线**：严禁无差别一锅端处理 `03_需求变更/` 全部文件夹。必须锁定 `--change <单号>` 或 `--sprint <Sprint>`；用户未指定时先运行 `node .agents/tools/opsx-cli/cli.mjs status` 列出候选单供选定。严禁手改 `app.bundle.js / app.css / offline-data.js`。

## 执行步骤

1. **前置准入、变更路由探测与关口差异扫描**：
   `node .agents/tools/opsx-cli/cli.mjs sync-prep --system <系统名> --change <单号>`（或 `--sprint <Sprint>`）
   - 若因 `pending` / `needs-review` / 无有效 `DEP-*` 的 `question` 气泡阻塞，停止写入并报告具体气泡 ID；若存在凭有效 `DEP-*`（`待回复`）豁免放行的项，须在输出及规格对应规则处显式提醒归档前需完成答复销项。
   - **关口兜底差异扫描**：对照本次 `[CHANGED]` 页面中归属目标单的新增/变更已确认气泡与当前 `术语与决策.md`、`04_决策术语/`；若发现过程对话漏记的新业务概念/状态枚举/指标口径变更或方案取舍拍板，列精简候选清单请用户确认后统一补写进同包 `术语与决策.md`（推翻旧决策时注明 `替代旧决策: DEC-xxxx`）；无疑漏则静默进入下一步。
2. **停用草稿并生成封皮 + 单向同步 `04`**：
   `node .agents/tools/opsx-cli/cli.mjs promote-draft --system <系统名> --change <单号>`（或 `--sprint <Sprint>`）
   - 内置前置 `pre-check(mode: sync)` 准入校验，未确认气泡直接拦截；
   - 通过后自动将已在原型点选`确认此条`的关联 `DEP-xxx` 联动销项为 `已确认`，从同包 `术语与决策.md`（仅首次 sync 且无独立文件时向后兼容旧 `需求草稿.md` 末尾 `### 3.1 / 3.2`）单向同步提取 `新增或调整术语`、`关键决策` 至 `04_决策术语/术语与口径表.md` 及 `决策记录/DEC-*.md`（支持二次修改同单口径、按 `替代旧决策` 自动将旧 `DEC` 标为 `已被替代` 并拦截跨单术语冲突），同时自动刷新 `04_决策术语/决策索引.md` 与 `变更摘要.md`（自动汇总 `关联决策` 并保留已有 `目标Sprint`）。此后严禁再回头改 `需求草稿.md`（`术语与决策.md` 在归档前可随本单调整继续维护并通过 `/opsx-sync` 同步）；
   - 若为 `INIT` / `MINOR-YYYYMMDD` 保留单号则自动跳过本步。
3. **按需合入全局增量与模块总览（约 10% 情况）**：
   - 若该变更修改了跨页角色权限（`PERM-xx`）、跨页状态机、模块边界或后台接口，合入 `01_现行规格/{模块名}/模块规格.md` 上半段；若新增或扩展了模块核心业务范围，同步更新 `01_现行规格/产品模块.md` 中该模块职责描述。
4. **仅针对 `[CHANGED]` 路由更新下半段规格正文（字段级完整粒度 + 四禁红线）**：
   - 对 `sync-prep` 列出的每个 `[UNCHANGED]` 页面，**原字保留，禁止重排改写**；
   - 对 `[CHANGED]` 页面，读取其 `pageFile` 与 `comments/{模块名}.json` 中该路由下 `deleted: false && status === "confirmed"` 且 `changeId` 属于 **`INIT` / `MINOR-YYYYMMDD` / 已归档单 / `已同步主干` 单 / 本次目标单** 的气泡（严格排除同页其他尚处 `设计中` 变更单的气泡），**严格按 [模板规范](./references/templates.md) 的 5 段结构写出完整字段级规格**：页面定位与多状态预设、全部指标与筛选项（类型/默认值/完整枚举/匹配逻辑）、主列表/表单全部字段（格式/精度/脱敏/排序/分页/按钮与禁用流）、二级弹窗抽屉字段与基本操作流，以及全部已确认气泡规则；
   - **严格遵守“四禁红线”**：禁泄漏前端变量名与模板花括号、禁纯视觉颜色/字体/动效描述、禁原型 Mock 假数据当规格、禁混入本次未同步的 `设计中` 变更能力。
5. **编译、按目标作用域签章与后置校验**：
   - `node .agents/tools/prototype-compiler/build.mjs --system <系统名>`
   - `node .agents/tools/opsx-cli/cli.mjs stamp-sync --system <系统名> --change <单号>`（或 `--sprint <Sprint>`；必须带作用域参数，签章同步记录 `changes=` 与 `items=`，严禁无范围全量重签）
   - `node .agents/tools/opsx-cli/cli.mjs post-check --system <系统名> --change <单号>`（或 `--sprint <Sprint>`）
