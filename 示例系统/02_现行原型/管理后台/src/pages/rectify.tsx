import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  FileText,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ShellPageContext } from '@/review-shell';

interface RectifyRecord {
  id: string;
  code: string;
  projectName: string;
  contractor: string;
  street: string;
  rejectReason: string;
  deadlineAt: string;
  rectifyStatus: '待补正' | '已重提待复核' | '已逾期';
}

const MOCK_RECTIFY: RectifyRecord[] = [
  {
    id: 'rtf-1',
    code: 'SB-2026-0041',
    projectName: '盈浦街道社区卫生服务中心室内装修工程',
    contractor: '华筑装饰工程有限公司',
    street: '盈浦街道',
    rejectReason: '缺少施工平面布置图及消防器材配置清单盖章扫描件',
    deadlineAt: '2026-12-10',
    rectifyStatus: '待补正',
  },
  {
    id: 'rtf-2',
    code: 'SB-2026-0037',
    projectName: '夏阳街道农贸市场顶棚加固修缮工程',
    contractor: '上海建安市政有限公司',
    street: '夏阳街道',
    rejectReason: '需补充特种作业人员有效上岗证编号',
    deadlineAt: '2026-12-08',
    rectifyStatus: '已重提待复核',
  },
  {
    id: 'rtf-3',
    code: 'SB-2026-0029',
    projectName: '香花桥街道物流园办公区隔断改造工程',
    contractor: '江南古建营造有限公司',
    street: '香花桥街道',
    rejectReason: '施工单位安全许可证临期，需提交延期证明或更换施工单位',
    deadlineAt: '2026-11-29',
    rectifyStatus: '已逾期',
  },
  {
    id: 'rtf-4',
    code: 'SB-2026-0035',
    projectName: '夏阳街道沿街餐饮店厨房排烟改造工程',
    contractor: '晨光装饰工程有限公司',
    street: '夏阳街道',
    rejectReason: '施工合同工期起止时间与申报表填写不一致',
    deadlineAt: '2026-12-12',
    rectifyStatus: '待补正',
  },
];

