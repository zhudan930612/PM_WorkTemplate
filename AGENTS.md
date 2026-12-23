# 产品线文档治理模板仓

## 仓库目的

- 本仓库是**多系统产品线文档治理模板**，沉淀产品设计主干、静态高保真评审原型、变更闭环与原子化决策。
- 所有技能（`.agents/skills/`）与编译校验工具（`.agents/tools/`）均在当前仓库本地单源维护，不写入全局规则。

## 仓库地图

| 路径 | 内容定位 | 何时读取 |
|---|---|---|
| `.agents/skills/` | 10 个主流程技能和 6 个交付与迁移技能 | 见下方「本地技能」按对应场景按需触发 |
| `.agents/tools/` | 原型编译器与治理校验脚本 | 供技能自动调用，或手动做 `pre-check / post-check / init-system` 兜底核验 |
| [示例系统/](./示例系统/AGENTS.md) | 完整样板系统（`01～06` + 可双击静态原型） | 参考样板写法、体验静态原型或新增独立系统时对照 |

## 本地技能（`.agents/skills/`）

| 技能 | 触发时机 | 核心作用与输出落点 |
|---|---|---|
| [product-positioning](./.agents/skills/product-positioning/SKILL.md) | 立项定方向、从 0 起草/拷打体检/迭代 `产品定位.md` 时 | 基于「一堂五步法」追问收敛战略取舍与定量假设，输出精简一页纸作战画布并记录关键转向（长篇测算分流至 `06_日常事务/`） |
| [grill-with-docs](./.agents/skills/grill-with-docs/SKILL.md) | 启动新功能、需求模糊或边界有分歧时 | 以决策树逐轮追问澄清规则；确定做近期需求即创建 `03_需求变更/{单号}-{简称}/需求草稿.md`，新术语与关键决策按需暂存同包 `术语与决策.md`（`sync` 前不污染 `04`） |
| [to-questionnaire](./.agents/skills/to-questionnaire/SKILL.md) | 存在需客户/业务方/监管方拍板的卡点，或外部答复回流时 | 在 `03_需求变更/{单号}-{简称}/待沟通.md` 按需登记 `DEP-xxx`、跨包聚合导出外部沟通问卷至 `06_日常事务/`；收到回复后销项并解除气泡的 `question` 阻塞 |
| [prototype-design](./.agents/skills/prototype-design/SKILL.md) | 需求草稿聊定后画初版原型，或后续多轮调界面/组件/多状态时 | 按三阶组件流程维护 `02_现行原型/{端型}/src/` 与 `src/routes.ts`，离线编译生成可双击打开的 `app.bundle.js` 与 `app.css`（初版可选是否同步出气泡，调界面期静默） |
| [prototype-comments](./.agents/skills/prototype-comments/SKILL.md) | 说“生成气泡”、“生成刚才添加的气泡”、批量排期/改期或重绑锚点时 | 按“三必放 / 三不放”与四分支增量合并维护 `comments/{模块名}.json`；排期调整仅改单源 `目标Sprint` 并单向刷新 `offline-data.js` |
| [opsx-status](./.agents/skills/opsx-status/SKILL.md) | 触发 `/opsx-status`（或只读摸底/查现状）时 | 只读查看全库变更进度、气泡计数、待回复卡点与现网 `prod-*` 基线（绝不新建或改写文件） |
| [opsx-audit](./.agents/skills/opsx-audit/SKILL.md) | 触发 `/opsx-audit`（或定期治理体检/防漂移/合规检查）时 | 执行机器硬校验 + Git 历史核查 + 7 大软规则维度语义审查，默认只读输出分级体检报告 |
| [opsx-sync](./.agents/skills/opsx-sync/SKILL.md) | 触发 `/opsx-sync`（同步原型/气泡进主干规格）时 | 按单号或 Sprint 生成 `变更摘要.md`、转正 `04` 并按双哈希与单条指纹增量更新 `模块规格.md`（`草稿中 → 已入规格`） |
| [opsx-archive](./.agents/skills/opsx-archive/SKILL.md) | 触发 `/opsx-archive`（投产验收归档上线）时 | 自动销项关联确认气泡 `DEP`、合并生成单文件归档至 `05_历史归档/已合并变更/` 并清理 `03` 原目录（提交后由 `tag-prod` 打 `prod-*` 基线标签） |
| [opsx-unsync](./.agents/skills/opsx-unsync/SKILL.md) | 触发 `/opsx-unsync`（仅已入规格单据彻底砍单废弃）时 | 通过 `cli.mjs unsync` 从主干与原型回退该单改动、置关联决策为`已废止`并合并生成单文件移入 `05_历史归档/已废弃变更/`（普通顺延禁用） |
| [sprint-planning](./.agents/skills/sprint-planning/SKILL.md) | 版本排期 | 分配迭代、调整排期或核对延期范围时使用。 |
| [development-tasks](./.agents/skills/development-tasks/SKILL.md) | 开发任务 | 合并同端小改动、按交付范围拟任务名称，维护入口、气泡和关联场景时使用。 |
| [prototype-verify](./.agents/skills/prototype-verify/SKILL.md) | 原型验收 | 按任务验证正常流程、权限、异常分支和标注覆盖时使用。 |
| [product-acceptance](.agents/skills/product-acceptance/SKILL.md) | 开发提测、测试地址验收、修复复测 | 按批次任务在开发版本实测，生成用例、BUG 清单和复测报告，保留人工验收与投产记录 |
| [prototype-publish](./.agents/skills/prototype-publish/SKILL.md) | 只读交付 | 制作内部评审只读包、核对交付清单或验证离线打开时使用。 |
| [project-migration](./.agents/skills/project-migration/SKILL.md) | 旧项目迁移 | 存量目录迁入模板、拆分混杂资料或整理现行与历史版本时使用。 |

