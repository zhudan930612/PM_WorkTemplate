export const ROUTES = [
  {
    route: '#/filing/list',
    module: '工程备案',
    title: '工程备案列表',
    pageFile: 'src/pages/filing-list.tsx',
    changeId: 'INIT',
    states: [
      { key: 'default', label: '默认列表' },
      { key: 'empty', label: '空列表态' },
      { key: 'import-error', label: '异常提示态' }
    ]
  },
  {
    route: '#/filing/receipts',
    module: '工程备案',
    title: '电子备案凭证',
    pageFile: 'src/pages/filing-receipts.tsx',
    changeId: 'INIT',
    states: [
      { key: 'default', label: '默认凭证列表' },
      { key: 'empty', label: '空列表态' }
    ]
  },
  {
    route: '#/filing/contractors',
    module: '工程备案',
    title: '施工单位档案',
    pageFile: 'src/pages/contractors.tsx',
    changeId: '0002-施工单位档案',
    states: [
      { key: 'default', label: '默认档案列表' },
      { key: 'empty', label: '空列表态' },
      { key: 'blacklist-alert', label: '黑名单预警态' }
    ]
  },
  {
    route: '#/filing/rectify',
    module: '工程备案',
    title: '退回补正台账',
    pageFile: 'src/pages/rectify.tsx',
    changeId: '0003-退回补正台账',
    states: [
      { key: 'default', label: '默认台账' },
      { key: 'empty', label: '空列表态' },
      { key: 'overdue-alert', label: '逾期预警态' }
    ]
  }
];
