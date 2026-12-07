import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { ShellPageContext } from '@/review-shell';

interface ContractorRecord {
  id: string;
  creditCode: string;
  name: string;
  qualLevel: '建筑装修装饰二级' | '市政公用工程三级' | '建筑工程总承包二级';
  certNo: string;
  certExpireAt: string;
  contactName: string;
  contactPhone: string;
  activeProjects: number;
  creditStatus: '正常' | '预警' | '黑名单';
  blacklistReason?: string;
}

const MOCK_CONTRACTORS: ContractorRecord[] = [
  {
    id: 'con-1',
    creditCode: '91310118MA1JL8823X',
    name: '上海建安市政有限公司',
    qualLevel: '市政公用工程三级',
    certNo: 'D331089241',
    certExpireAt: '2028-06-30',
    contactName: '张伟',
    contactPhone: '138****4120',
    activeProjects: 3,
    creditStatus: '正常',
  },
  {
    id: 'con-2',
    creditCode: '91310118324590112A',
    name: '华筑装饰工程有限公司',
    qualLevel: '建筑装修装饰二级',
    certNo: 'D231047812',
    certExpireAt: '2026-12-28',
    contactName: '李敏',
    contactPhone: '139****7751',
    activeProjects: 2,
    creditStatus: '预警',
    blacklistReason: '安全生产许可证距到期不足 30 日',
  },
  {
    id: 'con-3',
    creditCode: '91310118697201839K',
    name: '沪西建设集团有限公司',
    qualLevel: '建筑工程总承包二级',
    certNo: 'D231012569',
    certExpireAt: '2029-03-15',
    contactName: '陈志强',
    contactPhone: '136****9083',
    activeProjects: 4,
    creditStatus: '正常',
  },
  {
    id: 'con-4',
    creditCode: '91310118570841226M',
    name: '江南古建营造有限公司',
    qualLevel: '建筑装修装饰二级',
    certNo: 'D231066308',
    certExpireAt: '2027-11-20',
    contactName: '周明',
    contactPhone: '137****3318',
    activeProjects: 1,
    creditStatus: '黑名单',
    blacklistReason: '存在未按规范围挡施工且逾期未完成整改',
  },
  {
    id: 'con-5',
    creditCode: '91310118MA1JN4457P',
    name: '晨光装饰工程有限公司',
    qualLevel: '建筑装修装饰二级',
    certNo: 'D231094510',
    certExpireAt: '2028-09-10',
    contactName: '王芳',
    contactPhone: '135****6029',
    activeProjects: 2,
    creditStatus: '正常',
  },
];