## 真值分工与按任务读取重心

| 任务场景 | 优先读取 | 禁止 / 避坑边界 |
|---|---|---|
| **需求澄清 / 功能设计 / 冲突评估** | 目标系统 `01_现行规格/`、`03_需求变更/`、`04_决策术语/`（先读 `术语与口径表.md` 与 `决策索引.md`，仅冲突或需看详细背景时按需展开 `DEC-*.md`）；评大方向先读 `产品定位.md` | **无需通读 `02_现行原型/` 源码**；`设计中` 变更与 `pending / needs-review / question` 气泡均视为未确认 |
| **主干演进 vs 远期分支隔离** | 近期确认需求写入 `03_需求变更/{单号}-{简称}/需求草稿.md` | 纯咨询摸底不建包；几个月后的远期大探索走独立 `git worktree` 分支 |
| **生产现网盘点 / 对外《用户操作手册》** | 按系统执行 `prod-view`，仅采用可核验标签内已上线清单及其归档证据，缺少基线时说明无法还原 | **禁读 `产品定位.md`**（防止内部战略与商业壁垒话术外泄） |
| **追溯历史 / 日常事务** | 历史改动查 `05_历史归档/已合并变更/`；规划与日常材料读写 `06_日常事务/` | 不把周报汇报当作已生效规则 |

## 常用脚本命令

日常操作优先通过上方技能触发；手动核验或新开系统可执行以下命令（**首次本地编译原型前，需在 `.agents/tools/` 执行一次 `npm install`**）：

```powershell
# 1. 新建独立具体系统骨架
node .agents/tools/opsx-cli/cli.mjs init-system <系统名>

# 2. 编译端型静态原型（生成 app.bundle.js / app.css 并刷新 offline-data.js）
node .agents/tools/prototype-compiler/build.mjs --system <系统名>

# 3. 仅刷新气泡与 Sprint 批次数据包（改排期或改气泡 JSON 后）
node .agents/tools/prototype-compiler/generate-offline-data.mjs --system <系统名>

# 4. 全库总览、提交前门禁 Lint 与一致性检查
node .agents/tools/opsx-cli/cli.mjs status
node .agents/tools/opsx-cli/cli.mjs lint [--system <系统名>]
node .agents/tools/opsx-cli/cli.mjs pre-check --system <系统名>
node .agents/tools/opsx-cli/cli.mjs post-check --system <系统名>

# 5. 归档提交后在干净 main 上打生产基线标签 / 彻底砍单回退
node .agents/tools/opsx-cli/cli.mjs tag-prod --system <系统名> --sprint <Sprint>
node .agents/tools/opsx-cli/cli.mjs unsync --system <系统名> --change <单号> --step <prep|finish>
```

