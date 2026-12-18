import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ShellPageContext } from '@/review-shell';

interface FilingRecord {
  id: string;
  code: string;
  name: string;
  street: string;
  type: string;
  amountWan: number;
  status: '待审核' | '退回补正' | '已备案';
  submittedAt: string;
  contractor: string;
}

const MOCK_RECORDS: FilingRecord[] = [
  {
    id: 'rec-1',
    code: 'SB-2026-0042',
    name: '青浦区夏阳街道老旧小区雨污分流改造工程',
    street: '夏阳街道',
    type: '市政维修',
    amountWan: 86.5,
    status: '待审核',
    submittedAt: '2026-12-05 14:20',
    contractor: '上海建安市政有限公司',
  },
  {
    id: 'rec-2',
    code: 'SB-2026-0041',
    name: '盈浦街道社区卫生服务中心室内装修工程',
    street: '盈浦街道',
    type: '住宅/商业装修',
    amountWan: 54.0,
    status: '退回补正',
    submittedAt: '2026-12-04 09:45',
    contractor: '华筑装饰工程有限公司',
  },
  {
    id: 'rec-3',
    code: 'BA-2026-039',
    name: '香花桥街道工业园区厂房加固维修工程',
    street: '香花桥街道',
    type: '厂房改造',
    amountWan: 92.0,
    status: '已备案',
    submittedAt: '2026-12-02 16:10',
    contractor: '沪西建设集团有限公司',
  },
  {
    id: 'rec-4',
    code: 'SB-2026-0040',
    name: '朱家角镇古镇临街商铺立面修缮工程',
    street: '朱家角镇',
    type: '修缮改造',
    amountWan: 48.2,
    status: '待审核',
    submittedAt: '2026-12-01 11:05',
    contractor: '江南古建营造有限公司',
  },
  {
    id: 'rec-5',
    code: 'BA-2026-038',
    name: '夏阳街道某连锁咖啡门店装修改造工程',
    street: '夏阳街道',
    type: '住宅/商业装修',
    amountWan: 36.8,
    status: '已备案',
    submittedAt: '2026-11-28 17:30',
    contractor: '晨光装饰工程有限公司',
  },
];