export function ContractorsPage({ ctx }: { ctx: ShellPageContext }) {
  const [contractors, setContractors] = useState<ContractorRecord[]>(MOCK_CONTRACTORS);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('全部');
  const [qualFilter, setQualFilter] = useState('全部');
  const [toastMsg, setToastMsg] = useState('');

  const isDistrictAuditor = ctx.role === '区县审核员';

  const visibleRows = useMemo(() => {
    if (ctx.pageState === 'empty') return [];
    const kw = keyword.trim().toLowerCase();
    return contractors.filter((item) => {
      if (statusFilter !== '全部' && item.creditStatus !== statusFilter) return false;
      if (qualFilter !== '全部' && item.qualLevel !== qualFilter) return false;
      if (kw) {
        return item.name.toLowerCase().includes(kw) || item.creditCode.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [contractors, ctx.pageState, keyword, statusFilter, qualFilter]);

  const normalCount = useMemo(
    () => contractors.filter((c) => c.creditStatus === '正常').length,
    [contractors]
  );
  const riskCount = useMemo(
    () => contractors.filter((c) => c.creditStatus === '黑名单' || c.creditStatus === '预警').length,
    [contractors]
  );

  const drawerItem = useMemo(
    () => contractors.find((c) => c.id === ctx.selectedRecordId) || contractors[0],
    [contractors, ctx.selectedRecordId]
  );

  const handleToggleBlacklist = (target: ContractorRecord) => {
    const nextBlack = target.creditStatus !== '黑名单';
    setContractors((prev) =>
      prev.map((c) =>
        c.id === target.id
          ? {
              ...c,
              creditStatus: nextBlack ? '黑名单' : '正常',
              blacklistReason: nextBlack ? '区县审核员人工核查列入黑名单' : undefined,
            }
          : c
      )
    );
    setToastMsg(
      nextBlack
        ? `已将「${target.name}」列入黑名单（禁报期内限制新工程申报）`
        : `已将「${target.name}」解除黑名单并恢复正常信用状态`
    );
  };

  const handleReset = () => {
    setKeyword('');
    setStatusFilter('全部');
    setQualFilter('全部');
  };

  return (
    <AdminLayout ctx={ctx} pageTitle="施工单位档案">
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

      {ctx.pageState === 'blacklist-alert' && (
        <div className="flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>预警提醒：当前有 1 家企业处于黑名单禁报期、1 家企业资质有效期不足 30 日，请核查在途工程。</span>
        </div>
      )}

      {/* 顶部统计指标 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div
          data-comment-anchor="kpi-contractor-total"
          data-change-id="0002-施工单位档案"
          className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
        >
          <div className="text-xs text-[#909399]">在册施工单位</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#303133]">{contractors.length}</span>
            <span className="text-xs text-[#909399]">区县备案主体库</span>
          </div>
        </div>
        <div className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
          <div className="text-xs text-[#909399]">资质正常企业</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-emerald-600">{normalCount}</span>
            <span className="text-xs text-[#909399]">可正常承接小散工程</span>
          </div>
        </div>
        <div
          data-comment-anchor="kpi-contractor-blacklisted"
          data-change-id="0002-施工单位档案"
          className="rounded border border-[#ebeef5] bg-white px-5 py-3.5 shadow-[0_1px_4px_rgba(0,0,0,0.04)]"
        >
          <div className="text-xs text-[#909399]">黑名单 / 预警企业</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-rose-600">{riskCount}</span>
            <span className="text-xs text-[#909399]">含资质临期及受限单位</span>
          </div>
        </div>
      </div>

      {/* 检索与筛选栏 */}
      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <div className="mb-1 text-xs text-[#606266]">企业名称 / 信用代码</div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#909399]" />
              <input
                data-comment-anchor="contractor-search"
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="输入企业名称或社会信用代码"
                className="h-9 w-64 rounded border border-[#dcdfe6] pl-8 pr-3 text-sm focus:border-[#409EFF] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 text-xs text-[#606266]">信用状态</div>
            <select
              aria-label="信用状态筛选"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 w-36 rounded border border-[#dcdfe6] bg-white px-2.5 text-sm focus:border-[#409EFF] focus:outline-none"
            >
              <option value="全部">全部状态</option>
              <option value="正常">正常</option>
              <option value="预警">预警</option>
              <option value="黑名单">黑名单</option>
            </select>
          </div>

          <div>
            <div className="mb-1 text-xs text-[#606266]">资质等级</div>
            <select
              aria-label="资质等级筛选"
              value={qualFilter}
              onChange={(e) => setQualFilter(e.target.value)}
              className="h-9 w-48 rounded border border-[#dcdfe6] bg-white px-2.5 text-sm focus:border-[#409EFF] focus:outline-none"
            >
              <option value="全部">全部资质等级</option>
              <option value="建筑装修装饰二级">建筑装修装饰二级</option>
              <option value="市政公用工程三级">市政公用工程三级</option>
              <option value="建筑工程总承包二级">建筑工程总承包二级</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setToastMsg(`查询完成，共匹配 ${visibleRows.length} 家施工单位`)}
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

      {/* 企业档案台账 */}
      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2.5">
            <span className="text-[15px] font-semibold text-[#303133]">施工单位档案列表</span>
            <span className="text-xs text-[#909399]">共 {visibleRows.length} 家</span>
          </div>

          {isDistrictAuditor && (
            <button
              type="button"
              data-change-id="0002-施工单位档案"
              data-comment-anchor="btn-add-contractor"
              onClick={() => setToastMsg('演示登记新施工单位建档弹窗')}
              className="inline-flex h-8 items-center gap-1 rounded bg-[#409EFF] px-3.5 text-xs font-medium text-white hover:bg-[#66b1ff]"
            >
              <Plus className="h-3.5 w-3.5" />
              登记施工单位
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#ebeef5] bg-[#f5f7fa] text-xs font-semibold text-[#606266]">
              <tr>
                <th className="px-4 py-3">统一社会信用代码</th>
                <th className="px-4 py-3">施工单位名称</th>
                <th className="px-4 py-3">资质等级</th>
                <th className="px-4 py-3">资质有效期</th>
                <th className="px-4 py-3">联系人 / 电话</th>
                <th className="px-4 py-3">关联工程数</th>
                <th className="px-4 py-3">信用状态</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ebeef5]">
              {visibleRows.map((item) => (
                <tr key={item.id} className="hover:bg-[#f5f7fa]">
                  <td className="px-4 py-3 font-mono text-xs text-[#606266]">{item.creditCode}</td>
                  <td className="px-4 py-3 font-medium text-[#303133]">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-[#909399]" />
                      {item.name}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#606266]">{item.qualLevel}</td>
                  <td className="px-4 py-3 text-xs text-[#606266]">{item.certExpireAt}</td>
                  <td className="px-4 py-3 text-xs text-[#606266]">
                    {item.contactName} · {item.contactPhone}
                  </td>
                  <td className="px-4 py-3 text-[#606266]">{item.activeProjects}</td>
                  <td className="px-4 py-3">
                    {item.creditStatus === '正常' && <Badge variant="success">正常</Badge>}
                    {item.creditStatus === '预警' && <Badge variant="warning">预警</Badge>}
                    {item.creditStatus === '黑名单' && (
                      <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">
                        黑名单
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => ctx.openSurface('contractor-drawer', item.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#409EFF] hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      档案详情
                    </button>
                  </td>
                </tr>
              ))}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-sm text-[#909399]">
                    当前筛选或状态预设下暂无施工单位档案
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 右侧企业档案与黑名单管控抽屉 */}
      {ctx.activeSurface === 'contractor-drawer' && drawerItem && (
        <div className="fixed inset-0 z-30 flex justify-end bg-slate-900/30">
          <div data-surface="contractor-drawer" className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#ebeef5] px-5 py-4">
              <div>
                <div className="text-base font-semibold text-[#303133]">{drawerItem.name}</div>
                <div className="font-mono text-xs text-[#909399]">{drawerItem.creditCode}</div>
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
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">信用状态</div>
                  <div className="mt-1 font-semibold text-[#303133]">{drawerItem.creditStatus}</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">资质证书号</div>
                  <div className="mt-1 font-mono font-medium text-[#303133]">{drawerItem.certNo}</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">资质等级</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerItem.qualLevel}</div>
                </div>
                <div className="rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">有效期至</div>
                  <div className="mt-1 font-medium text-[#303133]">{drawerItem.certExpireAt}</div>
                </div>
                <div className="col-span-2 rounded border border-[#ebeef5] p-3">
                  <div className="text-[#909399]">企业联系人</div>
                  <div className="mt-1 font-medium text-[#303133]">
                    {drawerItem.contactName}（{drawerItem.contactPhone}）
                  </div>
                </div>
              </div>

              {drawerItem.blacklistReason && (
                <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  <div className="font-semibold">风险 / 管控说明</div>
                  <div className="mt-1">{drawerItem.blacklistReason}</div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#ebeef5] px-5 py-3">
              <Button variant="outline" size="sm" onClick={ctx.closeSurface}>
                关闭
              </Button>
              {isDistrictAuditor && (
                <button
                  type="button"
                  data-change-id="0002-施工单位档案"
                  data-comment-anchor="btn-toggle-blacklist"
                  onClick={() => handleToggleBlacklist(drawerItem)}
                  className={`inline-flex h-8 items-center gap-1 rounded px-3.5 text-xs font-medium text-white ${
                    drawerItem.creditStatus === '黑名单'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {drawerItem.creditStatus === '黑名单' ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      解除黑名单
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      列入黑名单
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
