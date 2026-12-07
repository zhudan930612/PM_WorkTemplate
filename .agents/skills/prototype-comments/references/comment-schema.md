# 原型规则气泡数据结构契约（`comments/{模块名}.json`）

- 仅存放在 `{系统}/02_现行原型/{端型}/comments/{模块名}.json`，模块名必须与 `01_现行规格/产品模块.md` 完全一致。
- **严禁在此文件存储冗余 `sprint` 字段**（排期唯一从 `变更摘要.md` 或 `需求草稿.md` 读取聚合至 `offline-data.js`）。
- **`changeId` 合法取值**：在途变更包目录名（如 `0001-备案导出优化`、`S08-日常优化批次`、`0045-01-主体建档`）、存量老系统建库初始化基线 `INIT`，或免建包极小微调保留号 `MINOR-YYYYMMDD`。

```json
{
  "schemaVersion": 1,
  "module": "工程备案",
  "updatedAt": "2026-12-06T00:00:00.000Z",
  "items": [
    {
      "id": "cmt-init-01",
      "route": "#/filing/list",
      "target": {
        "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
        "label": "在途备案数指标卡",
        "text": "在途备案数",
        "surface": "",
        "when": "state:default",
        "recordId": ""
      },
      "title": "在途备案统计口径",
      "body": "1. 统计当前登录用户管辖范围内的全部非终态备案单（状态为待审、补正中，引 PERM-01）。\n2. 含已保存未提交草稿，不含已通过与已作废单据。",
      "changeId": "INIT",
      "status": "confirmed",
      "author": "AI+PM",
      "ruleRefs": ["PERM-01"],
      "depId": "",
      "basis": {
        "route": "#/filing/list",
        "title": "在途备案统计口径",
        "source": "human-confirm",
        "ruleRefs": ["PERM-01"]
      },
      "reviewReason": "",
      "deleted": false,
      "updatedAt": "2026-12-06T00:00:00.000Z"
    }
  ]
}
```
