import React, {useEffect, useState} from 'react';
import {Check, ChevronDown, ListChecks, Pin, X} from 'lucide-react';

const statuses = {pending:'待审阅', confirmed:'已确认', 'needs-review':'需复核', question:'待外部确认'};
const stages = {draft:'草稿中', synced:'已入规格', live:'已上线'};
type Status = keyof typeof statuses;
type Stage = keyof typeof stages;
type Note = {id:string; route:string; title:string; target:{label:string}; changeId:string; status:Status; updatedAt:string};
type Row<T> = {item:T; indexInRoute:number; batch?:string};
interface DrawerProps<T extends Note> {
  rows: Row<T>[];
  meta: (item:T) => {stage:Stage; sprint:string};
  pageTitle: (route:string) => string;
  time: (iso:string) => string;
  allPages: boolean;
  setAllPages: (all:boolean) => void;
  pinned: boolean;
  setPinned: (value:boolean) => void;
  current?: string | null;
  locate: (item:T) => void;
  close: () => void;
  showBatch?: boolean;
  labels?: (id:string) => string[];
  tabs?: React.ReactNode;
  baselineScenes?: React.ReactNode;
  tasks?: (rows:Row<T>[], limited:boolean) => React.ReactNode;
}

// Keep the user's page scope until reload. Pinning and selection reset on close.
export function useReviewDrawer(drawerOpen:boolean) {
  const [scopeAllRoutes, setScopeAllRoutes] = useState(true);
  const [drawerPinned, setDrawerPinned] = useState(true);
  const [locatedItem, setLocatedItem] = useState<string | null>(null);
  useEffect(() => {
    if (!drawerOpen) {
      setDrawerPinned(true);
      setLocatedItem(null);
    }
  }, [drawerOpen]);
  return {scopeAllRoutes, setScopeAllRoutes, drawerPinned, setDrawerPinned, locatedItem, setLocatedItem};
}

// Leave the toolbar clickable when locating a table scrolls its top edge under it.
export function avoidReviewDock(x:number, y:number, dock?:DOMRect) {
  const gap = 26;
  if (!dock || x < dock.left - gap || x > dock.right + gap ||
      y < dock.top - gap || y > dock.bottom + gap) return y;
  return dock.bottom + gap <= window.innerHeight - 22
    ? dock.bottom + gap : Math.max(18, dock.top - gap);
}

// Keep the click target, panel and card in the same viewport, including narrow previews.
export function reviewBounds(pinned:boolean) {
  const side = window.innerWidth > 800;
  return {
    width: window.innerWidth - (pinned && side ? 340 : 0),
    height: Math.floor(window.innerHeight * (pinned && !side ? 0.62 : 1)),
  };
}

export function ReviewDrawer<T extends Note>(props:DrawerProps<T>) {
  const {rows, meta, pageTitle, pinned, allPages} = props;
  const [status, setStatus] = useState<Status|null>(null);
  const [stage, setStage] = useState<Stage|null>(null);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const filtered = rows.filter(({item}) => (!status || item.status === status) && (!stage || meta(item).stage === stage));
  const batches = new Map<string, Row<T>[]>();
  for (const row of filtered) {
    const key = row.batch || '';
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key)!.push(row);
  }

  function entry({item,indexInRoute}:Row<T>) {
    const info = meta(item);
    const title = item.title || item.target.label;
    return <button key={item.id} type="button" className="list-entry"
      aria-current={pinned && props.current === item.id ? 'true' : undefined}
      onClick={()=>props.locate(item)}>
      <span className="list-line">
        <strong title={title}>{indexInRoute}. {title}</strong>
        <span className="list-badge" data-status={item.status}>{statuses[item.status]}</span>
      </span>
      <span className="list-line">
        <span className="list-batch">{info.sprint}</span>
        <span className="list-ellipsis" title={item.changeId}>{item.changeId}</span>
        <span className="list-stage" data-stage={info.stage}>{stages[info.stage]}</span>
      </span>
      {props.labels?.(item.id).map(name=><span key={name} className="dev-task-label">{name}</span>)}
      <span className="list-line list-context">
        <span className="list-ellipsis">{pageTitle(item.route)}</span>
        <time dateTime={item.updatedAt}>{props.time(item.updatedAt)}</time>
      </span>
    </button>;
  }

  // Only show the page fold control for multi-entry groups. Never renumber after filtering.
  function batchRows(batch:string, entries:Row<T>[]) {
    const pages = new Map<string, Row<T>[]>();
    for (const row of entries) {
      const key = row.item.route;
      if (!pages.has(key)) pages.set(key, []);
      pages.get(key)!.push(row);
    }
    const seen = new Set<string>();
    return entries.map(row=>{
      const route = row.item.route;
      const key = batch+'|'+route;
      const count = pages.get(route)!.length;
      const group = allPages && count > 1 && pages.size > 1;
      const first = group && !seen.has(route);
      seen.add(route);
      return <React.Fragment key={row.item.id}>
        {first && <button type="button" className="list-page" aria-expanded={!folded[key]}
          onClick={()=>setFolded(prev=>({...prev,[key]:!prev[key]}))}>
          {pageTitle(route)}（{count}）<ChevronDown size={14}/>
        </button>}
        {(!group || !folded[key]) && entry(row)}
      </React.Fragment>;
    });
  }

  return <aside data-review-ui="true" data-comment-drawer="true" className="review-drawer" aria-label="规则气泡清单">
    <header className="list-heading">
      <div className="list-heading-title"><ListChecks size={16}/>规则气泡清单
        <span className="list-total">{filtered.length}{filtered.length !== rows.length && '/'+rows.length}</span>
      </div>
      <div className="list-actions">
        <button type="button" role="checkbox" aria-checked={!allPages} onClick={()=>props.setAllPages(!allPages)}>
          <span className="list-check">{!allPages && <Check size={12}/>}</span>只看当前页
        </button>
        <button type="button" title={pinned?'取消固定':'固定清单'} aria-label={pinned?'取消固定':'固定清单'}
          aria-pressed={pinned} onClick={()=>props.setPinned(!pinned)}><Pin size={15}/></button>
        <button type="button" title="关闭清单" aria-label="关闭清单" onClick={props.close}><X size={16}/></button>
      </div>
    </header>
    <div className="list-filters">
      <div>{(Object.keys(statuses) as Status[]).map(k=>
        <button key={k} type="button" className="list-filter" aria-pressed={status===k}
          onClick={()=>setStatus(status===k?null:k)}>{statuses[k]}<b>{rows.filter(x=>x.item.status===k).length}</b></button>)}</div>
      <div>{(Object.keys(stages) as Stage[]).map(k=>
        <button key={k} type="button" className="list-filter" data-stage={k} aria-pressed={stage===k}
          onClick={()=>setStage(stage===k?null:k)}>{stages[k]}<b>{rows.filter(x=>meta(x.item).stage===k).length}</b></button>)}</div>
    </div>
    {props.tabs}
    {props.tasks ? props.tasks(filtered, !!status || !!stage) : <div className="list-entries">
      {props.baselineScenes}
      {Array.from(batches, ([name,entries])=><React.Fragment key={name}>
        {name && props.showBatch && <div className="review-batch-heading">{name}（{entries.length}）</div>}
        {batchRows(name,entries)}
      </React.Fragment>)}
      {!filtered.length && <div className="list-empty">当前筛选下暂无气泡</div>}
    </div>}
  </aside>;
}