export function RectifyPage({ ctx }: { ctx: ShellPageContext }) {
  const [records, setRecords] = useState<RectifyRecord[]>(MOCK_RECTIFY);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('全部');
  const [streetFilter, setStreetFilter] = useState('全部街镇');
  const [toastMsg, setToastMsg] = useState('');

  const isDistrictAuditor = ctx.role === '区县审核员';
  const authorized = useMemo(() => records.filter(r => isDistrictAuditor || r.street === '夏阳街道'), [records, isDistrictAuditor]);

  const visibleRows = useMemo(() => {
    if (ctx.pageState === 'empty') return [];
    const kw = keyword.trim().toLowerCase();
    return authorized.filter((item) => {
      if (streetFilter !== '全部街镇' && item.street !== streetFilter) return false;
      if (statusFilter !== '全部' && item.rectifyStatus !== statusFilter) return false;
      if (kw) {
        return (
          item.code.toLowerCase().includes(kw) ||
          item.projectName.toLowerCase().includes(kw) ||
          item.contractor.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [authorized, ctx.pageState, isDistrictAuditor, streetFilter, statusFilter, keyword]);

  const pendingCount = useMemo(
    () => authorized.filter((r) => r.rectifyStatus === '待补正').length,
    [authorized]
  );
  const resubmitCount = useMemo(
    () => authorized.filter((r) => r.rectifyStatus === '已重提待复核').length,
    [authorized]
  );
  const overdueCount = useMemo(
    () => authorized.filter((r) => r.rectifyStatus === '已逾期').length,
    [authorized]
  );

  const drawerItem = useMemo(
    () => authorized.find((r) => r.id === ctx.selectedRecordId) || (!ctx.selectedRecordId ? authorized[0] : undefined),
    [authorized, ctx.selectedRecordId]
  );

  const handleVoid = (target: RectifyRecord) => {
    setRecords((prev) => prev.filter((r) => r.id !== target.id));
    ctx.closeSurface();
    setToastMsg(`已将逾期补正单「${target.code}」标记为自动作废并移出待补正台账`);
  };

  const handleReset = () => {
    setKeyword('');
    setStatusFilter('全部');
    setStreetFilter('全部街镇');
  };

  return (
    <AdminLayout ctx={ctx} pageTitle="退回补正台账">
      {toastMsg && (
        <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4" />
            {toastMsg}
          </span>
          <button type="button" onClick={() => setToastMsg('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {ctx.pageState === 'overdue-alert' && (
        <div className="flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>逾期预警：当前有 {overdueCount} 条退回补正单已超过截止期限，请及时批量催办或核查作废条件。</span>
        </div>
      )}

      {/* 顶部统计指标 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          data-comment-anchor="kpi-rectify-pending"
          data-change-id="0003-退回补正台账"
          className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
        >
          <div className="text-xs text-[#909399]">当前待补正</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#303133]">{pendingCount}</span>
            <span className="text-xs text-[#909399]">待企业重新提交</span>
          </div>
        </div>
        <div className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
          <div className="text-xs text-[#909399]">已重提待复核</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#409EFF]">{resubmitCount}</span>
            <span className="text-xs text-[#909399]">待区县二次审核</span>
          </div>
        </div>
        <div
          data-comment-anchor="kpi-rectify-overdue"
          data-change-id="0003-退回补正台账"
          className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
        >
          <div className="text-xs text-[#909399]">超期未补正</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-rose-600">{overdueCount}</span>
            <span className="text-xs text-[#909399]">触发宽限期跟踪</span>
          </div>
        </div>
      </div>

      {/* 检索与筛选栏 */}
      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <div className="mb-1 text-xs text-[#606266]">编号 / 工程名称 / 施工单位</div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#909399]" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="输入关键词"
                className="h-9 w-64 rounded border border-[#dcdfe6] pl-8 pr-3 text-sm focus:border-[#409EFF] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs text-[#606266]">补正状态</div>
            <select
              aria-label="补正状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 w-40 rounded border border-[#dcdfe6] bg-white px-2.5 text-sm focus:border-[#409EFF] focus:outline-none"
            >
              <option value="全部">全部状态</option>
              <option value="待补正">待补正</option>
              <option value="已重提待复核">已重提待复核</option>
              <option value="已逾期">已逾期</option>
            </select>
          </div>

          <div>
            <div className="mb-1 text-xs text-[#606266]">适用街镇</div>
            <select
              aria-label="适用街镇筛选"
              value={streetFilter}
              onChange={(e) => setStreetFilter(e.target.value)}
              className="h-9 w-40 rounded border border-[#dcdfe6] bg-white px-2.5 text-sm focus:border-[#409EFF] focus:outline-none"
            >
              <option value="全部街镇">全部街镇</option>
              <option value="夏阳街道">夏阳街道</option>
              <option value="盈浦街道">盈浦街道</option>
              <option value="香花桥街道">香花桥街道</option>
              <option value="朱家角镇">朱家角镇</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setToastMsg(`查询完成，共匹配 ${visibleRows.length} 条补正记录`)}
              className="h-9 rounded bg-[#409EFF] px-4 text-sm text-white transition hover:bg-[#66b1ff]"
            >
              查询
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center gap-1 rounded border border-[#dcdfe6] bg-white px-3.5 text-sm text-[#606266] hover:border-[#409EFF] hover:text-[#409EFF]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </button>
          </div>
        </div>
      </div>

      {/* 台账主表 */}
      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="text-[15px] font-semibold text-[#303133]">退回补正跟踪列表</span>
            <span className="text-xs text-[#909399]">共 {visibleRows.length} 条</span>
          </div>

          {isDistrictAuditor && (
            <button
              type="button"
              data-change-id="0003-退回补正台账"
              data-comment-anchor="btn-urge-overdue"
              onClick={() => setToastMsg(`已向 ${overdueCount} 条逾期补正单对应施工联系人发送站内与短信催办`)}
              className="inline-flex h-8 items-center gap-1.5 rounded bg-[#409EFF] px-3.5 text-xs font-medium text-white hover:bg-[#66b1ff]"
            >
              <BellRing className="h-3.5 w-3.5" />
              批量催办逾期
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#ebeef5] bg-[#f5f7fa] text-xs font-semibold text-[#606266]">
              <tr>
                <th className="px-4 py-3">备案编号</th>
                <th className="px-4 py-3">工程名称</th>
                <th className="px-4 py-3">施工单位</th>
                <th className="px-4 py-3">适用街镇</th>
                <th className="px-4 py-3">退回补正原因</th>
                <th className="px-4 py-3">补正截止日期</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ebeef5]">
              {visibleRows.map((item) => (
                <tr key={item.id} className="hover:bg-[#f5f7fa]">
                  <td className="px-4 py-3 font-mono text-xs text-[#606266]">{item.code}</td>
                  <td className="px-4 py-3 font-medium text-[#303133]">{item.projectName}</td>
                  <td className="px-4 py-3 text-[#606266]">{item.contractor}</td>
                  <td className="px-4 py-3 text-[#606266]">{item.street}</td>
                  <td className="max-w-xs truncate px-4 py-3 text-xs text-[#606266]" title={item.rejectReason}>
                    {item.rejectReason}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#606266]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#909399]" />
                      {item.deadlineAt}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {item.rectifyStatus === '待补正' && <Badge variant="warning">待补正</Badge>}
                    {item.rectifyStatus === '已重提待复核' && (
                      <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-700">
                        已重提待复核
                      </Badge>
                    )}
                    {item.rectifyStatus === '已逾期' && (
                      <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">
                        已逾期
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => ctx.openSurface('rectify-drawer', item.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#409EFF] hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      查看补正
                    </button>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-[#909399]">
                    当前筛选或状态预设下暂无退回补正记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 右侧补正跟踪与作废处理抽屉 */}
      {ctx.activeSurface === 'rectify-drawer' && drawerItem && (
        <div className="fixed inset-0 z-30 flex justify-end bg-slate-900/30">
          <div data-surface="rectify-drawer" className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#ebeef5] px-5 py-4">
              <div>
                <div className="text-base font-semibold text-[#303133]">退回补正详情</div>
                <div className="font-mono text-xs text-[#909399]">{drawerItem.code}</div>
              </div>
              <button
                type="button"
                onClick={ctx.closeSurface}
                className="rounded p-1 text-[#909399] hover:bg-[#f5f7fa] hover:text-[#303133]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm">
              <div className="rounded bg-[#f5f7fa] p-3.5">
                <div className="text-xs text-[#909399]">工程名称</div>
                <div className="mt-1 font-medium text-[#303133]">{drawerItem.projectName}</div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">当前状态</div>
                  <div className="mt-1 font-semibold text-[#303133]">{drawerItem.rectifyStatus}</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">补正截止日期</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerItem.deadlineAt}</div>
                </div>
                <div className="col-span-2 rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">施工单位</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerItem.contractor}</div>
                </div>
                <div className="col-span-2 rounded border border-amber-200 bg-amber-50 p-3 text-amber-800">
                  <div className="font-semibold">审批退回意见</div>
                  <div className="mt-1">{drawerItem.rejectReason}</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#ebeef5] px-5 py-3">
              <Button variant="outline" size="sm" onClick={ctx.closeSurface}>
                关闭
              </Button>
              {isDistrictAuditor && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setToastMsg(`已向「${drawerItem.contractor}」发送一次单条催办短信`)}
                  >
                    发送催办短信
                  </Button>
                  <button
                    type="button"
                    data-change-id="0003-退回补正台账"
                    data-comment-anchor="btn-auto-void"
                    onClick={() => handleVoid(drawerItem)}
                    className="inline-flex h-8 items-center gap-1 rounded bg-rose-600 px-3.5 text-xs font-medium text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    标记自动作废
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
