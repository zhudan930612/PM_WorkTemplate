---
name: opsx-archive
description: >-
  将已投产验收的变更单或 Sprint 合并为单文件归档至 05_历史归档/已合并变更/、自动销项关联气泡 DEP、保留规则快照并打 prod-* 基线标签（已入规格 → 已上线）。
---

# OPSX 投产验收归档（opsx-archive）

**仅在 Sprint 投产验收上线后执行**，将指定单号或批次从 **`已入规格`** 推进为 **`已上线`**。严禁无差别全库归档。

## 执行步骤

1. **锁定目标范围**：必须指定 `--change <单号>` 或 `--sprint <Sprint>`；未指定时先运行 `node .agents/tools/opsx-cli/cli.mjs status` 列出 `已同步主干` 候选单供选定。
2. 依照[交付与验收](../../../使用指南.md#交付与验收)核对每一单人工验收及实际上线记录。先运行 handoff --check，缺失、顺延或失败就停止。
3. **执行归档（不含待排期单，先只读预演再落盘）**：
   `node .agents/tools/opsx-cli/cli.mjs archive --system <系统名> --change <单号>`（或 `--sprint <Sprint>`）
   - 工具先以只读方式执行 `pre-check` 与 `post-check`（拦截未确认气泡、`question` 气泡及无关联确认气泡的 `待回复` 项、`术语与决策.md` 中未同步进 `04_决策术语/` 的条目，以及 `目标Sprint = 待排期` 的变更单）；
   - 全部通过后再联动销项已确认气泡对应的 `待沟通.md` `DEP-xxx` 为 `已确认`，将 `变更摘要.md`（标为 `已归档`）、归档时点气泡规则快照与 `待沟通.md` 合并生成单文件 `05_历史归档/已合并变更/YYYY-MM-DD-{单号}-{简称}.md`，移除原 `03_需求变更/{单号}-{简称}/` 目录并刷新 `offline-data.js`。
4. **提交归档并打生产基线标签**：
   - 先执行 `git add` 与 `git commit` 提交归档改动（`.githooks/pre-commit` 会自动执行 `lint --staged` 核验）；
   - 再在干净的 `main` 分支执行 `node .agents/tools/opsx-cli/cli.mjs tag-prod --system <系统名> --sprint <Sprint>`，对包含本次归档结果的最新提交打 `prod-{系统名}-{Sprint}` 标签（先加 `--preview` 核对上线与顺延范围）（禁止在脏工作区或非 `main` 分支打标，默认拒绝覆盖已有标签）。

## 原件与查询记录

单文件用于查询。工具将原需求包移入 `05_历史归档/01_版本归档/变更原件/已合并变更/` 或同级的 `已废弃变更/`，保留当时的草稿和沟通记录。存在同名目标时先处理冲突。恢复前同时核对摘要、决策、气泡与生产证据，禁止把历史原件重新计作在途单。
