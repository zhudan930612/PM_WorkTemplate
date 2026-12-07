---
name: opsx-archive
description: >-
  将已投产验收的变更单或 Sprint 归档至 05_历史归档/已合并变更、自动销项关联气泡 DEP、生成归档快照并打 prod-* 基线标签（已入规格 → 已上线）。
---

# OPSX 投产验收归档（opsx-archive）

**仅在 Sprint 投产验收上线后执行**，将指定单号或批次从 **`已入规格`** 推进为 **`已上线`**。严禁无差别全库归档。

## 执行步骤

1. **锁定目标范围**：必须指定 `--change <单号>` 或 `--sprint <Sprint>`；未指定时先运行 `node .agents/tools/opsx-cli/cli.mjs status` 列出 `已同步主干` 候选单供选定。
2. **执行归档**：
   `node .agents/tools/opsx-cli/cli.mjs archive --system <系统名> --change <单号>`（或 `--sprint <Sprint>`）
   - 工具在校验前自动将“已在原型点选`确认此条`的关联气泡对应 `待确认.md` `DEP-xxx`”联动销项为 `已确认`；
   - `Pre-check` 仅阻断未确认气泡、`question` 气泡及**无关联气泡的纯全局 `待回复` 项**；`Post-check` 按目标变更单影响路由校验（不被无关在途单阻断）；
   - 通过后自动生成 `变更归档快照.md`、更新 `变更摘要.md` 为 `已归档`、删除过时 `需求草稿.md`（保留已销项 `待确认.md` 留底）、移入 `05_历史归档/已合并变更/`、刷新 `offline-data.js`，并在有提交的 `main` 上打 `prod-{Sprint}` 基线标签。
3. **兜底核验**：执行 `node .agents/tools/opsx-cli/cli.mjs pre-check --system <系统名>` 确认全库无异常。
