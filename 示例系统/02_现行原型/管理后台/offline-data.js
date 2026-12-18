// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY
window.__PROTOTYPE_DATA__ = {
  "schemaVersion": 1,
  "systemName": "示例系统",
  "endType": "管理后台",
  "taskCatalogs": [
    {
      "sprint": "2026-S02",
      "tasks": [
        {
          "id": "T-0002",
          "name": "查询施工单位档案并识别黑名单",
          "end": "管理后台",
          "page": "施工单位档案",
          "entry": "index.html?sprint=2026-S02#/filing/contractors",
          "comments": [
            "cmt-0002-01",
            "cmt-0002-02",
            "cmt-0002-03"
          ],
          "scenes": [
            {
              "page": "#/filing/contractors",
              "state": "blacklist-alert",
              "label": "黑名单预警"
            }
          ]
        },
        {
          "id": "T-0003",
          "name": "核对退回补正和逾期记录",
          "end": "管理后台",
          "page": "退回补正台账",
          "entry": "index.html?sprint=2026-S02#/filing/rectify",
          "comments": [
            "cmt-0003-01",
            "cmt-0003-02",
            "cmt-0003-03"
          ],
          "scenes": [
            {
              "page": "#/filing/rectify",
              "state": "overdue-alert",
              "label": "逾期预警"
            }
          ]
        }
      ]
    },
    {
      "sprint": "待排期",
      "tasks": [
        {
          "id": "T-0001",
          "name": "按筛选结果导出工程备案",
          "end": "管理后台",
          "page": "工程备案列表",
          "entry": "index.html?sprint=待排期#/filing/list",
          "comments": [
            "cmt-mxbxdcwl-rbg",
            "cmt-mxbxe0xo-lxg",
            "cmt-mxbxj2kl-xwm",
            "cmt-mxbxnhwv-w7c"
          ],
          "scenes": [
            {
              "page": "#/filing/list",
              "state": "empty",
              "label": "空列表"
            }
          ]
        }
      ]
    }
  ],
  "routes": [
    {
      "route": "#/filing/list",
      "module": "工程备案",
      "title": "工程备案列表",
      "pageFile": "src/pages/filing-list.tsx",
      "changeId": "INIT",
      "states": [
        {
          "key": "default",
          "label": "默认列表"
        },
        {
          "key": "empty",
          "label": "空列表态"
        },
        {
          "key": "import-error",
          "label": "异常提示态"
        }
      ]
    },
    {
      "route": "#/filing/receipts",
      "module": "工程备案",
      "title": "电子备案凭证",
      "pageFile": "src/pages/filing-receipts.tsx",
      "changeId": "INIT",
      "states": [
        {
          "key": "default",
          "label": "默认凭证列表"
        },
        {
          "key": "empty",
          "label": "空列表态"
        }
      ]
    },
    {
      "route": "#/filing/contractors",
      "module": "工程备案",
      "title": "施工单位档案",
      "pageFile": "src/pages/contractors.tsx",
      "changeId": "0002-施工单位档案",
      "states": [
        {
          "key": "default",
          "label": "默认档案列表"
        },
        {
          "key": "empty",
          "label": "空列表态"
        },
        {
          "key": "blacklist-alert",
          "label": "黑名单预警态"
        }
      ]
    },
    {
      "route": "#/filing/rectify",
      "module": "工程备案",
      "title": "退回补正台账",
      "pageFile": "src/pages/rectify.tsx",
      "changeId": "0003-退回补正台账",
      "states": [
        {
          "key": "default",
          "label": "默认台账"
        },
        {
          "key": "empty",
          "label": "空列表态"
        },
        {
          "key": "overdue-alert",
          "label": "逾期预警态"
        }
      ]
    }
  ],
  "changes": [
    {
      "changeId": "0001-备案导出优化",
      "title": "工程备案列表增加按筛选项异步导出台账功能",
      "status": "设计中",
      "sprint": "待排期",
      "mergeStage": "draft"
    },
    {
      "changeId": "0002-施工单位档案",
      "title": "0002-施工单位档案",
      "status": "已同步主干",
      "sprint": "2026-S02",
      "mergeStage": "synced"
    },
    {
      "changeId": "0003-退回补正台账",
      "title": "0003-退回补正台账（已归档）",
      "status": "已归档",
      "sprint": "2026-S02",
      "mergeStage": "archived"
    }
  ],
  "syncedCommentIds": [
    "cmt-0002-02",
    "cmt-0002-03",
    "cmt-0003-01",
    "cmt-0003-02",
    "cmt-0003-03",
    "cmt-init-01",
    "cmt-init-03",
    "cmt-init-04"
  ],
  "syncedCommentFingerprints": {
    "cmt-init-01": "991d1cfe7cedb4e2",
    "cmt-init-03": "15f7cd43178a7b9f",
    "cmt-init-04": "45b159b4fc926bb0",
    "cmt-0002-02": "94b4a3a8ec77f54c",
    "cmt-0002-03": "2c45747caac74778",
    "cmt-0003-01": "90a3d1a1336fca25",
    "cmt-0003-02": "16ff93deb2eb66fa",
    "cmt-0003-03": "e76a7638242b6bbc"
  },
  "commentsByModule": {
    "工程备案": {
      "schemaVersion": 1,
      "module": "工程备案",
      "updatedAt": "2026-12-18T06:29:02.458Z",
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
          "title": "在途备案数指标口径",
          "body": "1. 统计当前用户权限范围内（引 PERM-01、PERM-02）状态为待审核或退回补正的备案记录总数。\n2. 不含草稿、已备案及已作废单据。",
          "changeId": "INIT",
          "status": "confirmed",
          "author": "AI+PM",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "title": "在途备案数指标口径",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01",
              "PERM-02"
            ]
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T00:00:00.000Z"
        },
        {
          "id": "cmt-init-02",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"search-keyword\"]",
            "label": "关键词搜索框",
            "text": "搜索备案编号或工程名称",
            "surface": "",
            "when": "state:default",
            "recordId": ""
          },
          "title": "关键词搜索与稳定排序",
          "body": "1. 同时模糊匹配备案编号与工程名称。\n2. 列表默认按提交时间倒序，提交时间相同时按备案编号字典序稳定排列。",
          "changeId": "0001-备案导出优化",
          "status": "confirmed",
          "author": "AI+PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "title": "关键词搜索与稳定排序",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-17T10:03:41.154Z"
        },
        {
          "id": "cmt-init-03",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"btn-approve-filing\"]",
            "label": "审核通过按钮",
            "text": "审核通过",
            "surface": "filing-drawer",
            "when": "state:default",
            "recordId": "rec-1"
          },
          "title": "抽屉通过审批动作与权限控制",
          "body": "1. 仅区县审核员（PERM-01）在记录状态为待审核时可见；街镇巡查员（PERM-02）隐藏。\n2. 点击通过后状态变更为已备案并自动签发 BA-YYYY-NNN 正式备案号。",
          "changeId": "INIT",
          "status": "confirmed",
          "author": "AI+PM",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "title": "抽屉通过审批动作与权限控制",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01",
              "PERM-02"
            ]
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T00:00:00.000Z"
        },
        {
          "id": "cmt-init-04",
          "route": "#/filing/receipts",
          "target": {
            "selector": "[data-comment-anchor=\"btn-download-receipt\"]",
            "label": "下载电子凭证PDF",
            "text": "下载PDF",
            "surface": "",
            "when": "state:default",
            "recordId": ""
          },
          "title": "电子备案凭证下载与电子印章规则",
          "body": "1. 仅签章状态为“已签电子印章”的记录支持下载带官方防伪二维码的 PDF 凭证。\n2. 注销或撤回后的备案单保留历史查阅记录但禁用下载按钮。",
          "changeId": "INIT",
          "status": "confirmed",
          "author": "AI+PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/receipts",
            "title": "电子备案凭证下载与电子印章规则",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T00:00:00.000Z"
        },
        {
          "id": "cmt-mxbxdcwl-rbg",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
            "label": "在途备案数3含待审核与退回补正单据",
            "text": "在途备案数3含待审核与退回补正单据"
          },
          "title": "在途备案数导出联动口径",
          "body": "1. 统计状态为“待审核”或“退回补正”且未作废的在途备案单据，不受顶部关键词、适用街镇、状态筛选或列表分页影响。\n2. 在途备案单据纳入“导出台账”全量筛选结果范围，脱敏施工负责人身份证号。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxdhrh-7fg",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-month-value\"]",
            "label": "5当前视角：区县审核员",
            "text": "5当前视角：区县审核员"
          },
          "title": "本月累计申报数值口径",
          "body": "1. 统计自然月 1 日 00:00 至当前时刻内提交的工程备案总数（含待审核、退回补正及已备案状态），不含未提交草稿。\n2. 受当前账号数据权限（引 PERM-01、PERM-02）约束，跨月自动重置新月计数。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxdmcj-o04",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"code-title\"]",
            "label": "备案编号",
            "text": "备案编号"
          },
          "title": "备案编号生成与切换口径",
          "body": "1. 处于待审核或退回补正阶段时展示临时申报编号（SB-YYYY-NNNN）；区县审核通过后自动签发正式备案编号（BA-YYYY-NNN）。\n2. 临时号与正式号在详情抽屉、列表及导出 Excel 台账中保持全库唯一映射并可追溯关联。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxdn1w-ypz",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-1-code\"]",
            "label": "SB-2026-0042",
            "text": "SB-2026-0042",
            "recordId": "rec-1"
          },
          "title": "待审核单据临时申报编号规则",
          "body": "1. 施工单位首次提交备案申请后生成 SB-YYYY-NNNN 临时申报编号，状态置为“待审核”。\n2. 若该单据被退回补正后重新提交，沿用原临时申报编号不重号生成。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxe0xo-lxg",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-4-submittedAt\"]",
            "label": "2026-12-01 11:05",
            "text": "2026-12-01 11:05",
            "recordId": "rec-4"
          },
          "title": "备案状态筛选枚举与联动规则",
          "body": "1. 枚举项固定为“全部状态 / 待审核 / 退回补正 / 已备案”，默认选中“全部状态”。\n2. 切换状态后实时过滤表格并同步作为“导出台账”过滤条件；若命中超导出限流阈值 5000 条，提示缩小筛选范围。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "div:nth-of-type(3) > div:nth-of-type(2) > span:nth-of-type(2)",
              "label": "已签发电子备案凭证",
              "text": "已签发电子备案凭证"
            },
            "title": "备案状态筛选枚举与联动规则",
            "body": "1. 枚举项固定为“全部状态 / 待审核 / 退回补正 / 已备案”，默认选中“全部状态”。\n2. 切换状态后实时过滤表格并同步作为“导出台账”过滤条件；若命中超导出限流阈值 5000 条，提示缩小筛选范围。",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-07T02:18:43.763Z"
        },
        {
          "id": "cmt-mxbxe1o3-72n",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-1-name\"]",
            "label": "青浦区夏阳街道老旧小区雨污分流改造工程",
            "text": "青浦区夏阳街道老旧小区雨污分流改造工程",
            "recordId": "rec-1"
          },
          "title": "工程名称展示与关键词检索口径",
          "body": "1. 完整展示申报提交的工程备案项目全称，纳入顶部关键词输入框不区分大小写的子串模糊匹配。\n2. 工程名称及施工负责人身份证号等字段导出时，按跨页全量筛选结果完整写入台账，施工负责人身份证号执行脱敏处理。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxe26r-3qw",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-2-name\"]",
            "label": "盈浦街道社区卫生服务中心室内装修工程",
            "text": "盈浦街道社区卫生服务中心室内装修工程",
            "recordId": "rec-2"
          },
          "title": "退回补正后工程名称同步规则",
          "body": "1. 状态为“退回补正”时允许申报方修改工程名称并重新提交；重提后列表、在途指标及抽屉标题实时同步新名称。\n2. 若导出台账任务提交发生在修改之前，则生成快照保留提交时刻的工程名称。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxe2hf-udv",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-3-name\"]",
            "label": "香花桥街道工业园区厂房加固维修工程",
            "text": "香花桥街道工业园区厂房加固维修工程",
            "recordId": "rec-3"
          },
          "title": "已备案工程名称锁定规则",
          "body": "1. 状态变为“已备案”终态后工程名称锁定不可编辑，确保与已签发电子备案凭证一致。\n2. 后续列表检索、凭证预览及台账导出均以此锁定名称作为唯一法定名称。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxe2qj-m43",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-4-name\"]",
            "label": "朱家角镇古镇临街商铺立面修缮工程",
            "text": "朱家角镇古镇临街商铺立面修缮工程",
            "recordId": "rec-4"
          },
          "title": "工程名称超长显示与导出规则",
          "body": "1. 列表单元格超长时保留完整可读展示或悬浮完整内容，不截断关键项目识别信息。\n2. 导出 Excel 台账时写入未截断的完整工程名称字符串，确保区县月报核对完整。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxe2zn-jbg",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-name\"]",
            "label": "夏阳街道某连锁咖啡门店装修改造工程",
            "text": "夏阳街道某连锁咖啡门店装修改造工程",
            "recordId": "rec-5"
          },
          "title": "工程名称与详情抽屉一致性规则",
          "body": "1. 列表行工程名称与点击“详情审核”滑出抽屉内的工程名称同源渲染，保证查看与审批对象严格一致。\n2. 多条件组合筛选或切换街镇视角后，列表与导出结果中的工程名称始终与单据主表同步。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxepr0-rkv",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"list-title\"]",
            "label": "工程备案列表",
            "text": "工程备案列表"
          },
          "title": "工程备案列表数据范围与默认排序",
          "body": "1. 列表行严格受区县审核员/街镇巡查员数据范围控制（引 PERM-01、PERM-02），列表右上角“共 N 条”实时统计筛选后总条数（导出限流阈值上限 5000 条）。\n2. 默认按提交时间倒序排列，提交时间相同时按备案编号字典序稳定排列，且导出文件行序与列表一致。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxf2ya-vnn",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-street\"]",
            "label": "夏阳街道",
            "text": "夏阳街道",
            "recordId": "rec-5"
          },
          "title": "适用街镇导出汇总口径",
          "body": "1. 选中具体街镇并点击“导出台账”时，导出的 Excel 仅包含该街镇且满足关键词、状态交集的跨分页全部记录。\n2. 未选具体街镇时，按当前账号全部可管辖街镇顺序（受默认列表排序控制）全量导出。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxf363-bqp",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-4-street\"]",
            "label": "朱家角镇",
            "text": "朱家角镇",
            "recordId": "rec-4"
          },
          "title": "适用街镇枚举字典对齐规则",
          "body": "1. 列表展示与顶部“适用街镇”下拉框共用同一套区县行政街镇标准字典。\n2. 导出台账时按标准街镇名称输出，避免历史别名或简称导致透视表无法分组汇总。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxf3d5-det",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-3-street\"]",
            "label": "香花桥街道",
            "text": "香花桥街道",
            "recordId": "rec-3"
          },
          "title": "已备案单据街镇归属锁定规则",
          "body": "1. 单据审批通过进入“已备案”状态后，适用街镇归属同步锁定不可调整。\n2. 按街镇条件筛选或导出月度台账时，长期归入该锁定街镇统计口径。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxf3jt-26b",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-2-street\"]",
            "label": "盈浦街道",
            "text": "盈浦街道",
            "recordId": "rec-2"
          },
          "title": "退回补正单据所属街镇约束",
          "body": "1. 退回补正重提时若变更适用街镇归属，列表实时迁移至新街镇筛选视图，原街镇巡查员（引 PERM-02）随即失去查看权限。\n2. 仅当提交至有效辖区街镇后，方可重新进入“待审核”流转队列。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxf3q9-pxv",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-1-street\"]",
            "label": "夏阳街道",
            "text": "夏阳街道",
            "recordId": "rec-1"
          },
          "title": "适用街镇数据权限判定依据",
          "body": "1. 系统依据工程实际所属“适用街镇”字段划分辖区归属，作为街镇巡查员数据隔离核心判定依据（引 PERM-02）。\n2. 区县审核员（引 PERM-01）可浏览并审批全部适用街镇提交的备案工程。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxhz92-e35",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-2-code\"]",
            "label": "SB-2026-0041",
            "text": "SB-2026-0041",
            "recordId": "rec-2"
          },
          "title": "退回补正单据编号保留规则",
          "body": "1. 区县审核员在抽屉点击“退回补正”后状态变更为“退回补正”，原 SB-YYYY-NNNN 编号保持不变以便企业定位补正。\n2. 退回状态下导出台账仍展示该临时申报编号及“退回补正”当前状态。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxhzj9-e6m",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-3-code\"]",
            "label": "BA-2026-039",
            "text": "BA-2026-039",
            "recordId": "rec-3"
          },
          "title": "已备案正式编号不可变更规则",
          "body": "1. 审批通过后签发正式电子备案号 BA-YYYY-NNN，一经生成终身固化不可手动修改。\n2. 列表页、电子备案凭证及异步导出台账均展示正式备案号并作为对账主键。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxiydg-11n",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-month\"]",
            "label": "本月累计申报5当前视角：区县审核员",
            "text": "本月累计申报5当前视角：区县审核员"
          },
          "title": "本月累计申报权限视角规则",
          "body": "1. 卡片副文案实时显示当前登录角色视角；区县审核员（引 PERM-01）汇总全区月度申报总量。\n2. 街镇巡查员（引 PERM-02）仅累计本人所属街镇辖区提交的单据数量。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxj2kl-xwm",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-1-amountWan\"]",
            "label": "86.5",
            "text": "86.5",
            "recordId": "rec-1"
          },
          "title": "申报金额数值精度与导出格式",
          "body": "1. 列表以“万元”为单位固定保留 1 位小数展示（详情抽屉同步一致），不四舍五入抹平分毫。\n2. 导出 Excel 台账时按标准数值类型输出（单位：万元），支持区县监管月报直接求和统计。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxl95s-e3l",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
            "label": "在途备案数3含待审核与退回补正单据",
            "text": "在途备案数3含待审核与退回补正单据"
          },
          "title": "在途备案数实时刷新时机",
          "body": "1. 在详情抽屉点击“审核通过”签发 BA-YYYY-NNN 后，当前单据退出在途备案集合，指标数值实时减 1。\n2. 执行“退回补正”时单据仍属在途备案范围，数值保持不变；新增备案提交后实时加 1。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxlalc-29k",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
            "label": "在途备案数3含待审核与退回补正单据",
            "text": "在途备案数3含待审核与退回补正单据"
          },
          "title": "在途备案数角色数据隔离",
          "body": "1. 区县审核员（引 PERM-01）按全区在途备案全量统计；街镇巡查员（引 PERM-02）仅统计本人所属辖区范围内的在途单据。\n2. 切换视角或账号登录时同步按权限口径重算指标数值。\n\n123",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-07T00:50:09.567Z"
        },
        {
          "id": "cmt-mxbxlbk8-cvu",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
            "label": "在途备案数3含待审核与退回补正单据",
            "text": "在途备案数3含待审核与退回补正单据"
          },
          "title": "在途备案数空态与归零规则",
          "body": "1. 当权限范围内无待审核或退回补正单据时，指标卡展示 0 而不隐藏卡片。\n2. 列表切换至空态预设或筛出 0 条记录时，顶部指标仍反映全域在途备案总数。",
          "changeId": "0001-备案导出优化",
          "status": "confirmed",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
              "label": "在途备案数3含待审核与退回补正单据",
              "text": "在途备案数3含待审核与退回补正单据"
            },
            "title": "在途备案数空态与归零规则",
            "body": "1. 当权限范围内无待审核或退回补正单据时，指标卡展示 0 而不隐藏卡片。\n2. 列表切换至空态预设或筛出 0 条记录时，顶部指标仍反映全域在途备案总数。",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-07T01:59:58.707Z"
        },
        {
          "id": "cmt-mxbxlcmg-xeb",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
            "label": "在途备案数3含待审核与退回补正单据",
            "text": "在途备案数3含待审核与退回补正单据"
          },
          "title": "在途备案数3含待审核与退回补正单据",
          "body": "",
          "changeId": "0001-备案导出优化",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "[data-comment-anchor=\"kpi-active-filings\"]",
              "label": "在途备案数3含待审核与退回补正单据",
              "text": "在途备案数3含待审核与退回补正单据"
            },
            "title": "在途备案数3含待审核与退回补正单据",
            "body": "123",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-07T01:46:09.700Z"
        },
        {
          "id": "cmt-mxbxll3z-l15",
          "route": "#/filing/list",
          "target": {
            "selector": "[aria-label=\"适用街镇\"]",
            "label": "适用街镇",
            "text": "全部街镇夏阳街道盈浦街道香花桥街道朱家角镇"
          },
          "title": "适用街镇下拉筛选规则",
          "body": "1. 默认值为“全部街镇”，下拉枚举取自辖区标准街镇字典，切换后立即重绘列表并联动更新“共 N 条”汇总与分页。\n2. 与关键词、备案状态条件取交集后作为“导出台账”的最终导出筛选集（引 PERM-01、PERM-02）。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxnhwv-w7c",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"keyword-label\"]",
            "label": "备案编号 / 工程名称",
            "text": "备案编号 / 工程名称"
          },
          "title": "关键词输入筛选与导出联动",
          "body": "1. 支持输入备案编号或工程名称关键词，忽略大小写并去除首尾空格进行模糊匹配。\n2. 输入后无需额外翻页即可实时过滤当前列表；点击“导出台账”时严格按当前关键词命中全集导出（上限 5000 条）。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxnmf1-wfx",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"street-label\"]",
            "label": "适用街镇",
            "text": "适用街镇"
          },
          "title": "适用街镇维度与权限联动",
          "body": "1. 区县审核员（引 PERM-01）可切换查看全部街镇或指定单个街镇数据。\n2. 街镇巡查员（引 PERM-02）底层强制锁定本街镇辖区数据，选择非本辖区街镇时命中结果为空集。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxqttc-wor",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-name\"]",
            "label": "夏阳街道某连锁咖啡门店装修改造工程",
            "text": "夏阳街道某连锁咖啡门店装修改造工程",
            "recordId": "rec-5"
          },
          "title": "工程名称特殊字符导出转义规则",
          "body": "1. 工程名称中含“/”、括号或引号等特殊字符时，列表按纯文本安全转义展示以防样式错位或脚本注入。\n2. 异步导出台账时对公式前缀字符做安全转义，同时保留原始标点可读性。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxr08g-cmd",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"btn-reset\"]",
            "label": "重置",
            "text": "重置"
          },
          "title": "筛选条件一键重置规则",
          "body": "1. 点击“重置”后同时清空关键词输入框，并将“适用街镇”恢复为“全部街镇”、“备案状态”恢复为“全部状态”。\n2. 重置后自动按默认提交时间倒序重查权限内全量列表，同步恢复第 1 页及全部导出筛选范围。",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "div:nth-of-type(4) > button:nth-of-type(2)",
              "label": "重置",
              "text": "重置"
            },
            "title": "筛选条件一键重置规则",
            "body": "1. 点击“重置”后同时清空关键词输入框，并将“适用街镇”恢复为“全部街镇”、“备案状态”恢复为“全部状态”。\n2. 重置后自动按默认提交时间倒序重查权限内全量列表，同步恢复第 1 页及全部导出筛选范围。",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "原定位依赖行列顺序，已改为稳定标识，请复核",
          "deleted": false,
          "updatedAt": "2026-12-18T06:28:54.651Z"
        },
        {
          "id": "cmt-mxbxwd1b-ums",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-code\"]",
            "label": "BA-2026-038",
            "text": "BA-2026-038",
            "recordId": "rec-5"
          },
          "title": "正式备案编号导出与追溯口径",
          "body": "1. 已备案终态单据在台账导出中列首输出正式备案号 BA-YYYY-NNN，并保持文本格式防止 Excel 科学计数或前导零丢失。\n2. 点击该行右侧“详情审核”进入抽屉时仅展示只读信息与关闭按钮，隐藏审批操作。",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T14:51:55.402Z"
        },
        {
          "id": "cmt-mxbxwejb-lke",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-code\"]",
            "label": "BA-2026-038",
            "text": "BA-2026-038",
            "recordId": "rec-5"
          },
          "title": "BA-2026-038",
          "body": "",
          "changeId": "0001-备案导出优化",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "tr:nth-of-type(5) > td:nth-of-type(1)",
              "label": "BA-2026-038",
              "text": "BA-2026-038"
            },
            "title": "BA-2026-038",
            "body": "798",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-06T14:31:36.032Z"
        },
        {
          "id": "cmt-mxbymy6g-i1z",
          "route": "#/filing/receipts",
          "target": {
            "selector": "[data-comment-anchor=\"receipt-info\"]",
            "label": "电子凭证编号：BA-2026-039工程名称：香",
            "text": "电子凭证编号：BA-2026-039工程名称：香花桥街道工业园区",
            "surface": "receipt-preview"
          },
          "title": "电子凭证编号：BA-2026-039工程名称：香",
          "body": "",
          "changeId": "0001-备案导出优化",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/receipts",
            "target": {
              "selector": "[data-surface=\"receipt-preview\"] > div:nth-of-type(2)",
              "label": "电子凭证编号：BA-2026-039工程名称：香",
              "text": "电子凭证编号：BA-2026-039工程名称：香花桥街道工业园区",
              "surface": "receipt-preview"
            },
            "title": "电子凭证编号：BA-2026-039工程名称：香",
            "body": "",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-06T14:52:14.382Z"
        },
        {
          "id": "cmt-0002-01",
          "route": "#/filing/contractors",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-contractor-blacklisted\"]",
            "label": "黑名单 / 预警企业",
            "text": "黑名单 / 预警企业",
            "surface": "",
            "when": "state:default",
            "recordId": ""
          },
          "title": "黑名单与预警企业统计口径",
          "body": "1. 统计当前区县在册施工单位中信用状态处于“黑名单”或“预警”的企业总数。\n2. 企业安全许可证距到期不足 30 日或存在逾期未闭环整改单时自动标为“预警”；解除或整改闭环后实时减1 。",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "AI",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/contractors",
            "target": {
              "selector": "[data-comment-anchor=\"kpi-contractor-blacklisted\"]",
              "label": "黑名单 / 预警企业",
              "text": "黑名单 / 预警企业",
              "surface": "",
              "when": "state:default",
              "recordId": ""
            },
            "title": "黑名单与预警企业统计口径",
            "body": "1. 统计当前区县在册施工单位中信用状态处于“黑名单”或“预警”的企业总数。\n2. 企业安全许可证距到期不足 30 日或存在逾期未闭环整改单时自动标为“预警”；解除或整改闭环后实时减1 。123",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-07T02:08:28.483Z"
        },
        {
          "id": "cmt-0002-02",
          "route": "#/filing/contractors",
          "target": {
            "selector": "[data-comment-anchor=\"btn-add-contractor\"]",
            "label": "登记施工单位",
            "text": "登记施工单位",
            "surface": "",
            "when": "state:default",
            "recordId": ""
          },
          "title": "登记施工单位准入与查重校验",
          "body": "1. 仅区县审核员（引 PERM-01）可见并点击建档；街镇巡查员（引 PERM-02）隐藏该按钮。\n2. 提交建档时按统一社会信用代码全局唯一查重，重复企业拦截提示并引导打开已有档案。",
          "changeId": "0002-施工单位档案",
          "status": "confirmed",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": {
            "route": "#/filing/contractors",
            "target": {
              "selector": "[data-comment-anchor=\"btn-add-contractor\"]",
              "label": "登记施工单位",
              "text": "登记施工单位",
              "surface": "",
              "when": "state:default",
              "recordId": ""
            },
            "title": "登记施工单位准入与查重校验",
            "body": "1. 仅区县审核员（引 PERM-01）可见并点击建档；街镇巡查员（引 PERM-02）隐藏该按钮。\n2. 提交建档时按统一社会信用代码全局唯一查重，重复企业拦截提示并引导打开已有档案。",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01",
              "PERM-02"
            ]
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-07T02:08:01.379Z"
        },
        {
          "id": "cmt-0002-03",
          "route": "#/filing/contractors",
          "target": {
            "selector": "[data-comment-anchor=\"btn-toggle-blacklist\"]",
            "label": "列入黑名单 / 解除黑名单按钮",
            "text": "列入黑名单",
            "surface": "contractor-drawer",
            "when": "state:default",
            "recordId": "con-1"
          },
          "title": "黑名单管控权限与工程申报拦截规则",
          "body": "1. 仅区县审核员（引 PERM-01）可执行列入黑名单或解除黑名单操作；街镇巡查员（引 PERM-02）在抽屉仅看档案不可操作。\n2. 列入黑名单后在黑名单禁报期（默认 180 天）内新提交开工备案申报将直接拦截提醒。",
          "changeId": "0002-施工单位档案",
          "status": "confirmed",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": {
            "route": "#/filing/contractors",
            "target": {
              "selector": "[data-comment-anchor=\"btn-toggle-blacklist\"]",
              "label": "列入黑名单 / 解除黑名单按钮",
              "text": "列入黑名单",
              "surface": "contractor-drawer",
              "when": "state:default",
              "recordId": "con-1"
            },
            "title": "黑名单管控权限与工程申报拦截规则",
            "body": "1. 仅区县审核员（引 PERM-01）可执行列入黑名单或解除黑名单操作；街镇巡查员（引 PERM-02）在抽屉仅看档案不可操作。\n2. 列入黑名单后在黑名单禁报期（默认 180 天）内新提交开工备案申报将直接拦截提醒。",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01",
              "PERM-02"
            ]
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T15:22:02.667Z"
        },
        {
          "id": "cmt-0003-01",
          "route": "#/filing/rectify",
          "target": {
            "selector": "[data-comment-anchor=\"kpi-rectify-overdue\"]",
            "label": "超期未补正指标卡",
            "text": "超期未补正",
            "surface": "",
            "when": "state:default",
            "recordId": ""
          },
          "title": "超期未补正判定与计数口径",
          "body": "1. 当前自然日期大于“补正截止日期”且施工单位尚未重新提交材料的单据自动标为“已逾期”。\n2. 街镇巡查员视角仅统计本辖区逾期数量，区县审核员统计全区逾期总数。",
          "changeId": "0003-退回补正台账",
          "status": "confirmed",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": {
            "route": "#/filing/rectify",
            "target": {
              "selector": "[data-comment-anchor=\"kpi-rectify-overdue\"]",
              "label": "超期未补正指标卡",
              "text": "超期未补正",
              "surface": "",
              "when": "state:default",
              "recordId": ""
            },
            "title": "超期未补正判定与计数口径",
            "body": "1. 当前自然日期大于“补正截止日期”且施工单位尚未重新提交材料的单据自动标为“已逾期”。\n2. 街镇巡查员视角仅统计本辖区逾期数量，区县审核员统计全区逾期总数。",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01",
              "PERM-02"
            ]
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-07T03:12:31.305Z"
        },
        {
          "id": "cmt-0003-02",
          "route": "#/filing/rectify",
          "target": {
            "selector": "[data-comment-anchor=\"btn-urge-overdue\"]",
            "label": "批量催办逾期按钮",
            "text": "批量催办逾期",
            "surface": "",
            "when": "state:default",
            "recordId": ""
          },
          "title": "批量催办逾期频次与权限规则",
          "body": "1. 仅区县审核员（引 PERM-01）可执行批量催办，街镇巡查员（引 PERM-02）隐藏该按钮。\n2. 同一备案单据 24 小时内仅触发 1 次站内与短信催办，防止重复骚扰施工联系人。",
          "changeId": "0003-退回补正台账",
          "status": "confirmed",
          "author": "AI",
          "ruleRefs": [
            "PERM-01",
            "PERM-02"
          ],
          "depId": "",
          "basis": {
            "route": "#/filing/rectify",
            "target": {
              "selector": "[data-comment-anchor=\"btn-urge-overdue\"]",
              "label": "批量催办逾期按钮",
              "text": "批量催办逾期",
              "surface": "",
              "when": "state:default",
              "recordId": ""
            },
            "title": "批量催办逾期频次与权限规则",
            "body": "1. 仅区县审核员（引 PERM-01）可执行批量催办，街镇巡查员（引 PERM-02）隐藏该按钮。\n2. 同一备案单据 24 小时内仅触发 1 次站内与短信催办，防止重复骚扰施工联系人。",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01",
              "PERM-02"
            ]
          },
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-06T15:19:10.761Z"
        },
        {
          "id": "cmt-0003-03",
          "route": "#/filing/rectify",
          "target": {
            "selector": "[data-comment-anchor=\"btn-auto-void\"]",
            "label": "标记自动作废按钮",
            "text": "标记自动作废",
            "surface": "rectify-drawer",
            "when": "state:default",
            "recordId": "rtf-3"
          },
          "title": "超期自动作废宽限期口径",
          "body": "1. 按区建管委法制科确认口径，退回补正超期未重提触发系统自动作废前的补正逾期宽限期为 7 个自然日（见 DEP-001）。\n2. 标记作废后单据退出待补正台账，且不再计入在途备案数指标。",
          "changeId": "0003-退回补正台账",
          "status": "confirmed",
          "author": "AI",
          "ruleRefs": [
            "PERM-01"
          ],
          "depId": "DEP-001",
          "basis": {
            "route": "#/filing/rectify",
            "target": {
              "selector": "[data-comment-anchor=\"btn-auto-void\"]",
              "label": "标记自动作废按钮",
              "text": "标记自动作废",
              "surface": "rectify-drawer",
              "when": "state:default",
              "recordId": "rtf-3"
            },
            "title": "超期自动作废宽限期口径",
            "body": "1. 退回补正超期未重提触发系统自动作废前的补正逾期宽限期，需由区建管委法制科拍板按 7 个自然日或 15 个工作日执行（见 DEP-001）。\n2. 标记作废后单据退出待补正台账，且不再计入在途备案数指标。",
            "source": "human-confirm",
            "ruleRefs": [
              "PERM-01"
            ]
          },
          "reviewReason": "按 0003 归档及 DEP-001 的既有答复恢复，保留原始确认记录",
          "deleted": false,
          "updatedAt": "2026-12-06T15:22:06.763Z"
        },
        {
          "id": "cmt-mxck5u1r-73h",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-amountWan\"]",
            "label": "36.8",
            "text": "36.8",
            "recordId": "rec-5"
          },
          "title": "36.8",
          "body": "",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "tr:nth-of-type(5) > td:nth-of-type(5)",
              "label": "36.8",
              "text": "36.8"
            },
            "title": "36.8",
            "body": "324",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-18T06:29:02.458Z"
        },
        {
          "id": "cmt-mxck621y-1il",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-amountWan\"]",
            "label": "36.8",
            "text": "36.8",
            "recordId": "rec-5"
          },
          "title": "36.8",
          "body": "",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "tr:nth-of-type(5) > td:nth-of-type(5)",
              "label": "36.8",
              "text": "36.8"
            },
            "title": "36.8",
            "body": "",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-18T06:29:01.090Z"
        },
        {
          "id": "cmt-mxck6fzq-4px",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-4-type\"]",
            "label": "修缮改造",
            "text": "修缮改造",
            "recordId": "rec-4"
          },
          "title": "修缮改造",
          "body": "",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "tr:nth-of-type(4) > td:nth-of-type(4)",
              "label": "修缮改造",
              "text": "修缮改造"
            },
            "title": "修缮改造",
            "body": "",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-18T06:28:56.275Z"
        },
        {
          "id": "cmt-mxck7hva-s34",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"search-keyword\"]",
            "label": "search-keyword"
          },
          "title": "search-keyword",
          "body": "",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "[data-comment-anchor=\"search-keyword\"]",
              "label": "search-keyword"
            },
            "title": "search-keyword",
            "body": "",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-18T06:28:53.211Z"
        },
        {
          "id": "cmt-mxck89fy-ueu",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-2-submittedAt\"]",
            "label": "2026-12-04 09:45",
            "text": "2026-12-04 09:45",
            "recordId": "rec-2"
          },
          "title": "2026-12-04 09:45",
          "body": "",
          "changeId": "0002-施工单位档案",
          "status": "needs-review",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": {
            "route": "#/filing/list",
            "target": {
              "selector": "tr:nth-of-type(2) > td:nth-of-type(7)",
              "label": "2026-12-04 09:45",
              "text": "2026-12-04 09:45"
            },
            "title": "2026-12-04 09:45",
            "body": "",
            "source": "human-confirm",
            "ruleRefs": []
          },
          "reviewReason": "空白或疑似测试残留，原确认文字保留在 basis，请核实后填写",
          "deleted": false,
          "updatedAt": "2026-12-18T06:28:59.074Z"
        },
        {
          "id": "cmt-mxsfvv30-hzn",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-amountWan\"]",
            "label": "36.8",
            "text": "36.8",
            "recordId": "rec-5"
          },
          "title": "36.8",
          "body": "",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-18T03:39:20.988Z"
        },
        {
          "id": "cmt-mxsfw0os-e33",
          "route": "#/filing/list",
          "target": {
            "selector": "[data-comment-anchor=\"filing-rec-5-submittedAt\"]",
            "label": "2026-11-28 17:30",
            "text": "2026-11-28 17:30",
            "recordId": "rec-5"
          },
          "title": "2026-11-28 17:30",
          "body": "",
          "changeId": "0001-备案导出优化",
          "status": "pending",
          "author": "PM",
          "ruleRefs": [],
          "depId": "",
          "basis": null,
          "reviewReason": "",
          "deleted": false,
          "updatedAt": "2026-12-18T03:39:28.252Z"
        }
      ]
    }
  },
  "numbering": {
    "初始基线": {
      "ids": [
        "cmt-init-01",
        "cmt-init-03",
        "cmt-init-04"
      ],
      "locked": false
    },
    "待排期 · 0001-备案导出优化": {
      "ids": [
        "cmt-init-02",
        "cmt-mxbxdcwl-rbg",
        "cmt-mxbxdhrh-7fg",
        "cmt-mxbxdmcj-o04",
        "cmt-mxbxdn1w-ypz",
        "cmt-mxbxe0xo-lxg",
        "cmt-mxbxe1o3-72n",
        "cmt-mxbxe26r-3qw",
        "cmt-mxbxe2hf-udv",
        "cmt-mxbxe2qj-m43",
        "cmt-mxbxe2zn-jbg",
        "cmt-mxbxepr0-rkv",
        "cmt-mxbxf2ya-vnn",
        "cmt-mxbxf363-bqp",
        "cmt-mxbxf3d5-det",
        "cmt-mxbxf3jt-26b",
        "cmt-mxbxf3q9-pxv",
        "cmt-mxbxhz92-e35",
        "cmt-mxbxhzj9-e6m",
        "cmt-mxbxiydg-11n",
        "cmt-mxbxj2kl-xwm",
        "cmt-mxbxl95s-e3l",
        "cmt-mxbxlalc-29k",
        "cmt-mxbxlbk8-cvu",
        "cmt-mxbxlcmg-xeb",
        "cmt-mxbxll3z-l15",
        "cmt-mxbxnhwv-w7c",
        "cmt-mxbxnmf1-wfx",
        "cmt-mxbxqttc-wor",
        "cmt-mxbxwd1b-ums",
        "cmt-mxbxwejb-lke",
        "cmt-mxsfvv30-hzn",
        "cmt-mxsfw0os-e33",
        "cmt-mxbymy6g-i1z"
      ],
      "locked": false
    },
    "2026-S02": {
      "ids": [
        "cmt-mxbxr08g-cmd",
        "cmt-mxck5u1r-73h",
        "cmt-mxck621y-1il",
        "cmt-mxck6fzq-4px",
        "cmt-mxck7hva-s34",
        "cmt-mxck89fy-ueu",
        "cmt-0002-01",
        "cmt-0002-02",
        "cmt-0002-03",
        "cmt-0003-01",
        "cmt-0003-02",
        "cmt-0003-03"
      ],
      "locked": true
    }
  }
};