export function FilingListPage({ ctx }: { ctx: ShellPageContext }) {
  const [records, setRecords] = useState<FilingRecord[]>(MOCK_RECORDS);
  const [keyword, setKeyword] = useState('');
  const [streetFilter, setStreetFilter] = useState('全部街镇');
  const [statusFilter, setStatusFilter] = useState('全部');
  const [toastMsg, setToastMsg] = useState('');

  const isDistrictAuditor = ctx.role === '区县审核员';
  const authorized = useMemo(() => records.filter(r => isDistrictAuditor || r.street === '夏阳街道'), [records, isDistrictAuditor]);

  const visibleRecords = useMemo(() => {
    if (ctx.pageState === 'empty') return [];
    return authorized
      .filter((r) => {
        if (streetFilter !== '全部街镇' && r.street !== streetFilter) return false;
        if (statusFilter !== '全部' && r.status !== statusFilter) return false;
        if (keyword.trim()) {
          const kw = keyword.trim().toLowerCase();
          return r.code.toLowerCase().includes(kw) || r.name.toLowerCase().includes(kw);
        }
        return true;
      })
      .sort((a, b) => {
        const cmp = b.submittedAt.localeCompare(a.submittedAt);
        return cmp !== 0 ? cmp : a.code.localeCompare(b.code);
      });
  }, [authorized, ctx.pageState, isDistrictAuditor, streetFilter, statusFilter, keyword]);

  const activeCount = useMemo(
    () => authorized.filter((r) => r.status === '待审核' || r.status === '退回补正').length,
    [authorized]
  );
  const doneCount = useMemo(() => authorized.filter((r) => r.status === '已备案').length, [authorized]);

  const drawerRecord = useMemo(
    () => authorized.find((r) => r.id === ctx.selectedRecordId) || (!ctx.selectedRecordId ? authorized[0] : undefined),
    [authorized, ctx.selectedRecordId]
  );

  const handleApprove = (id: string) => {
    setRecords((prev) =>
      prev.map((r, idx) => (r.id === id ? { ...r, status: '已备案', code: `BA-2026-04${idx}` } : r))
    );
    ctx.closeSurface();
    setToastMsg('已审核通过并签发正式电子备案编号');
  };

  const handleReject = (id: string) => {
    setRecords((prev) => prev.map((r) => (r.id === id ? { ...r, status: '退回补正' } : r)));
    ctx.closeSurface();
    setToastMsg('已退回施工企业补正');
  };

  const handleReset = () => {
    setKeyword('');
    setStreetFilter('全部街镇');
    setStatusFilter('全部');
  };

  return (
    <AdminLayout ctx={ctx} pageTitle="工程备案列表">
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

      {ctx.pageState === 'import-error' && (
        <div className="flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>异常态预设：单次导出超出 5000 条上限，请缩小街镇或状态筛选范围后重试。</span>
        </div>
      )}

      {/* 顶部指标卡 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          data-comment-anchor="kpi-active-filings"
          className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
        >
          <div className="text-xs text-[#909399]">在途备案数</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#303133]">{activeCount}</span>
            <span className="text-xs text-[#909399]">含待审核与退回补正单据</span>
          </div>
        </div>
        <div data-comment-anchor="kpi-month" className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
          <div className="text-xs text-[#909399]">本月累计申报</div>
          <div data-comment-anchor="kpi-month-value" className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#303133]">{authorized.filter(r => r.submittedAt.startsWith('2026-12')).length}</span>
            <span className="text-xs text-[#909399]">当前视角：{ctx.role}</span>
          </div>
        </div>
        <div className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
          <div className="text-xs text-[#909399]">已完成备案</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-emerald-600">{doneCount}</span>
            <span className="text-xs text-[#909399]">已签发电子备案凭证</span>
          </div>
        </div>
      </div>

      {/* 筛选条件白底卡片 */}
      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <div data-comment-anchor="keyword-label" className="mb-1 text-xs text-[#606266]">备案编号 / 工程名称</div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#909399]" />
              <input
                data-comment-anchor="search-keyword"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="输入关键词"
                className="h-9 w-64 rounded border border-[#dcdfe6] pl-8 pr-3 text-sm focus:border-[#409EFF] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div data-comment-anchor="street-label" className="mb-1 text-xs text-[#606266]">适用街镇</div>
            <select
              aria-label="适用街镇"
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

          <div>
            <div className="mb-1 text-xs text-[#606266]">备案状态</div>
            <select
              aria-label="备案状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 w-40 rounded border border-[#dcdfe6] bg-white px-2.5 text-sm focus:border-[#409EFF] focus:outline-none"
            >
              <option value="全部">全部状态</option>
              <option value="待审核">待审核</option>
              <option value="退回补正">退回补正</option>
              <option value="已备案">已备案</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setToastMsg(`查询完成，共匹配 ${visibleRecords.length} 条记录`)}
              className="h-9 rounded bg-[#409EFF] px-4 text-sm text-white transition hover:bg-[#66b1ff]"
            >
              查询
            </button>
            <button
              data-comment-anchor="btn-reset"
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

      {/* 列表主白底卡片 */}
      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span data-comment-anchor="list-title" className="text-[15px] font-semibold text-[#303133]">工程备案列表</span>
            <span className="text-xs text-[#909399]">共 {visibleRecords.length} 条</span>
          </div>

          {isDistrictAuditor && (<div className="flex items-center gap-2">
            <button
              type="button"
              data-change-id="0001-备案导出优化"
              data-comment-anchor="btn-export-excel"
              onClick={() => setToastMsg(`已提交异步导出任务（当前命中 ${visibleRecords.length} 条）`)}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-[#dcdfe6] bg-white px-3 text-xs text-[#606266] hover:border-[#409EFF] hover:text-[#409EFF]"
            >
              <Download className="h-3.5 w-3.5" />
              导出台账
            </button>
            <button
              type="button"
              onClick={() => setToastMsg('演示新增备案申报弹窗入口')}
              className="inline-flex h-8 items-center gap-1 rounded bg-[#409EFF] px-3.5 text-xs font-medium text-white hover:bg-[#66b1ff]"
            >
              <Plus className="h-3.5 w-3.5" />
              新增备案
            </button>
          </div>)}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#ebeef5] bg-[#f5f7fa] text-xs font-semibold text-[#606266]">
              <tr>
                <th data-comment-anchor="code-title" className="px-4 py-3">备案编号</th>
                <th className="px-4 py-3">工程名称</th>
                <th className="px-4 py-3">适用街镇</th>
                <th className="px-4 py-3">工程类型</th>
                <th className="px-4 py-3">申报金额（万元）</th>
                <th className="px-4 py-3">状态</th>
                <th className="px-4 py-3">提交时间</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ebeef5]">
              {visibleRecords.map((item) => (
                <tr data-record-id={item.id} key={item.id} className="hover:bg-[#f5f7fa]">
                  <td data-comment-anchor={`filing-${item.id}-code`} className="px-4 py-3 font-mono text-xs text-[#606266]">{item.code}</td>
                  <td data-comment-anchor={`filing-${item.id}-name`} className="px-4 py-3 font-medium text-[#409EFF]">{item.name}</td>
                  <td data-comment-anchor={`filing-${item.id}-street`} className="px-4 py-3 text-[#606266]">{item.street}</td>
                  <td data-comment-anchor={`filing-${item.id}-type`} className="px-4 py-3 text-[#606266]">{item.type}</td>
                  <td data-comment-anchor={`filing-${item.id}-amountWan`} className="px-4 py-3 text-[#606266]">{item.amountWan.toFixed(1)}</td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        item.status === '已备案'
                          ? 'success'
                          : item.status === '待审核'
                            ? 'warning'
                            : 'secondary'
                      }
                    >
                      {item.status}
                    </Badge>
                  </td>
                  <td data-comment-anchor={`filing-${item.id}-submittedAt`} className="px-4 py-3 text-xs text-[#909399]">{item.submittedAt}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => ctx.openSurface('filing-drawer', item.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#409EFF] hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      详情审核
                    </button>
                  </td>
                </tr>
              ))}
              {visibleRecords.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-[#909399]">
                    当前筛选或状态预设下暂无工程备案记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 底部分页条 */}
        <div className="mt-4 flex items-center justify-end gap-3 border-t border-[#ebeef5] pt-3 text-xs text-[#606266]">
          <span>共 {visibleRecords.length} 条</span>
          <select className="h-7 rounded border border-[#dcdfe6] bg-white px-2">
            <option>10条/页</option>
            <option>20条/页</option>
          </select>
          <div className="flex items-center gap-1.5">
            <button type="button" className="rounded p-1 text-[#909399] hover:bg-[#f5f7fa]">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-semibold text-[#409EFF]">1</span>
            <button type="button" className="rounded p-1 text-[#909399] hover:bg-[#f5f7fa]">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 右侧详情核验抽屉（data-surface="filing-drawer"） */}
      {ctx.activeSurface === 'filing-drawer' && drawerRecord && (
        <div className="fixed inset-0 z-30 flex justify-end bg-slate-900/30">
          <div
            data-surface="filing-drawer"
            className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#ebeef5] px-5 py-4">
              <div>
                <div className="text-base font-semibold text-[#303133]">工程备案核验详情</div>
                <div className="text-xs text-[#909399]">{drawerRecord.code}</div>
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
                <div className="mt-1 font-medium text-[#303133]">{drawerRecord.name}</div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">适用街镇</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerRecord.street}</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">工程类型</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerRecord.type}</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">合同金额</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerRecord.amountWan} 万元</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">当前状态</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerRecord.status}</div>
                </div>
                <div className="col-span-2 rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">施工单位</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerRecord.contractor}</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#ebeef5] px-5 py-3">
              <Button variant="outline" size="sm" onClick={ctx.closeSurface}>
                关闭
              </Button>
              {isDistrictAuditor && drawerRecord.status === '待审核' && (
                <>
                  <Button variant="outline" size="sm" onClick={() => handleReject(drawerRecord.id)}>
                    退回补正
                  </Button>
                  <button
                    type="button"
                    data-comment-anchor="btn-approve-filing"
                    onClick={() => handleApprove(drawerRecord.id)}
                    className="h-8 rounded bg-[#409EFF] px-3.5 text-xs font-medium text-white hover:bg-[#66b1ff]"
                  >
                    审核通过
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
