import {TaskGroups,taskNames} from '@review-tasks';
import {SceneTools} from '@scene-tools';
import {useReviewSave} from '@review-save';
import {numberReview, sprintLabel, sprintOptionsFor, latestSprint, sprintPreference} from '@review-numbers';
import {ReviewDrawer, reviewBounds, useReviewDrawer, avoidReviewDock} from '@review-drawer';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  Layers,
  ListChecks,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react';

export interface CommentTarget {
  selector: string;
  label: string;
  text?: string;
  surface?: string;
  when?: string;
  recordId?: string;
}

export type CommentStatus = 'pending' | 'confirmed' | 'needs-review' | 'question';

export interface CommentItem {
  number?: number;
  id: string;
  route: string;
  target: CommentTarget;
  title: string;
  body: string;
  changeId: string;
  status: CommentStatus;
  author: string;
  ruleRefs: string[];
  depId?: string;
  basis?: Record<string, unknown> | null;
  reviewReason?: string;
  deleted: boolean;
  updatedAt: string;
}

export interface ModuleCommentFile {
  schemaVersion: number;
  module: string;
  updatedAt: string;
  items: CommentItem[];
}

export interface PrototypeRouteDef {
  route: string;
  module: string;
  title: string;
  pageFile: string;
  changeId: string;
  states: { key: string; label: string }[];
}

export interface PrototypeChangeSummary {
  changeId: string;
  title: string;
  status: string;
  sprint: string;
  mergeStage?: 'draft' | 'synced' | 'archived';
}

export type MergeFilterKey = 'all' | 'draft' | 'synced' | 'live';

export interface PrototypeOfflineData {
  schemaVersion: number;
  systemName: string;
  endType: string;
  routes: PrototypeRouteDef[];
  changes: PrototypeChangeSummary[];
  syncedCommentIds?: string[];
  syncedCommentFingerprints?: Record<string, string>;
  commentsByModule: Record<string, ModuleCommentFile>;
}

export interface ShellPageContext {
  activeRoute: PrototypeRouteDef;
  role: string;
  pageState: string;
  activeSurface: string | null;
  activeTab: string;
  selectedRecordId: string | null;
  pureMode: boolean;
  selectedSprint: string;
  selectedChangeId: string;
  changes: PrototypeChangeSummary[];
  navigate: (route: string) => void;
  openSurface: (surface: string, recordId?: string | null) => void;
  closeSurface: () => void;
  setActiveTab: (tab: string) => void;
  setPageState: (state: string) => void;
}

declare global {
  interface Window {
    __PROTOTYPE_DATA__?: PrototypeOfflineData;
  }
}

