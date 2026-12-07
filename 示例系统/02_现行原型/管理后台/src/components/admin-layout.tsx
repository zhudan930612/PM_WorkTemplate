import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  ChevronDown,
  ClipboardCheck,
  FileCheck2,
  FolderKanban,
  Menu,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { ShellPageContext } from '@/review-shell';

const TOP_TABS = ['企业中心', '备案管理', '巡查管理', '运营管理', '系统管理'];

const SIDE_MENUS = [
  { key: 'filing-list', route: '#/filing/list', label: '工程备案列表', icon: FolderKanban },
  { key: 'filing-receipts', route: '#/filing/receipts', label: '电子备案凭证', icon: FileCheck2 },
  { key: 'contractors', route: '#/filing/contractors', label: '施工单位档案', icon: Building2 },
  { key: 'rectify', route: '#/filing/rectify', label: '退回补正台账', icon: ClipboardCheck },
  { key: 'stats', route: '', label: '统计分析', icon: BarChart3 },
];

const TAB_ROUTES = [
  { route: '#/filing/list', label: '工程备案列表' },
  { route: '#/filing/receipts', label: '电子备案凭证' },
  { route: '#/filing/contractors', label: '施工单位档案' },
  { route: '#/filing/rectify', label: '退回补正台账' },
];

export function AdminLayout({
  ctx,
  pageTitle,
  children,
}: {
  ctx: ShellPageContext;
  pageTitle: string;
  children: React.ReactNode;
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeTopTab, setActiveTopTab] = useState('备案管理');

  return (
    <div className="flex h-full w-full flex-col bg-[#f0f2f5] text-[#303133]">
      {/* 顶部深蓝主导航栏（贴顶 y=0，56px 高） */}
      <header className="flex h-14 shrink-0 items-center gap-4 bg-[#1a2b4a] px-5 text-white shadow-sm">
        <button
          type="button"
          onClick={() => setSidebarCollapsed((v) => !v)}
          title={sidebarCollapsed ? '展开左侧菜单' : '收起左侧菜单'}
          className="flex h-8 w-9 items-center justify-center rounded border border-white/20 text-white/80 hover:bg-white/10 hover:text-white"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2.5 whitespace-nowrap font-semibold tracking-wide">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-[#409EFF] to-[#00c6ff]">
            <ShieldCheck className="h-4 w-4 text-white" />
          </span>
          <span className="text-[15px]">小型工程综合纳管平台</span>
        </div>

        <nav className="mx-auto flex items-center gap-1 overflow-x-auto">
          {TOP_TABS.map((tab) => {
            const active = tab === activeTopTab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTopTab(tab)}
                className={`whitespace-nowrap rounded px-4 py-2 text-sm transition ${
                  active
                    ? 'font-semibold text-white shadow-[inset_0_-2px_0_#ffffff]'
                    : 'text-white/65 hover:text-white'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 whitespace-nowrap text-sm text-white">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#5b7bb0]">
            <User className="h-4 w-4" />
          </span>
          <span>{ctx.role}</span>
          <ChevronDown className="h-3.5 w-3.5 text-white/75" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* 左侧可折叠浅色菜单 */}
        <aside
          className={`shrink-0 border-r border-[#ebeef5] bg-white py-3 transition-all duration-200 ${
            sidebarCollapsed ? 'w-[52px]' : 'w-[200px]'
          }`}
        >
          {SIDE_MENUS.map((m) => {
            const Icon = m.icon;
            const active = m.route ? ctx.activeRoute.route === m.route : false;
            return (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  if (m.route) ctx.navigate(m.route);
                }}
                title={sidebarCollapsed ? m.label : undefined}
                className={`flex w-full items-center gap-2.5 border-l-[3px] px-4 py-2.5 text-left text-sm transition ${
                  active
                    ? 'border-[#409EFF] bg-[#ecf3ff] font-semibold text-[#409EFF]'
                    : 'border-transparent text-[#606266] hover:bg-[#f5f7fa]'
                } ${sidebarCollapsed ? 'justify-center px-0' : ''} ${!m.route ? 'opacity-65' : ''}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#409EFF]' : 'text-[#909399]'}`} />
                {!sidebarCollapsed && (
                  <div className="min-w-0 flex-1 truncate">{m.label}</div>
                )}
              </button>
            );
          })}
        </aside>

        {/* 右侧全宽内容区 */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#f0f2f5]">
          <div className="flex h-10 shrink-0 items-center border-b border-[#ebeef5] bg-white px-6 text-sm text-[#606266]">
            <span>{activeTopTab}</span>
            <span className="mx-2 text-[#909399]">&gt;</span>
            <span className="text-[#303133]">{pageTitle}</span>
          </div>

          <div className="flex h-10 shrink-0 items-center gap-2 border-b border-[#ebeef5] bg-white px-3">
            {TAB_ROUTES.map((t) => (
              <button
                key={t.route}
                type="button"
                onClick={() => ctx.navigate(t.route)}
                className={`inline-flex h-8 items-center gap-2 rounded border px-3.5 text-[13px] ${
                  ctx.activeRoute.route === t.route
                    ? 'border-[#409EFF]/40 bg-[#ecf3ff]/40 text-[#409EFF]'
                    : 'border-[#ebeef5] bg-white text-[#606266] hover:text-[#409EFF]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <main className="flex-1 space-y-4 overflow-auto p-5">{children}</main>
        </div>
      </div>
    </div>
  );
}
