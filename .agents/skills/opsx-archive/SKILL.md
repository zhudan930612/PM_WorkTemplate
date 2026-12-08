---
name: opsx-archive
description: >-
  将已投产验收的变更单或 Sprint 归档至 05_历史归档/已合并变更、自动销项关联气泡 DEP、生成归档快照并打 prod-* 基线标签（已入规格 → 已上线）。
---

# OPSX 投产验收归档（opsx-archive）

**仅在 Sprint 投产验收上线后执行**，将指定单号或批次从 **`已入规格`** 推进为 **`已上线`**。严禁无差别全库归档。

## 执行步骤

1. **锁定目标范围**：必须指定 `--change <单号>` 或 `--sprint <Sprint>`；未指定时先运行 `node .agents/tools/opsx-cli/cli.mjs status` 列出 `已同步主干` 候选单供选定。
2. **执行归档（不含待排期单，先只读预演再落盘）**：
   `node .agents/tools/opsx-cli/cli.mjs archive --system <系统名> --change <单号>`（或 `--sprint <Sprint>`）
   - 工具先以只读方式执行 `pre-check` 与 `post-check`（拦截未确认气泡、`question` 气泡及无关联确认气泡的 `待回复` 项，以及 `目标Sprint = 待排期` 的变更单）；
   - 全部通过后再联动销项已确认气泡对应的 `待确认.md` `DEP-xxx` 为 `已确认`、生成 `变更归档快照.md`、更新 `变更摘要.md` 为 `已归档`、删除过时 `需求草稿.md`、移入 `05_历史归档/已合并变更/` 并刷新 `offline-data.js`。
3. **提交归档并打生产基线标签**：
   - 先执行 `git add` 与 `git commit` 提交归档改动（`.githooks/pre-commit` 会自动执行 `lint --staged` 核验）；
   - 再在干净的 `main` 分支执行 `node .agents/tools/opsx-cli/cli.mjs tag-prod --sprint <Sprint>`，对包含本次归档结果的最新提交打 `prod-{Sprint}` 标签（禁止在脏工作区或非 `main` 分支打标，默认拒绝覆盖已有标签）。