function formatUpdatedAt(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildBasisSnapshot(item: CommentItem) {
  return {
    route: item.route,
    target: item.target,
    title: item.title,
    body: item.body,
    source: 'human-confirm',
    ruleRefs: item.ruleRefs || [],
  };
}

function isElementVisible(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function cssEscapeAttr(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function isUniqueSelector(sel: string): boolean {
  try {
    return document.querySelectorAll(sel).length === 1;
  } catch {
    return false;
  }
}

/**
 * 若缺乏稳定语义属性，沿 DOM 向上构建保证 querySelectorAll === 1 的唯一 CSS 路径
 */
function buildUniqueCssPath(el: Element): string {
  const segments: string[] = [];
  let curr: Element | null = el;
  while (curr && curr.nodeType === 1 && curr !== document.body) {
    const dataAnchor = curr.getAttribute('data-comment-anchor');
    if (dataAnchor) {
      const candidate = `[data-comment-anchor="${cssEscapeAttr(dataAnchor)}"]${segments.length ? ' > ' + segments.join(' > ') : ''}`;
      if (isUniqueSelector(candidate)) return candidate;
    }
    if (curr.id) {
      const candidate = `#${cssEscapeAttr(curr.id)}${segments.length ? ' > ' + segments.join(' > ') : ''}`;
      if (isUniqueSelector(candidate)) return candidate;
    }
    const surfaceAttr = curr.getAttribute('data-surface');
    if (surfaceAttr) {
      const candidate = `[data-surface="${cssEscapeAttr(surfaceAttr)}"]${segments.length ? ' > ' + segments.join(' > ') : ''}`;
      if (isUniqueSelector(candidate)) return candidate;
    }

    const tag = curr.tagName.toLowerCase();
    const parent = curr.parentElement;
    if (!parent) {
      segments.unshift(tag);
      break;
    }
    const sameTagSiblings = Array.from(parent.children).filter((ch) => ch.tagName === curr!.tagName);
    if (sameTagSiblings.length === 1) {
      segments.unshift(tag);
    } else {
      const idx = sameTagSiblings.indexOf(curr) + 1;
      segments.unshift(`${tag}:nth-of-type(${idx})`);
    }
    const full = segments.join(' > ');
    if (isUniqueSelector(full)) return full;
    curr = parent;
  }
  return segments.join(' > ') || el.tagName.toLowerCase();
}

/**
 * 向上抬升装饰子节点并提取经 querySelectorAll === 1 验证的唯一目标选择器
 */
function anchorFor(rawTarget: Element, activeTab: string): CommentTarget | null {
  if (rawTarget.closest('[data-review-ui="true"]')) return null;

  // 优先抬升至语义化控件容器，避免挂在内部 svg/path/span 上
  const semanticEl =
    rawTarget.closest(
      '[data-comment-anchor], button, a, input, select, textarea, [role="button"], th, td'
    ) || rawTarget;
  if (semanticEl.closest('[data-review-ui="true"]')) return null;

  let chosenSelector = '';
  let labelText = '';
  let curr: Element | null = semanticEl;
  let depth = 0;

  while (curr && depth < 4) {
    if (curr.closest('[data-review-ui="true"]')) break;
    const dataAnchor = curr.getAttribute('data-comment-anchor');
    if (dataAnchor) {
      const sel = `[data-comment-anchor="${cssEscapeAttr(dataAnchor)}"]`;
      if (isUniqueSelector(sel)) {
        chosenSelector = sel;
        labelText = curr.getAttribute('aria-label') || curr.textContent?.trim().slice(0, 24) || dataAnchor;
        break;
      }
    }
    if (curr.id) {
      const sel = `#${cssEscapeAttr(curr.id)}`;
      if (isUniqueSelector(sel)) {
        chosenSelector = sel;
        labelText = curr.getAttribute('aria-label') || curr.textContent?.trim().slice(0, 24) || curr.id;
        break;
      }
    }
    const nameAttr = curr.getAttribute('name');
    if (nameAttr) {
      const sel = `[name="${cssEscapeAttr(nameAttr)}"]`;
      if (isUniqueSelector(sel)) {
        chosenSelector = sel;
        labelText = curr.getAttribute('aria-label') || nameAttr;
        break;
      }
    }
    const ariaAttr = curr.getAttribute('aria-label');
    if (ariaAttr) {
      const sel = `[aria-label="${cssEscapeAttr(ariaAttr)}"]`;
      if (isUniqueSelector(sel)) {
        chosenSelector = sel;
        labelText = ariaAttr;
        break;
      }
    }
    curr = curr.parentElement;
    depth++;
  }

  if (!chosenSelector) {
    chosenSelector = buildUniqueCssPath(semanticEl);
    labelText =
      semanticEl.getAttribute('aria-label') ||
      (semanticEl as HTMLInputElement).placeholder ||
      semanticEl.textContent?.trim().slice(0, 24) ||
      semanticEl.tagName.toLowerCase();
  }

  if (!chosenSelector || /:nth-(of-type|child)/.test(chosenSelector)) return null;
  const surfaceHost = semanticEl.closest('[data-surface]');
  const surface = surfaceHost?.getAttribute('data-surface') || undefined;
  const tabHost = semanticEl.closest('[data-when-tab]');
  const when = tabHost?.getAttribute('data-when-tab') || (activeTab !== 'default' ? `tab:${activeTab}` : undefined);

  return {
    selector: chosenSelector,
    recordId: semanticEl.closest('[data-record-id]')?.getAttribute('data-record-id') || undefined,
    label: labelText || '交互控件',
    text: (semanticEl.textContent || '').trim().slice(0, 32) || undefined,
    surface,
    when,
  };
}

/**
 * 计算就近锚定在气泡图标旁的详情浮窗位置（优先右侧，靠边自动左翻，钳制在可视区）
 */
function computePopoverStyle(pos: {state:string; x:number; y:number} | undefined, pinned:boolean): React.CSSProperties {
  const gap = 12;
  const viewport = reviewBounds(pinned);
  const width = Math.min(390, viewport.width - gap * 2);
  const x = pos?.x || 0;
  const y = pos?.y || gap;
  const right = x + 26;
  const left = right + width <= viewport.width - gap ? right : x - 26 - width;
  const beside = left >= gap && left + width <= viewport.width - gap;
  const top = Math.max(gap, Math.min(y - 20, viewport.height - 360));
  const base = {width, overflowY:'auto' as const};
  if (beside) return {...base, left, top, maxHeight:viewport.height - top - gap};
  const anchor = Math.min(viewport.height, y);
  const below = anchor + 24;
  const above = viewport.height - anchor + 24;
  const vertical = below <= above ? {top:below,maxHeight:viewport.height - below - gap}
    : {top:undefined,bottom:window.innerHeight - viewport.height + above,maxHeight:viewport.height - above - gap};
  return {...base,left:Math.max(gap, Math.min(x - width / 2,viewport.width - width - gap)),...vertical};
}

function computeCommentFingerprint(item: CommentItem): string {
  const sortedRuleRefs = Array.isArray(item?.ruleRefs) ? [...item.ruleRefs].sort() : [];
  const payload = JSON.stringify([
    item?.changeId || '',
    item?.route || '',
    String(item?.title || '').trim(),
    String(item?.body || '').replace(/\r\n?/g, '\n').trim(),
    item?.target?.selector || '',
    item?.target?.surface || '',
    item?.target?.when || '',
    sortedRuleRefs,
  ]);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

const STATUS_META: Record<
  CommentStatus,
  { label: string; badgeClass: string; fill: string; soft: string; ink: string }
> = {
  pending: {
    label: '待审阅',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-300',
    fill: '#d79b24',
    soft: '#fff7df',
    ink: '#946200',
  },
  confirmed: {
    label: '已确认',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    fill: '#43a047',
    soft: '#edf8ee',
    ink: '#257739',
  },
  'needs-review': {
    label: '需复核',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-300',
    fill: '#e11d48',
    soft: '#fff1f2',
    ink: '#9f1239',
  },
  question: {
    label: '待外部确认',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-300',
    fill: '#7c3aed',
    soft: '#f5f3ff',
    ink: '#5b21b6',
  },
};

export function ReviewShell({
  roles,
  adapter,
  renderPage,
}: {
  roles: string[];
  adapter?: {
    currentRoute(): string;
    navigate(route: string, target?: CommentTarget): boolean;
    snapshot?(): string;
    getState?(): string;
    setState?(state: string): void;
    setRole?(role: string): void;
    initialRole?: string;
    currentRole?(): string;
    currentSurface?(): string | null;
    initialSprint?: string;
    independentNavigation?: boolean;
    initialStage?: MergeFilterKey;
    onScopeChange?(stage: MergeFilterKey, sprint: string, change: string): void;
    renderPin?(item: CommentItem, number: number): React.ReactNode;
  };
  renderPage: (ctx: ShellPageContext) => React.ReactNode;
}) {
  const initialData: PrototypeOfflineData = useMemo(
    () =>
      window.__PROTOTYPE_DATA__ || {
        schemaVersion: 1,
        systemName: '未命名系统',
        endType: '管理后台',
        routes: [],
        changes: [],
        commentsByModule: {},
      },
    []
  );

  const [routes] = useState<PrototypeRouteDef[]>(initialData.routes);
  const [changes] = useState<PrototypeChangeSummary[]>(initialData.changes);
  const syncedCommentIdSet = useMemo(() => new Set(initialData.syncedCommentIds || []), [initialData]);
  const syncedCommentFingerprintMap = useMemo(
    () => initialData.syncedCommentFingerprints || {},
    [initialData]
  );
  const activeChanges = useMemo(
    () => changes.filter((c) => c.mergeStage !== 'archived' && c.status !== '已归档'),
    [changes]
  );
  const getChangeMergeMeta = useCallback(
    (changeId: string) => {
      if (changeId === 'INIT') {
        return {
          stage: 'live' as const,
          label: '已上线',
          sprint: '初始基线',
          textClass: 'text-emerald-700',
          dotClass: 'bg-emerald-500',
        };
      }
      if (/^MINOR-\d{8}$/.test(changeId)) {
        return {
          stage: 'live' as const,
          label: '已上线',
          sprint: '极小微调',
          textClass: 'text-emerald-700',
          dotClass: 'bg-emerald-500',
        };
      }
      const ch = changes.find((c) => c.changeId === changeId);
      if (ch?.mergeStage === 'archived' || ch?.status === '已归档') {
        return {
          stage: 'live' as const,
          label: '已上线',
          sprint: ch?.sprint || '已上线',
          textClass: 'text-emerald-700',
          dotClass: 'bg-emerald-500',
        };
      }
      if (ch?.mergeStage === 'synced' || ch?.status === '已同步主干') {
        return {
          stage: 'synced' as const,
          label: '已入规格',
          sprint: ch?.sprint || '待排期',
          textClass: 'text-[#409EFF]',
          dotClass: 'bg-[#409EFF]',
        };
      }
      return {
        stage: 'draft' as const,
        label: '草稿中',
        sprint: ch?.sprint || '待排期',
        textClass: 'text-amber-700',
        dotClass: 'bg-amber-500',
      };
    },
    [changes]
  );
  const getItemMergeMeta = useCallback(
    (item: CommentItem) => {
      const chMeta = getChangeMergeMeta(item.changeId);
      const syncedFp = syncedCommentFingerprintMap[item.id];
      const isContentSynced = Boolean(syncedFp && computeCommentFingerprint(item) === syncedFp);
      if (item.status !== 'confirmed' || !isContentSynced) {
        return {
          stage: 'draft' as const,
          label: '草稿中',
          sprint: chMeta.sprint,
          textClass: 'text-amber-700',
          dotClass: 'bg-amber-500',
        };
      }
      return chMeta;
    },
    [getChangeMergeMeta, syncedCommentIdSet, syncedCommentFingerprintMap]
  );
  const {canEdit,commentsByModule,commentsByModuleRef,ledger,dirtyItemIdsByModuleRef,
    commitModuleUpdate,writeState,saveError,saveStatus,handleResetLocalDraft,
    hasPendingLocalDraft,statusNotice,setStatusNotice} = useReviewSave(initialData);
  const [currentHash, setCurrentHash] = useState<string>(() => {
    const h = adapter?.currentRoute() || window.location.hash;
    return h && h.startsWith('#/') ? h : initialData.routes[0]?.route || '#/';
  });
  const activeRoute = useMemo(
    () => routes.find((r) => r.route === currentHash) || routes[0],
    [routes, currentHash]
  );

  const navigate = useCallback((route: string) => {
    if (adapter) { adapter.navigate(route); return; }
    if (window.location.hash !== route) {
      window.location.hash = route;
    }
    setCurrentHash(route);
  }, []);

  const [role, setRole] = useState<string>(adapter?.initialRole || roles[0] || '管理员');
  const [pageState, setPageState] = useState<string>('default');
  const [activeSurface, setActiveSurface] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>('default');
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  // 合并态 -> Sprint -> changeId -> 页面路由 联动筛选
  const [mergeFilter, setMergeFilter] = useState<MergeFilterKey>(adapter?.initialStage || 'all');
  const stageChanges = useMemo(() => {
    if (mergeFilter === 'all') return changes;
    return changes.filter((c) => getChangeMergeMeta(c.changeId).stage === mergeFilter);
  }, [changes, mergeFilter, getChangeMergeMeta]);
  const sprintOptions = useMemo(() => {
    return sprintOptionsFor(stageChanges, mergeFilter === 'all' || mergeFilter === 'live');
  }, [stageChanges, mergeFilter]);
  const preference = useMemo(() => sprintPreference(), []);
  const [selectedSprint, setSelectedSprint] = useState<string>(() => {
    const id = new URLSearchParams(location.search).get('change');
    const linked = changes.find(c => c.changeId === id);
    const target = id === 'INIT' ? '初始基线' : linked ? linked.sprint || '待排期' : '';
    return preference.initial(sprintOptions, target || adapter?.initialSprint || '');
  });
  const changeOptions = useMemo(() => {
    if (selectedSprint === '初始基线 (INIT)') return [];
    if (selectedSprint === '全部批次') return stageChanges;
    return stageChanges.filter((c) => (c.sprint || '待排期') === selectedSprint);
  }, [stageChanges, selectedSprint]);
  // 旧链接的 change 只用于推断批次。仅本页手选时缩小变更范围。
  const [selectedChangeId, setSelectedChangeId] = useState<string>('ALL');
  useEffect(() => { adapter?.onScopeChange?.(mergeFilter, selectedSprint, selectedChangeId); }, [mergeFilter,selectedSprint,selectedChangeId]);
  const [showBaselineGhost, setShowBaselineGhost] = useState<boolean>(false);

  useEffect(() => {
    if (!sprintOptions.includes(selectedSprint)) {
      setSelectedSprint(latestSprint(sprintOptions));
      setSelectedChangeId('ALL');
    } else if (selectedChangeId !== 'ALL' && !changeOptions.some((c) => c.changeId === selectedChangeId)) {
      setSelectedChangeId('ALL');
    }
  }, [sprintOptions, selectedSprint, changeOptions, selectedChangeId]);

  const [pureMode, setPureMode] = useState<boolean>(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      return q.get('pure') === '1' || q.get('clean') === '1';
    } catch {
      return false;
    }
  });
  const [topHotspotHover, setTopHotspotHover] = useState<boolean>(false);

  const [floatPos, setFloatPos] = useState<{ top: number; right: number }>({ top: 62, right: 20 });
  const dragStateRef = useRef<{ startX: number; startY: number; origTop: number; origRight: number } | null>(null);
  const [openMenu, setOpenMenu] = useState<'scope' | 'view' | 'pick-owner' | null>(null);

  const [taskView,setTaskView]=useState(true);
  const renderScenes=(task?:any)=><SceneTools task={task} data={initialData} routes={routes}
    scope={selectedSprint} current={currentHash} adapter={adapter}
    move={(route,key)=>{navigate(route);setPageState(key)}}
    clear={()=>{setExpandedId(null);setOpenMenu(null);if(!drawerPinned)setDrawerOpen(false)}} notify={setStatusNotice}/>;
  const scopeName=selectedSprint==='待排期'&&selectedChangeId!=='ALL'?'待排期 · '+selectedChangeId:selectedSprint;
  const catalog=initialData.taskCatalogs?.find(c=>c.sprint===scopeName) ||
    initialData.taskCatalogs?.find(c=>c.sprint===selectedSprint);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const {scopeAllRoutes, setScopeAllRoutes, drawerPinned, setDrawerPinned, locatedItem, setLocatedItem} = useReviewDrawer(drawerOpen);
  const [pickMode, setPickMode] = useState<boolean>(false);
  const [pickTargetChangeId, setPickTargetChangeId] = useState<string>('');
  const [rebindId, setRebindId] = useState<string | null>(null);
  const [hoverBox, setHoverBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [pulseBox, setPulseBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingChangeOwnerId, setEditingChangeOwnerId] = useState<string | null>(null);
  const [locateReq, setLocateReq] = useState<{ id: string; nonce: number } | null>(null);

  useEffect(() => {
    setEditingChangeOwnerId(null);
  }, [expandedId]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragStateRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      setFloatPos({
        top: Math.max(8, Math.min(window.innerHeight - 48, d.origTop + dy)),
        right: Math.max(8, Math.min(window.innerWidth - 280, d.origRight - dx)),
      });
    };
    const onUp = () => {
      dragStateRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F8') {
        e.preventDefault();
        setPureMode((v) => !v);
        setPickMode(false);
        setPickTargetChangeId('');
        setRebindId(null);
        setOpenMenu(null);
        setExpandedId(null);
        setDrawerOpen(false);
      } else if (e.key === 'Escape') {
        if (expandedId) {
          setExpandedId(null);
          return;
        }
        if (openMenu) {
          setOpenMenu(null);
          return;
        }
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        setPickMode(false);
        setPickTargetChangeId('');
        setRebindId(null);
        setHoverBox(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedId, openMenu, drawerOpen]);

  // 点击空白处自动收起气泡详情浮窗与浮栏展开菜单
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      const el = e.target as Element | null;
      if (!el) return;
      if (openMenu && !el.closest('[data-float-dock="true"]')) {
        setOpenMenu(null);
      }
      if (
        expandedId &&
        !rebindId &&
        !el.closest('[data-bubble-popover="true"], [data-bubble-pin="true"], [data-comment-drawer="true"]')
      ) {
        setExpandedId(null);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, [expandedId, openMenu, rebindId]);

  useEffect(() => {
    const onHash = () => {
      if (adapter) { if (adapter.currentRole) setRole(adapter.currentRole()); if (adapter.currentSurface) setActiveSurface(adapter.currentSurface()); setCurrentHash(adapter.currentRoute()); setPageState(adapter.getState?.() || 'default'); return; }
      if (window.location.hash.startsWith('#/')) setCurrentHash(window.location.hash);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('prototype:render', onHash);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('prototype:render', onHash); };
  }, []);

  const matchesFilter = useCallback(
    (c: CommentItem) => {
      if (mergeFilter !== 'all' && getItemMergeMeta(c).stage !== mergeFilter) return false;
      if (selectedSprint === '初始基线 (INIT)') return c.changeId === 'INIT';
      if (selectedChangeId !== 'ALL') return c.changeId === selectedChangeId;
      if (selectedSprint === '全部批次') {
        if (mergeFilter === 'all') return true;
        if (c.changeId === 'INIT') return mergeFilter === 'live';
        const ch = changes.find((x) => x.changeId === c.changeId);
        return Boolean(ch);
      }
      const matchedIds = new Set(changeOptions.map((ch) => ch.changeId));
      return matchedIds.has(c.changeId);
    },
    [mergeFilter, getItemMergeMeta, selectedSprint, selectedChangeId, changes, changeOptions]
  );

  const canShowLiveOverlay =
    mergeFilter !== 'live' &&
    selectedSprint !== '初始基线 (INIT)' &&
    (mergeFilter !== 'all' || selectedSprint !== '全部批次' || selectedChangeId !== 'ALL');

  const isVisibleInScope = useCallback(
    (c: CommentItem) =>
      matchesFilter(c) || (showBaselineGhost && canShowLiveOverlay && getItemMergeMeta(c).stage === 'live'),
    [matchesFilter, showBaselineGhost, canShowLiveOverlay, getItemMergeMeta]
  );

  const allActiveItems = useMemo(
    () => numberReview(initialData, commentsByModule, ledger).rows,
    [initialData, commentsByModule, ledger]
  );

  const filteredRoutes = useMemo(() => {
    if (mergeFilter === 'all' && selectedSprint === '全部批次' && selectedChangeId === 'ALL') return routes;
    const matchedIds = new Set(changeOptions.map((c) => c.changeId));
    return routes.filter((r) => {
      if (pickMode && activeRoute && r.route === activeRoute.route) return true;
      const routeItems = allActiveItems.filter((x) => x.item.route === r.route);
      if (mergeFilter !== 'all') {
        if (routeItems.some((x) => getItemMergeMeta(x.item).stage === mergeFilter && matchesFilter(x.item))) {
          return true;
        }
        if (routeItems.length === 0 && getChangeMergeMeta(r.changeId).stage === mergeFilter) {
          if (selectedSprint === '全部批次' && selectedChangeId === 'ALL') return true;
          if (selectedChangeId !== 'ALL') return r.changeId === selectedChangeId;
          return matchedIds.has(r.changeId);
        }
        return false;
      }
      const routeChangeIds = new Set<string>([r.changeId]);
      for (const entry of routeItems) routeChangeIds.add(entry.item.changeId);
      if (selectedSprint === '初始基线 (INIT)') return routeChangeIds.has('INIT');
      if (selectedChangeId !== 'ALL') return routeChangeIds.has(selectedChangeId);
      for (const id of matchedIds) {
        if (routeChangeIds.has(id)) return true;
      }
      return false;
    });
  }, [
    routes,
    allActiveItems,
    mergeFilter,
    selectedSprint,
    selectedChangeId,
    changeOptions,
    getItemMergeMeta,
    matchesFilter,
    getChangeMergeMeta,
    pickMode,
    activeRoute,
  ]);

  const scopeStatusBadge = useMemo(() => {
    if (selectedChangeId !== 'ALL') return getChangeMergeMeta(selectedChangeId);
    if (selectedSprint === '初始基线 (INIT)') {
      return { label: '已上线', textClass: 'text-emerald-700', dotClass: 'bg-emerald-500' };
    }
    if (mergeFilter === 'draft') return { label: '草稿中', textClass: 'text-amber-700', dotClass: 'bg-amber-500' };
    if (mergeFilter === 'synced') return { label: '已入规格', textClass: 'text-[#409EFF]', dotClass: 'bg-[#409EFF]' };
    if (mergeFilter === 'live') return { label: '已上线', textClass: 'text-emerald-700', dotClass: 'bg-emerald-500' };
    if (selectedSprint !== '全部批次' && changeOptions.length > 0) {
      const stages = new Set(changeOptions.map((c) => getChangeMergeMeta(c.changeId).stage));
      if (stages.size === 1) {
        return getChangeMergeMeta(changeOptions[0].changeId);
      }
      if (stages.has('draft')) return { label: '含草稿', textClass: 'text-amber-700', dotClass: 'bg-amber-500' };
      return { label: '已入规格', textClass: 'text-[#409EFF]', dotClass: 'bg-[#409EFF]' };
    }
    return null;
  }, [selectedChangeId, selectedSprint, mergeFilter, changeOptions, getChangeMergeMeta]);

  const filteredRouteSet = useMemo(() => new Set(filteredRoutes.map((r) => r.route)), [filteredRoutes]);

  useEffect(() => {
    if (adapter?.independentNavigation || pickMode || filteredRoutes.length === 0) return;
    if (!filteredRoutes.some((r) => r.route === currentHash)) {
      setActiveSurface(null);
      setExpandedId(null);
      navigate(filteredRoutes[0].route);
    }
  }, [adapter?.independentNavigation, pickMode, filteredRoutes, currentHash, navigate]);

  const [bubblePositions, setBubblePositions] = useState<
    Record<string, { state: 'ok' | 'unmatched' | 'ambiguous' | 'hidden'; x: number; y: number; rect?: DOMRect }>
  >({});
  const bubblePositionsRef = useRef(bubblePositions);
  bubblePositionsRef.current = bubblePositions;

  const currentRouteItems = useMemo(() => {
    if (!activeRoute) return [];
    return allActiveItems.filter((x) => x.item.route === activeRoute.route);
  }, [allActiveItems, activeRoute]);

  const currentRouteActiveChanges = useMemo(() => {
    if (!activeRoute) return [];
    const relatedIds = new Set<string>();
    if (activeRoute.changeId && activeRoute.changeId !== 'INIT') {
      relatedIds.add(activeRoute.changeId);
    }
    for (const entry of currentRouteItems) {
      if (entry.item.changeId && entry.item.changeId !== 'INIT') {
        relatedIds.add(entry.item.changeId);
      }
    }
    return activeChanges.filter((c) => relatedIds.has(c.changeId));
  }, [activeRoute, currentRouteItems, activeChanges]);

  const otherActiveChanges = useMemo(() => {
    const currentSet = new Set(currentRouteActiveChanges.map((c) => c.changeId));
    return activeChanges.filter((c) => !currentSet.has(c.changeId));
  }, [activeChanges, currentRouteActiveChanges]);

  useEffect(() => {
    setPickTargetChangeId('');
    setPickMode(false);
    setOpenMenu((prev) => (prev === 'pick-owner' ? null : prev));
  }, [currentHash]);

  const recomputePositions = useCallback(() => {
    if (pureMode) return null;
    const next: Record<
      string,
      { state: 'ok' | 'unmatched' | 'ambiguous' | 'hidden'; x: number; y: number; rect?: DOMRect }
    > = {};
    const placed: { x: number; y: number }[] = [];
    const dock = document.querySelector('[data-float-dock="true"]')?.getBoundingClientRect();
    const STEP = 28;
    for (const { item } of currentRouteItems) {
      const requiredSurface = item.target.surface || null;
      if (requiredSurface && (requiredSurface !== activeSurface ||
          (!adapter && item.target.recordId && item.target.recordId !== selectedRecordId))) {
        next[item.id] = { state: 'hidden', x: 0, y: 0 };
        continue;
      }
      if (!requiredSurface && activeSurface) {
        next[item.id] = { state: 'hidden', x: 0, y: 0 };
        continue;
      }
      if (item.target.when && item.target.when.startsWith('state:')) {
        if (item.target.when.slice(6) !== pageState) {
          next[item.id] = { state: 'hidden', x: 0, y: 0 };
          continue;
        }
      }
      let matches: Element[] = [];
      try {
        matches = Array.from(document.querySelectorAll(item.target.selector)).filter(isElementVisible);
      } catch {
        matches = [];
      }
      if (matches.length === 0) next[item.id] = { state: 'unmatched', x: 0, y: 0 };
      else if (matches.length > 1) next[item.id] = { state: 'ambiguous', x: 0, y: 0 };
      else {
        const rect = matches[0].getBoundingClientRect();
        const baseX = Math.max(18, Math.min(window.innerWidth - 22, rect.right - (adapter?.renderPin ? 17 : 4)));
        const baseY = Math.max(18, Math.min(window.innerHeight - 22, rect.top - 4));
        if (adapter?.renderPin && !requiredSurface) {
          const clip = matches[0].closest('.screen')?.getBoundingClientRect();
          if (rect.bottom < Math.max(0,clip?.top || 0) || rect.top > Math.min(window.innerHeight,clip?.bottom ?? window.innerHeight)) {
            next[item.id] = {state:'hidden',x:0,y:0}; continue;
          }
        }
        let x = baseX;
        let y = avoidReviewDock(x, baseY, dock);
        if (isVisibleInScope(item)) {
          for (let attempt = 0; attempt < 12; attempt++) {
            const overlaps = placed.some((p) => Math.hypot(p.x - x, p.y - y) < STEP);
            if (!overlaps) break;
            x -= STEP;
            if (x < 18) {
              x = baseX;
              y = Math.min(window.innerHeight - 22, y + STEP);
            }
          }
          placed.push({ x, y });
        }
        next[item.id] = {
          state: 'ok',
          x,
          y,
          rect,
        };
      }
    }
    setBubblePositions(next);
    return next;
  }, [currentRouteItems, activeSurface, selectedRecordId, pageState, pureMode, isVisibleInScope, adapter]);

  const recomputePositionsRef = useRef(recomputePositions);
  recomputePositionsRef.current = recomputePositions;
  const shellRef = useRef<HTMLDivElement>(null);

  // 业务页面局部筛选、换页和排序不一定触发外壳渲染。忽略标注层自身更新，每帧最多重算一次。
  useEffect(() => {
    const root = shellRef.current;
    if (!root || pureMode || !currentRouteItems.length) return;
    let frame = 0;
    const observer = new MutationObserver(records => {
      if (frame || !records.some(({target}) => {
        const el = target instanceof Element ? target : target.parentElement;
        return el && el !== root && !el.closest('[data-review-ui="true"]');
      })) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        recomputePositionsRef.current();
      });
    });
    observer.observe(root, {subtree:true, childList:true, characterData:true,
      attributeFilter:['data-comment-anchor','data-record-id','hidden','class','style']});
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [pureMode, currentRouteItems.length]);

  useEffect(() => {
    const onRender = () => window.requestAnimationFrame(recomputePositions);
    window.addEventListener('prototype:render',onRender);
    const raf = window.requestAnimationFrame(recomputePositions);
    const timer = window.setTimeout(recomputePositions, 80);
    window.addEventListener('resize', recomputePositions);
    window.addEventListener('scroll', recomputePositions, true);
    return () => {
      window.removeEventListener('prototype:render',onRender);
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', recomputePositions);
      window.removeEventListener('scroll', recomputePositions, true);
    };
  }, [recomputePositions, drawerPinned, drawerOpen, floatPos, commentsByModule, role, activeTab, currentHash, activeSurface, pageState, isVisibleInScope]);

  // 清单点击跨页/弹窗切换后，用响应式 locateReq 状态确保等待 DOM 渲染完毕后精准定位 + 就近弹卡片
  useEffect(() => {
    if (!locateReq) return;
    const entry = allActiveItems.find((x) => x.item.id === locateReq.id);
    if (!entry) {
      setLocateReq(null);
      return;
    }
    if (entry.item.route !== currentHash) return;
    const expectedSurface = entry.item.target.surface || null;
    if (expectedSurface !== activeSurface) return;

    let expandTimer: number | undefined;
    const timer = window.setTimeout(() => {
      let targetEl: HTMLElement | null = null;
      try {
        const matches = Array.from(document.querySelectorAll(entry.item.target.selector)).filter(isElementVisible);
        targetEl = matches.length === 1 ? matches[0] : null;
      } catch {
        targetEl = null;
      }
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        expandTimer = window.setTimeout(() => {
          const position = recomputePositionsRef.current()?.[entry.item.id];
          if (position?.state !== 'ok' || !targetEl?.isConnected) {
            setStatusNotice('目标已变化，请检查筛选条件或重新关联');
            setLocateReq(null);
            return;
          }
          const rect = targetEl!.getBoundingClientRect();
          setPulseBox({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
          setExpandedId(entry.item.id);
          setLocateReq(null);
          window.setTimeout(() => setPulseBox(null), 1800);
        }, 180);
      } else {
        setStatusNotice(
          `「${entry.item.title || entry.item.target.label}」无法唯一定位，请检查筛选条件、视角或重新关联`
        );
        setExpandedId(entry.item.id);
        setLocateReq(null);
      }
    }, 90);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(expandTimer);
    };
  }, [locateReq, currentHash, activeSurface, pageState, allActiveItems]);

  // 拾取模式 capture 拦截并即时在控件右上角生成 SVG 气泡（不弹窗打断连续点选）
  useEffect(() => {
    if (!pickMode && !rebindId) {
      setHoverBox(null);
      return;
    }
    let rebindConsumed = false;
    const onMove = (e: MouseEvent) => {
      if (rebindId && rebindConsumed) return;
      const el = e.target as Element | null;
      if (!el || el.closest('[data-review-ui="true"]')) {
        setHoverBox(null);
        return;
      }
      const semantic =
        el.closest('[data-comment-anchor], button, a, input, select, textarea, [role="button"], th, td') || el;
      const r = semantic.getBoundingClientRect();
      setHoverBox({ left: r.left, top: r.top, width: r.width, height: r.height });
    };

    const onCaptureClick = (e: MouseEvent) => {
      const el = e.target as Element | null;
      if (!el || el.closest('[data-review-ui="true"]')) return;
      e.preventDefault();
      e.stopPropagation();

      const extracted = anchorFor(el, activeTab);
      if (!extracted || !activeRoute) { setStatusNotice('无法唯一定位，请补充稳定控件标识后重新关联'); return; }

      if (rebindId) {
        if (rebindConsumed) return;
        rebindConsumed = true;
        const targetRebindId = rebindId;
        setRebindId(null);
        setHoverBox(null);
        const hit = allActiveItems.find((x) => x.item.id === targetRebindId);
        if (hit) {
          commitModuleUpdate(
            hit.module,
            (prev) =>
              prev.map((item) =>
                item.id === targetRebindId
                  ? { ...item, target: adapter?.snapshot ? {...extracted, recordId: adapter.snapshot(), when: 'state:' + pageState} : extracted, status: 'pending', updatedAt: new Date().toISOString() }
                  : item
              ),
            `气泡已重绑至「${extracted.label}」`
          );
          setExpandedId(targetRebindId);
        }
        return;
      }

      setExpandedId(null);

      const resolvedChangeId =
        selectedChangeId !== 'ALL'
          ? selectedChangeId
          : pickTargetChangeId ||
            (currentRouteActiveChanges.length === 1
              ? currentRouteActiveChanges[0].changeId
              : activeChanges.length === 1
                ? activeChanges[0].changeId
                : 'INIT');

      // 如果当前处于 INIT 或已合主干/已上线过滤下却新建气泡，自动放宽以确保新气泡当场可见
      if (selectedSprint === '初始基线 (INIT)' && resolvedChangeId !== 'INIT') {
        setSelectedSprint('全部批次');
        setSelectedChangeId('ALL');
      }
      if (mergeFilter === 'synced' || mergeFilter === 'live') {
        setMergeFilter('all');
      }

      const existingEmpty = allActiveItems.find(
        (x) =>
          x.module === activeRoute.module &&
          x.item.route === activeRoute.route &&
          x.item.changeId === resolvedChangeId &&
          x.item.target.selector === extracted.selector &&
          (x.item.target.surface || null) === (extracted.surface || null) &&
          !x.item.body.trim()
      );
      if (existingEmpty) {
        recomputePositionsRef.current();
        setExpandedId(existingEmpty.item.id);
        setStatusNotice(`「${extracted.label}」在当前变更单下已有空桩气泡，已为你直接打开`);
        return;
      }

      let targetEl: Element | null = null;
      try {
        targetEl = Array.from(document.querySelectorAll(extracted.selector)).find(isElementVisible) || null;
      } catch {
        targetEl = null;
      }
      if (!targetEl) {
        targetEl =
          el.closest('[data-comment-anchor], button, a, input, select, textarea, [role="button"], th, td') || el;
      }
      const rect = targetEl.getBoundingClientRect();
      const baseX = Math.max(18, Math.min(window.innerWidth - 22, rect.right - 4));
      const baseY = Math.max(18, Math.min(window.innerHeight - 22, rect.top - 4));
      let x = baseX;
      let y = baseY;
      const existingCoords = Object.values(bubblePositionsRef.current)
        .filter((p) => p.state === 'ok')
        .map((p) => ({ x: p.x, y: p.y }));
      const STEP = 28;
      for (let attempt = 0; attempt < 12; attempt++) {
        if (!existingCoords.some((p) => Math.hypot(p.x - x, p.y - y) < STEP)) break;
        x -= STEP;
        if (x < 18) {
          x = baseX;
          y = Math.min(window.innerHeight - 22, y + STEP);
        }
      }

      const nowIso = new Date().toISOString();
      const newId = `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const newComment: CommentItem = {
        id: newId,
        ...(adapter?.renderPin ? {number: 1 + Math.max(0,...Object.values(commentsByModuleRef.current).flatMap(file => file.items.map(it => it.number || 0)))} : {}),
        route: activeRoute.route,
        target: adapter?.snapshot ? {...extracted, recordId: adapter.snapshot(), when: 'state:' + pageState} : extracted,
        title: extracted.label,
        body: '',
        changeId: resolvedChangeId,
        status: 'pending',
        author: 'PM',
        ruleRefs: [],
        depId: '',
        basis: null,
        reviewReason: '',
        deleted: false,
        updatedAt: nowIso,
      };
      setBubblePositions((prev) => ({ ...prev, [newId]: { state: 'ok', x, y, rect } }));
      setExpandedId(newId);
      commitModuleUpdate(
        activeRoute.module,
        (prev) => [...prev, newComment],
        `已在「${extracted.label}」打点并展开浮窗（可直接备注，或继续点击下一个控件，Esc 退出）`
      );
    };

    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('click', onCaptureClick, true);
    return () => {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('click', onCaptureClick, true);
    };
  }, [
    pickMode,
    rebindId,
    activeTab,
    activeRoute,
    mergeFilter,
    selectedSprint,
    selectedChangeId,
    pickTargetChangeId,
    currentRouteActiveChanges,
    activeChanges,
    allActiveItems,
    commitModuleUpdate,
  ]);

  const syncScopeToChange = useCallback(
    (changeId: string) => {
      if (!changeId) return;
      if (changeId === 'INIT') {
        if (mergeFilter !== 'all' && mergeFilter !== 'live') {
          setMergeFilter('all');
        }
        setSelectedSprint('初始基线 (INIT)');
        setSelectedChangeId('ALL');
        return;
      }
      const ch = changes.find((c) => c.changeId === changeId);
      const chMeta = getChangeMergeMeta(changeId);
      if (mergeFilter !== 'all' && mergeFilter !== chMeta.stage) {
        setMergeFilter('all');
      }
      setSelectedSprint(ch?.sprint || '待排期');
      setSelectedChangeId(changeId);
    },
    [changes, mergeFilter, getChangeMergeMeta]
  );

  const handleToggleAddMode = () => {
    if (pickMode) {
      setPickMode(false);
      setPickTargetChangeId('');
      return;
    }
    let targetChangeId = '';
    if (selectedChangeId !== 'ALL') {
      targetChangeId = selectedChangeId;
    } else if (currentRouteActiveChanges.length === 1) {
      targetChangeId = currentRouteActiveChanges[0].changeId;
    } else if (activeChanges.length === 1) {
      targetChangeId = activeChanges[0].changeId;
    } else if (activeChanges.length === 0) {
      targetChangeId = 'INIT';
    } else {
      setPickTargetChangeId('');
      setOpenMenu('pick-owner');
      return;
    }
    syncScopeToChange(targetChangeId);
    setPickTargetChangeId(targetChangeId);
    setOpenMenu(null);
    setExpandedId(null);
    setRebindId(null);
    setPickMode(true);
    setStatusNotice(`打点模式已开启（归属：${targetChangeId}）：点击控件即生成气泡并展开浮窗，Esc 退出`);
  };

  const handleLocateBubble = (item: CommentItem) => {
    // 1. 固定时保留清单及滚动位置，方便连续审阅。
    setPickMode(false);
    setPickTargetChangeId('');
    setRebindId(null);
    setOpenMenu(null);
    setExpandedId(null);

    // 2. 若当前筛选未命中该气泡，自动切换以保证气泡可见
    if (!matchesFilter(item)) {
      setMergeFilter('all');
      setSelectedSprint('全部批次');
      setSelectedChangeId('ALL');
    }

    // 3. 切换路由、状态预设与目标抽屉/弹窗
    if (adapter) {
      if (!adapter.navigate(item.route, item.target)) {setStatusNotice('当前页面尚有未保存内容，或账号无权查看该记录。'); return;}
      setCurrentHash(adapter.currentRoute());
    } else if (item.route !== currentHash) {
      navigate(item.route);
    }
    if (item.target.when && item.target.when.startsWith('state:')) {
      setPageState(item.target.when.slice(6));
    } else if (pageState !== 'default') {
      setPageState('default');
    }
    if (item.target.surface) {
      setActiveSurface(item.target.surface);
      if (item.target.recordId) setSelectedRecordId(item.target.recordId);
    } else {
      setActiveSurface(null);
    }

    // 4. 触发响应式定位（由 locateReq useEffect 在 DOM 渲染稳妥后滚动居中并打开就近浮窗）
    if (!drawerPinned) setDrawerOpen(false);
    setLocatedItem(item.id);
    setLocateReq({ id: item.id, nonce: Date.now() });
  };

  const expandedEntry = useMemo(
    () => allActiveItems.find((x) => x.item.id === expandedId) || null,
    [allActiveItems, expandedId]
  );

  const visibleListItems = useMemo(() => {
    const base = scopeAllRoutes
      ? allActiveItems.filter((x) => filteredRouteSet.has(x.item.route))
      : allActiveItems.filter((x) => x.item.route === activeRoute?.route);
    return base.filter((x) => isVisibleInScope(x.item));
  }, [allActiveItems, scopeAllRoutes, filteredRouteSet, activeRoute, isVisibleInScope]);


  const activeExpandedTargetRect = expandedEntry ? bubblePositions[expandedEntry.item.id]?.rect : undefined;

  return (
    <div ref={shellRef} className="h-screen w-screen overflow-hidden" data-review-list={drawerOpen && !pureMode ? 'open' : 'closed'}>
      {/* 100% 全屏业务页面容器（零非研发占位，从 y=0 贴顶铺满） */}
      {activeRoute ? (
        renderPage({
          activeRoute,
          role,
          pageState,
          activeSurface,
          activeTab,
          selectedRecordId,
          pureMode,
          selectedSprint,
          selectedChangeId,
          changes,
          navigate,
          openSurface: (surface, recordId = null) => {
            setActiveSurface(surface);
            setSelectedRecordId(recordId);
          },
          closeSurface: () => setActiveSurface(null),
          setActiveTab,
          setPageState,
        })
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[#f0f2f5] text-sm text-slate-500">
          请在 `src/routes.ts` 中登记至少一条路由后执行本地编译。
        </div>
      )}

      {/* 纯可视设计态：零常驻控件，仅顶边居中 6px 隐形热区悬停唤回 */}
      {pureMode && (
        <div
          data-review-ui="true"
          onMouseEnter={() => setTopHotspotHover(true)}
          onMouseLeave={() => setTopHotspotHover(false)}
          className="fixed left-1/2 top-0 z-50 flex h-2 w-56 -translate-x-1/2 justify-center"
        >
          {topHotspotHover && (
            <button
              type="button"
              onClick={() => {
                setPureMode(false);
                setTopHotspotHover(false);
              }}
              className="mt-1.5 inline-flex h-7 items-center gap-1.5 rounded-full bg-slate-900/85 px-3 text-xs text-white shadow-lg backdrop-blur hover:bg-slate-900"
            >
              <Eye className="h-3.5 w-3.5" />
              恢复审阅浮栏 (F8)
            </button>
          )}
        </div>
      )}

      {/* 脱离文档流、浮于页面顶部的单行紧凑评审浮栏（绝不挤压页面布局） */}
      {!pureMode && (
        <div
          data-review-ui="true"
          data-float-dock="true"
          style={{ top: floatPos.top, right: floatPos.right }}
          className="fixed z-[45] select-none"
        >
          <div className="flex min-h-9 items-center gap-1 rounded-lg border border-slate-200/90 bg-white/95 px-2 text-xs text-slate-700 shadow-lg backdrop-blur">
            <button
              type="button"
              title="按住拖拽移动浮栏位置"
              onMouseDown={(e) => {
                dragStateRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origTop: floatPos.top,
                  origRight: floatPos.right,
                };
              }}
              className="cursor-grab rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'scope' ? null : 'scope'))}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition hover:bg-slate-100 ${
                openMenu === 'scope' ? 'bg-blue-50 font-medium text-[#409EFF]' : ''
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>{selectedChangeId === 'ALL' ? sprintLabel(selectedSprint) : selectedChangeId}</span>
              {scopeStatusBadge && (
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium leading-none ${scopeStatusBadge.textClass}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${scopeStatusBadge.dotClass}`} />
                  {scopeStatusBadge.label}
                </span>
              )}
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition hover:bg-slate-100 ${
                openMenu === 'view' ? 'bg-blue-50 font-medium text-[#409EFF]' : ''
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>{role}</span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            <span className="mx-0.5 h-4 w-px bg-slate-200" />

            {canEdit && <button
              type="button"
              onClick={handleToggleAddMode}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition ${
                pickMode ? 'bg-[#409EFF] text-white' : 'text-[#409EFF] hover:bg-blue-50'
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              {pickMode ? '退出打点(Esc)' : '添加气泡'}
            </button>}

            <button
              type="button"
              onClick={() => {
                setOpenMenu(null);
                if (!drawerOpen) setExpandedId(null);
                setDrawerOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 transition hover:bg-slate-100 ${
                drawerOpen ? 'bg-slate-100 font-medium text-slate-900' : ''
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              清单({visibleListItems.length})
            </button>

            {saveStatus}
            <button
              type="button"
              onClick={() => {
                setPureMode(true);
                setOpenMenu(null);
                setPickMode(false);
                setPickTargetChangeId('');
                setExpandedId(null);
                setDrawerOpen(false);
              }}
              title="隐藏全部气泡与审阅浮栏 (F8)"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span>纯可视 F8</span>
            </button>
          </div>

          {openMenu === 'scope' && (
            <div className="mt-1.5 w-72 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl">
              <div className="mb-2 flex items-center justify-between font-semibold text-slate-800">
                <span>批次与变更单范围</span>
                <button type="button" onClick={() => setOpenMenu(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-2.5">
                <div>
                  <span className="mb-1 block text-slate-500">规格阶段</span>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { key: 'all', label: '全部' },
                        { key: 'draft', label: '草稿中' },
                        { key: 'synced', label: '已入规格' },
                        { key: 'live', label: '已上线' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setMergeFilter(opt.key)}
                        className={`rounded border px-1.5 py-1 text-center text-[11px] transition ${
                          mergeFilter === opt.key
                            ? 'border-[#409EFF] bg-[#ecf3ff] font-medium text-[#409EFF]'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-slate-500">Sprint 批次</div>
                  <select
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2"
                    value={selectedSprint}
                    onChange={(e) => {
                      preference.choose(e.target.value);
                      setSelectedSprint(e.target.value);
                      setSelectedChangeId('ALL');
                    }}
                  >
                    {sprintOptions.map((sp) => (
                      <option key={sp} value={sp}>
                        {sprintLabel(sp)}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedSprint !== '初始基线 (INIT)' && changeOptions.length > 0 && (
                  <div>
                    <div className="mb-1 text-slate-500">变更单</div>
                    <select
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2"
                      value={selectedChangeId}
                      onChange={(e) => setSelectedChangeId(e.target.value)}
                    >
                      <option value="ALL">全部变更</option>
                      {changeOptions.map((ch) => (
                        <option key={ch.changeId} value={ch.changeId}>
                          {ch.changeId}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {filteredRoutes.length > 0 && (
                  <div>
                    <div className="mb-1 text-slate-500">
                      页面路由（{filteredRoutes.length}/{routes.length}）
                    </div>
                    <select
                      className="h-8 w-full rounded border border-slate-300 bg-white px-2"
                      value={filteredRouteSet.has(currentHash) ? currentHash : ''}
                      onChange={(e) => navigate(e.target.value)}
                    >
                      {!filteredRouteSet.has(currentHash) && (
                        <option value="" disabled>选择筛选范围内的页面</option>
                      )}
                      {filteredRoutes.map((r) => (
                        <option key={r.route} value={r.route}>
                          {r.module} / {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {canShowLiveOverlay && (
                  <label className="flex cursor-pointer items-center gap-1.5 pt-1 text-slate-700">
                    <input
                      type="checkbox"
                      checked={showBaselineGhost}
                      onChange={(e) => setShowBaselineGhost(e.target.checked)}
                    />
                    对照显示已上线规则
                  </label>
                )}
              </div>
            </div>
          )}

          {openMenu === 'view' && (
            <div className="mt-1.5 w-72 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-xl">
              <div className="mb-2 flex items-center justify-between font-semibold text-slate-800">
                <span>切换身份</span>
                <button type="button" onClick={() => setOpenMenu(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="space-y-2.5">
                <div>
                  <div className="mb-1 text-slate-500">模拟账号角色</div>
                  <select
                    className="h-8 w-full rounded border border-slate-300 bg-white px-2"
                    value={role}
                    onChange={(e) => {setRole(e.target.value); adapter?.setRole?.(e.target.value);}}
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                {hasPendingLocalDraft && (
                  <div className="border-t border-slate-100 pt-2">
                    <button
                      type="button"
                      disabled={writeState==='writing'} onClick={handleResetLocalDraft}
                      className="text-[11px] text-rose-600 hover:underline"
                    >
                      清空浏览器临时草稿（恢复为磁盘原数据）
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {openMenu === 'pick-owner' && (
            <div className="mt-1.5 w-72 rounded-lg border border-amber-200 bg-white p-3 text-xs shadow-xl">
              <div className="mb-2 flex items-center justify-between font-semibold text-slate-800">
                <span>选择本次打点归属变更单</span>
                <button type="button" onClick={() => setOpenMenu(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <select
                className="h-8 w-full rounded border border-slate-300 bg-white px-2"
                value={pickTargetChangeId}
                onChange={(e) => {
                  const val = e.target.value;
                  setPickTargetChangeId(val);
                  if (val) {
                    syncScopeToChange(val);
                    setOpenMenu(null);
                    setExpandedId(null);
                    setRebindId(null);
                    setPickMode(true);
                    setStatusNotice(`打点模式已开启（归属：${val}）：点击控件即生成气泡并展开浮窗，Esc 退出`);
                  }
                }}
              >
                <option value="">请选择...</option>
                {currentRouteActiveChanges.length > 0 ? (
                  <>
                    <optgroup label="当前页已有变更单">
                      {currentRouteActiveChanges.map((c) => {
                        const meta = getChangeMergeMeta(c.changeId);
                        return (
                          <option key={c.changeId} value={c.changeId}>
                            {c.changeId}（{meta.sprint} · {meta.label}）
                          </option>
                        );
                      })}
                    </optgroup>
                    {otherActiveChanges.length > 0 && (
                      <optgroup label="其他活跃变更单">
                        {otherActiveChanges.map((c) => {
                          const meta = getChangeMergeMeta(c.changeId);
                          return (
                            <option key={c.changeId} value={c.changeId}>
                              {c.changeId}（{meta.sprint} · {meta.label}）
                            </option>
                          );
                        })}
                      </optgroup>
                    )}
                  </>
                ) : (
                  activeChanges.map((c) => {
                    const meta = getChangeMergeMeta(c.changeId);
                    return (
                      <option key={c.changeId} value={c.changeId}>
                        {c.changeId}（{meta.sprint} · {meta.label}）
                      </option>
                    );
                  })
                )}
              </select>
            </div>
          )}

          {writeState==='failed' && saveError && (
            <div role="alert" className="mt-1.5 max-w-[460px] rounded-md bg-amber-50 px-3 py-1.5 text-xs text-amber-800">{saveError}</div>
          )}
          {statusNotice && (
            <div className="mt-1.5 flex max-w-[460px] items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-900/90 px-3 py-1.5 text-[11px] text-white shadow-md">
              <span>{statusNotice}</span>
              <button type="button" onClick={() => setStatusNotice('')} className="shrink-0 text-slate-300 hover:text-white">
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 拾取框选高亮 */}
      {!pureMode && hoverBox && (
        <div
          data-review-ui="true"
          className="pointer-events-none fixed z-50 rounded border-2 border-[#409EFF] bg-[#409EFF]/10"
          style={{ left: hoverBox.left - 2, top: hoverBox.top - 2, width: hoverBox.width + 4, height: hoverBox.height + 4 }}
        />
      )}

      {/* 清单跳转闪烁脉冲定位框 + 展开浮窗虚线控件锚定框 */}
      {!pureMode && (pulseBox || activeExpandedTargetRect) && (
        <div
          data-review-ui="true"
          className={`pointer-events-none fixed z-30 rounded border-2 ${
            pulseBox ? 'animate-pulse border-[#409EFF] bg-[#409EFF]/15 shadow-[0_0_0_4px_rgba(64,158,255,0.2)]' : 'border-dashed border-[#409EFF]/80'
          }`}
          style={
            pulseBox
              ? { left: pulseBox.left - 3, top: pulseBox.top - 3, width: pulseBox.width + 6, height: pulseBox.height + 6 }
              : {
                  left: activeExpandedTargetRect!.left - 3,
                  top: activeExpandedTargetRect!.top - 3,
                  width: activeExpandedTargetRect!.width + 6,
                  height: activeExpandedTargetRect!.height + 6,
                }
          }
        />
      )}

      {/* 独立浮层纯数字圆圈气泡（零布局位移） */}
      {!pureMode &&
        currentRouteItems.map(({ item, indexInRoute }) => {
          const isMatchedFilter = matchesFilter(item);
          if (!isVisibleInScope(item)) return null;
          const pos = bubblePositions[item.id];
          if (!pos || pos.state !== 'ok') return null;
          const meta = STATUS_META[item.status] || STATUS_META.pending;
          const isActive = expandedId === item.id;
          return (
            <button
              key={item.id}
              data-review-ui="true"
              data-bubble-pin="true"
              data-status={item.status}
              data-comment-number={indexInRoute}
              type="button"
              onClick={() => setExpandedId(isActive ? null : item.id)}
              title={`${indexInRoute}. ${item.title} (${meta.label})`}
              style={{
                left: pos.x,
                top: pos.y,
                backgroundColor: meta.fill,
                boxShadow: isActive ? `0 0 0 3px ${meta.soft}, 0 2px 8px rgba(0,0,0,0.28)` : '0 2px 6px rgba(0,0,0,0.22)',
              }}
              className={`fixed z-[35] flex h-[26px] w-[26px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-xs font-bold leading-none text-white tabular-nums transition hover:scale-110 ${
                !isMatchedFilter ? 'opacity-45' : ''
              } ${isActive ? 'scale-110' : ''}`}
            >
              {adapter?.renderPin ? adapter.renderPin(item, indexInRoute) : indexInRoute}
            </button>
          );
        })}

      {/* 互斥展开单卡浮窗：就近锚定在气泡旁边弹出（点击空白处自动收起） */}
      {!pureMode && expandedEntry && (
        <div
          data-review-ui="true"
          data-bubble-popover="true"
          style={computePopoverStyle(bubblePositions[expandedEntry.item.id], drawerOpen && drawerPinned)}
          className="fixed z-50 max-w-[calc(100vw-24px)] rounded-lg border border-slate-200 bg-white p-4 shadow-2xl"
        >
          <div className="comment-head mb-2 flex items-start justify-between gap-2">
            <div>
              <div className="comment-heading flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#1a2b4a] text-[11px] font-bold text-white">
                  {expandedEntry.indexInRoute}
                </span>
                <span className="text-sm font-semibold text-slate-900">
                  {expandedEntry.item.title || expandedEntry.item.target.label}{taskNames(initialData.taskCatalogs||[],expandedEntry.item.id).map(name=><small className="dev-task-label block" key={name}>{name}</small>)}
                </span>
              </div>
              <div className="comment-meta mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                <span className={`rounded border px-1.5 py-0.5 ${STATUS_META[expandedEntry.item.status].badgeClass}`}>
                  {STATUS_META[expandedEntry.item.status].label}
                </span>
                {(() => {
                  const isDraftStage = getItemMergeMeta(expandedEntry.item).stage === 'draft';
                  const canSwitchChange =
                    canEdit && isDraftStage &&
                    (activeChanges.length > 1 ||
                      (activeChanges.length === 1 && activeChanges[0].changeId !== expandedEntry.item.changeId));
                  const needsAssignFromLive =
                    canSwitchChange && getChangeMergeMeta(expandedEntry.item.changeId).stage === 'live';
                  const showChangeSelect =
                    canSwitchChange && (editingChangeOwnerId === expandedEntry.item.id || needsAssignFromLive);
                  if (showChangeSelect) {
                    return (
                      <select
                        autoFocus={!needsAssignFromLive}
                        onBlur={() => {
                          if (!needsAssignFromLive) setEditingChangeOwnerId(null);
                        }}
                        title={
                          needsAssignFromLive
                            ? '原为已上线规则，请为其选择归属的在途变更单'
                            : '切换该气泡归属变更单'
                        }
                        className={`h-5 max-w-[175px] rounded border px-1.5 text-[11px] focus:border-[#409EFF] focus:outline-none ${
                          needsAssignFromLive
                            ? 'border-amber-400 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                        }`}
                        value={expandedEntry.item.changeId}
                        onChange={(e) => {
                          const nextChangeId = e.target.value;
                          if (!nextChangeId || nextChangeId === expandedEntry.item.changeId) {
                            setEditingChangeOwnerId(null);
                            return;
                          }
                          if (selectedChangeId !== 'ALL' && selectedChangeId !== nextChangeId) {
                            setSelectedChangeId('ALL');
                          }
                          const nextChangeMeta = getChangeMergeMeta(nextChangeId);
                          if (selectedSprint !== '全部批次' && nextChangeMeta.sprint !== selectedSprint) {
                            setSelectedSprint('全部批次');
                          }
                          const target = expandedEntry;
                          setEditingChangeOwnerId(null);
                          commitModuleUpdate(
                            target.module,
                            (prev) =>
                              prev.map((c) =>
                                c.id === target.item.id
                                  ? { ...c, changeId: nextChangeId, updatedAt: new Date().toISOString() }
                                  : c
                              ),
                            `已改挂至 ${nextChangeId}`
                          );
                        }}
                      >
                        {!activeChanges.some((c) => c.changeId === expandedEntry.item.changeId) && (
                          <option value={expandedEntry.item.changeId}>{expandedEntry.item.changeId}</option>
                        )}
                        {currentRouteActiveChanges.length > 0 ? (
                          <>
                            <optgroup label="当前页已有变更单">
                              {currentRouteActiveChanges.map((c) => (
                                <option key={c.changeId} value={c.changeId}>
                                  {c.changeId}
                                </option>
                              ))}
                            </optgroup>
                            {otherActiveChanges.length > 0 && (
                              <optgroup label="其他活跃变更单">
                                {otherActiveChanges.map((c) => (
                                  <option key={c.changeId} value={c.changeId}>
                                    {c.changeId}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </>
                        ) : (
                          activeChanges.map((c) => (
                            <option key={c.changeId} value={c.changeId}>
                              {c.changeId}
                            </option>
                          ))
                        )}
                      </select>
                    );
                  }
                  return (
                    <span className="comment-owner inline-flex items-center gap-1">
                      <span>单号：{expandedEntry.item.changeId}</span>
                      {canSwitchChange && (
                        <button
                          type="button"
                          title="修改归属变更单"
                          onClick={() => setEditingChangeOwnerId(expandedEntry.item.id)}
                          className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  );
                })()}
                <span
                  className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium leading-none ${
                    getItemMergeMeta(expandedEntry.item).textClass
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${getItemMergeMeta(expandedEntry.item).dotClass}`}
                  />
                  {getItemMergeMeta(expandedEntry.item).label}
                </span>
                {bubblePositions[expandedEntry.item.id]?.state === 'unmatched' && (
                  <span className="text-rose-600">未找到关联元素</span>
                )}
              </div>
            </div>
            <div className="comment-tools flex items-center gap-1">
              {canEdit && <button
                type="button"
                title="删除气泡"
                onClick={async () => {
                  const target = expandedEntry;
                  await commitModuleUpdate(target.module, (prev) => {
                    if (!target.item.body.trim() && !target.item.basis) {
                      return prev.filter((c) => c.id !== target.item.id);
                    }
                    return prev.map((c) =>
                      c.id === target.item.id ? { ...c, deleted: true, updatedAt: new Date().toISOString() } : c
                    );
                  });
                  setExpandedId(null);
                }}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>}
              <button
                type="button"
                title="关闭标注"
                aria-label="关闭标注"
                onClick={() => setExpandedId(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {expandedEntry.item.reviewReason && typeof expandedEntry.item.basis?.body === 'string' && (
            <details className="mb-2 text-xs"><summary>原确认文字</summary><p className="whitespace-pre-wrap">{String(expandedEntry.item.basis.body)}</p></details>
          )}
          {expandedEntry.item.reviewReason && (
            <div className="comment-reason mb-2 flex items-center gap-1 rounded bg-rose-50 px-2 py-1 text-xs text-rose-700">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>{expandedEntry.item.reviewReason}</span>
            </div>
          )}

          <textarea aria-label="标注正文" readOnly={!canEdit}
            className="h-32 w-full resize-y rounded border border-slate-200 p-2 text-xs leading-relaxed text-slate-800 focus:border-[#409EFF] focus:outline-none"
            placeholder="输入备注或简要要求，然后回 AI 对话窗口说“生成刚才添加的气泡”"
            value={expandedEntry.item.body}
            onChange={(e) => {
              const val = e.target.value;
              const target = expandedEntry;
              const isLiveSource = getChangeMergeMeta(target.item.changeId).stage === 'live';
              let autoChangeId: string | null = null;
              if (isLiveSource && val !== target.item.body) {
                if (selectedChangeId !== 'ALL' && activeChanges.some((ch) => ch.changeId === selectedChangeId)) {
                  autoChangeId = selectedChangeId;
                } else if (currentRouteActiveChanges.length === 1) {
                  autoChangeId = currentRouteActiveChanges[0].changeId;
                } else if (activeChanges.length === 1) {
                  autoChangeId = activeChanges[0].changeId;
                }
              }
              if (autoChangeId) {
                if (selectedSprint === '初始基线 (INIT)') {
                  setSelectedSprint('全部批次');
                }
                if (mergeFilter === 'live') {
                  setMergeFilter('all');
                }
              }
              commitModuleUpdate(
                target.module,
                (prev) =>
                  prev.map((c) =>
                    c.id === target.item.id
                      ? {
                          ...c,
                          body: val,
                          changeId: autoChangeId || c.changeId,
                          status: c.status === 'confirmed' || autoChangeId ? 'pending' : c.status,
                          updatedAt: new Date().toISOString(),
                        }
                      : c
                  ),
                autoChangeId
                  ? { debounceMs: 350, notice: `已转为草稿并归属 ${autoChangeId}` }
                  : { debounceMs: 350 }
              );
            }}
          />

          {canEdit && <div className="comment-actions mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-xs">
            <div className="flex items-center gap-1.5">
              {expandedEntry.item.status === 'confirmed' ? (
                <button
                  type="button"
                  onClick={() =>
                    commitModuleUpdate(expandedEntry.module, (prev) =>
                      prev.map((c) =>
                        c.id === expandedEntry.item.id
                          ? { ...c, status: 'pending', updatedAt: new Date().toISOString() }
                          : c
                      )
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  撤回确认
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!expandedEntry.item.body?.trim()}
                  title={!expandedEntry.item.body?.trim() ? '请填写业务规则再确认' : undefined}
                  onClick={() => {
                    const body = expandedEntry.item.body.trim();
                    if (!body || (/^\d+$|待拍板|方案[AB]|还是.*执行/.test(body) &&
                        !window.confirm('正文可能是测试值或未定方案。已核实业务上下文并确认采用吗？'))) return;
                    commitModuleUpdate(expandedEntry.module, (prev) =>
                      prev.map((c) =>
                        c.id === expandedEntry.item.id
                          ? {
                              ...c,
                              status: 'confirmed',
                              reviewReason: '',
                              basis: buildBasisSnapshot(c),
                              updatedAt: new Date().toISOString(),
                            }
                          : c
                      )
                    );
                  }}
                  className="disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-medium text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  确认此条
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  commitModuleUpdate(expandedEntry.module, (prev) =>
                    prev.map((c) =>
                      c.id === expandedEntry.item.id
                        ? { ...c, status: 'question', updatedAt: new Date().toISOString() }
                        : c
                    )
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2 py-1 text-violet-700 hover:bg-violet-100"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                待外部确认
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setPickMode(false);
                setPickTargetChangeId('');
                setExpandedId(null);
                setRebindId(expandedEntry.item.id);
                setStatusNotice('请在页面上点击新目标控件完成重新关联（Esc 取消）');
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-50"
            >
              <Target className="h-3.5 w-3.5" />
              重新关联
            </button>
          </div>}
        </div>
      )}

      {!pureMode && drawerOpen && (
        <ReviewDrawer<CommentItem> showBatch={true} baselineScenes={renderScenes()} rows={visibleListItems}
          tabs={catalog&&<div className="dev-view-switch"><button type="button" aria-pressed={taskView} onClick={()=>setTaskView(true)}>开发任务</button><button type="button" aria-pressed={!taskView} onClick={()=>setTaskView(false)}>全部标注</button></div>}
          tasks={catalog&&taskView?(rows,limited)=><TaskGroups sceneLinks={renderScenes} catalog={catalog} end={initialData.endType} rows={rows} pageTitle={r=>routes.find(x=>x.route===r)?.title||r} locate={handleLocateBubble} limited={limited||!scopeAllRoutes||selectedChangeId!=='ALL'||mergeFilter!=='all'}/>:undefined} meta={getItemMergeMeta}
          pageTitle={route=>routes.find(r=>r.route===route)?.title || route} time={formatUpdatedAt}
          allPages={scopeAllRoutes} setAllPages={setScopeAllRoutes}
          pinned={drawerPinned} setPinned={setDrawerPinned} current={expandedId || locatedItem}
          close={()=>setDrawerOpen(false)} locate={handleLocateBubble}
        />
      )}
    </div>
  );
}