> 首次在 `.agents/tools/` 运行 `npm install` 时会自动启用 `.githooks/pre-commit` 提交前门禁（也可直接运行 `node .agents/tools/opsx-cli/setup-hooks.mjs`）。

## 硬约束

- 业务目录（`01～06`）严禁出现 `node_modules`、`package.json`、外网运行时 CDN 或散装 HTML；禁止不同具体系统之间跨目录相对互引。
- 起草期新术语与决策按需暂存同包 `术语与决策.md`，外部待沟通事项按需记入本包 `待沟通.md`，`/opsx-sync` 前禁止提前写入 `04_决策术语/`；归档前若本单有新增或调整术语与决策，统一维护同包 `术语与决策.md`（推翻旧决策时填 `替代旧决策`），由每次 `/opsx-sync` 单向同步至 `04_决策术语/` 与 `变更摘要.md`。
- 严禁手改 `模块规格.md` 的 `<!-- AUTO-SYNC:START -->` 同步区、`04_决策术语/决策索引.md`，以及 `app.bundle.js`、`app.css`、`offline-data.js`。
- 所有变更同步/归档必须指定具体单号或 Sprint，严禁对 `03_需求变更` 无差别一锅端批处理。

## 评审与交付

使用[任务与交付指南](使用指南.md#任务与交付)及示例系统验证。每条标注写清角色、对象、触发条件、结果和失败处理。统计明确计数单位、时间范围、去重与排除项。分页说明同值顺序和筛选重置。表单说明何时校验、能否提交和草稿去向。跨端核对同一笔业务的填报、审核和回看权限。示例数字不决定业务规则。

按单保留人工正文、删除和复核记录。业务确认、写入规格、开发排期、生产发布单独记录。调试使用副本，禁止使用自动化代替人工确认。

## 本机标注连接验收

按[本机标注服务说明](使用指南.md#本机标注服务)接入公共保存机制。项目内入口自动连接，保留批次、页面和筛选。备用入口统一放在各系统或区域的「02_现行原型/启动标注服务.cmd」。仅在用户授权的电脑上配置登录启动。

新增端和调整保存方式时，用隔离样例验证服务退出后自动恢复、重复启动、页面重连和保存重试。有草稿时保留内容，不强制跳页。冲突或鉴权失败不得强制覆盖。发布版只读，独立演示文件不依赖本机服务，发布包不含启动脚本与本机凭据。

## 原型说明与批次检查

编写和验收原型标注须执行[说明写法与逐条核对](使用指南.md#需求说明写法与交付检查)。本次新增或修改的标注按[标注交付前五问](使用指南.md#标注交付前五问)核对一次，不另填表。

编写、关联和验收开发任务时遵循[开发任务的合并与命名](使用指南.md#开发任务的合并与命名)。同端同批、可一起领取和验收的小改动优先合并，逐项保留入口和验收点。

[批次顺序与跨项目同步](使用指南.md#批次顺序与跨项目同步)统一展示「全部批次 → 待排期 → Sprint 数字倒序 → 初始基线」。首开选最新 Sprint，手选批次后刷新、重开保留。分享链接优先且不覆盖个人偏好。失效回退最新，无 Sprint 选全部。逐端验证。用户说“都同步”时调用 `sync-product-standards`，逐处核验通用改动。变更单默认选「全部变更」。从开发任务跨端跳转时保留批次、页面和场景，目标端也选全部。
