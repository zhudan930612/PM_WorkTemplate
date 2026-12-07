---
name: opsx-unsync
description: >-
  仅用于已入规格单据彻底砍单废弃时，从现行规格、原型与 04_决策术语回退改动并移入 05_历史归档/已废弃变更（普通延期顺延禁用）。
---

# OPSX 彻底砍单回退主干（opsx-unsync）

**高危回滚入口，仅当已入规格的变更单确认彻底砍单废弃不做时使用。**

- **普通跨期顺延严禁使用本技能**：只需修改 `变更摘要.md` 的 `目标Sprint` 并运行 `node .agents/tools/prototype-compiler/generate-offline-data.mjs --system <系统名>`，不拆主干代码。

## 执行步骤

1. **确认精确单号**：锁定要废弃的 `<单号>`，读取其 `变更摘要.md`、`增量规格/` 及关联 `DEC-*.md`，列出受影响模块、路由、原型变动与决策，回退前向用户简要核对影响范围。
2. **回退原型与主干规格**：
   - 从 `02_现行原型/{端型}/src/` 与 `comments/{模块名}.json` 移除或回滚该单对应变动；
   - 撤回已合入 `01_现行规格/{模块名}/模块规格.md` 上半段的全局增量与 `产品模块.md` 中仅属本单的描述；
   - 将 `04_决策术语/决策记录/` 下关联 `DEC-*.md` 状态置为 `已被替代`（或在未生效时移除）；同时核对 `04_决策术语/术语与口径表.md`，移除或标注来源仅属本单的新增术语（若已被其他有效变更单引用则保留并说明）；
   - 将 `03_需求变更/{单号}-{简称}/` 标为 `已取消` 并移入 `05_历史归档/已废弃变更/`。
3. **重编、签章与双检查**：
   - `node .agents/tools/prototype-compiler/build.mjs --system <系统名>`
   - `node .agents/tools/opsx-cli/cli.mjs stamp-sync --system <系统名> --change <单号>`
   - `node .agents/tools/opsx-cli/cli.mjs pre-check --system <系统名>`
   - `node .agents/tools/opsx-cli/cli.mjs post-check --system <系统名>`
