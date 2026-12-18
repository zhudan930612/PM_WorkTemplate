import React, { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileCheck2, Search, ShieldCheck, X } from 'lucide-react';
import { AdminLayout } from '@/components/admin-layout';
import { Badge } from '@/components/ui/badge';
import type { ShellPageContext } from '@/review-shell';

interface ReceiptItem {
  id: string;
  receiptNo: string;
  projectName: string;
  street: string;
  issuedAt: string;
  sealStatus: '已签电子印章' | '已注销';
}

const MOCK_RECEIPTS: ReceiptItem[] = [
  {
    id: 'rcp-1',
    receiptNo: 'BA-2026-039',
    projectName: '香花桥街道工业园区厂房加固维修工程',
    street: '香花桥街道',
    issuedAt: '2026-12-03 10:15',
    sealStatus: '已签电子印章',
  },
  {
    id: 'rcp-3',
    receiptNo: 'BA-2026-037',
    projectName: '盈浦街道历史维修工程',
    street: '盈浦街道',
    issuedAt: '2026-11-27 10:00',
    sealStatus: '已注销',
  },
  {
    id: 'rcp-2',
    receiptNo: 'BA-2026-038',
    projectName: '夏阳街道某连锁咖啡门店装修改造工程',
    street: '夏阳街道',
    issuedAt: '2026-11-29 09:20',
    sealStatus: '已签电子印章',
  },
];

export function FilingReceiptsPage({ ctx }: { ctx: ShellPageContext }) {
  const [keyword, setKeyword] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const authorized = useMemo(() => MOCK_RECEIPTS.filter(r => ctx.role === '区县审核员' || r.street === '夏阳街道'), [ctx.role]);
  const rows = useMemo(() => {
    if (ctx.pageState === 'empty') return [];
    const kw = keyword.trim().toLowerCase();
    return authorized.filter(
      (r) => !kw || r.receiptNo.toLowerCase().includes(kw) || r.projectName.toLowerCase().includes(kw)
    );
  }, [ctx.pageState, keyword, authorized]);

  const activeReceipt = useMemo(
    () => authorized.find((r) => r.id === ctx.selectedRecordId) || (!ctx.selectedRecordId ? authorized[0] : undefined),
    [ctx.selectedRecordId, authorized]
  );

  return (
    <AdminLayout ctx={ctx} pageTitle="电子备案凭证">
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

      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#909399]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索凭证编号或工程名称..."
              className="h-9 w-72 rounded border border-[#dcdfe6] pl-8 pr-3 text-sm focus:border-[#409EFF] focus:outline-none"
            />
          </div>
          <div className="text-xs text-[#909399]">仅已通过区县终审的工程自动签发电子备案凭证</div>
        </div>
      </div>

      <div className="rounded border border-[#ebeef5] bg-white px-5 py-4 shadow-[0_1px_4px_rgba(0,0,0,0.04)]">
        <div className="mb-3.5 flex items-baseline justify-between">
          <span className="text-[15px] font-semibold text-[#303133]">已签发电子凭证（{rows.length}）</span>
        </div>

        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#ebeef5] bg-[#f5f7fa] text-xs font-semibold text-[#606266]">
            <tr>
              <th className="px-4 py-3">电子凭证号</th>
              <th className="px-4 py-3">工程名称</th>
              <th className="px-4 py-3">适用街镇</th>
              <th className="px-4 py-3">签章状态</th>
              <th className="px-4 py-3">签发时间</th>
              <th className="px-4 py-3 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ebeef5]">
            {rows.map((item) => (
              <tr key={item.id} className="hover:bg-[#f5f7fa]">
                <td className="px-4 py-3 font-mono text-xs text-[#606266]">{item.receiptNo}</td>
                <td className="px-4 py-3 font-medium text-[#409EFF]">{item.projectName}</td>
                <td className="px-4 py-3 text-[#606266]">{item.street}</td>
                <td className="px-4 py-3">
                  <Badge variant={item.sealStatus === '已注销' ? 'warning' : 'success'}>{item.sealStatus}</Badge>
                </td>
                <td className="px-4 py-3 text-xs text-[#909399]">{item.issuedAt}</td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => ctx.openSurface('receipt-preview', item.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#409EFF] hover:underline"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      预览凭证
                    </button>
                    <button
                      type="button"
                      data-comment-anchor={item.id === 'rcp-1' ? 'btn-download-receipt' : 'download-'+item.id}
                      disabled={item.sealStatus !== '已签电子印章'}
                      onClick={() => setToastMsg(`正在生成带二维码电子回执 PDF：${item.receiptNo}`)}
                      className="inline-flex items-center gap-1 text-xs text-[#606266] hover:text-[#409EFF]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      下载PDF
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-sm text-[#909399]">
                  当前条件下暂无电子备案凭证
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {ctx.activeSurface === 'receipt-preview' && activeReceipt && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/35 p-4">
          <div data-surface="receipt-preview" className="w-full max-w-lg rounded-lg bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#ebeef5] pb-3">
              <div className="flex items-center gap-2 font-semibold text-[#303133]">
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
                <span>小型工程电子备案凭证预览</span>
              </div>
              <button type="button" onClick={ctx.closeSurface} className="text-[#909399] hover:text-[#303133]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div data-comment-anchor="receipt-info" className="my-4 space-y-2 rounded border border-emerald-200 bg-emerald-50/40 p-4 text-sm">
              <div>
                <span className="text-[#909399]">电子凭证编号：</span>
                <span className="font-mono font-semibold">{activeReceipt.receiptNo}</span>
              </div>
              <div>
                <span className="text-[#909399]">工程名称：</span>
                <span>{activeReceipt.projectName}</span>
              </div>
              <div>
                <span className="text-[#909399]">签发时间：</span>
                <span>{activeReceipt.issuedAt}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={ctx.closeSurface}
                className="h-8 rounded border border-[#dcdfe6] px-3 text-xs text-[#606266]"
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
