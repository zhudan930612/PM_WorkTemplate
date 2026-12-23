import React, {useState} from 'react';

// 跨端保留目标批次、页面和场景，避免把来源单号变成目标端的筛选条件。
function taskEntry(entry: string) {
  const target = new URL(entry, 'https://preview.invalid/');
  if (!target.searchParams.has('change') || !target.searchParams.has('sprint')) return entry;
  target.searchParams.delete('change');
  return entry.split(/[?#]/)[0] + target.search + target.hash;
}

export interface DevelopmentTask {
  id: string;
  name: string;
  end: string;
  page: string;
  entry: string;
  comments: string[];
}
export interface TaskCatalog { sprint: string; tasks: DevelopmentTask[] }
interface Row<T> { item: T; indexInRoute: number }

export function taskNames(catalogs: TaskCatalog[], id: string) {
  return catalogs.flatMap(c => c.tasks.filter(t => t.comments.includes(id)).map(t => t.name));
}

export function TaskGroups<T extends {id: string; title: string; route: string}>({
  catalog, rows, end, locate, pageTitle, limited, sceneLinks
}: {catalog: TaskCatalog; rows: Row<T>[]; end: string; locate: (item:T)=>void;
    sceneLinks:(task:DevelopmentTask)=>React.ReactNode; pageTitle:(route:string)=>string; limited:boolean}) {
  const [copyState,setCopyState]=useState<'ready'|'copied'|'manual'>('ready');
  const text=catalog.tasks.map((t,i)=>(i+1)+'. '+t.name).join('\n');
  const groups=catalog.tasks.map(task=>({task, entries:rows.filter(r=>task.comments.includes(r.item.id)).sort((a,b)=>a.indexInRoute-b.indexInRoute)}))
    .filter(g=>!limited || g.entries.length);
  return <div className="dev-tasks">
    <div className="dev-task-tools"><b>{catalog.sprint} · {groups.length} 项任务</b>
      <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(text);setCopyState('copied')}catch{setCopyState('manual')}}}>
        {copyState==='copied'?'已复制':'复制本期任务'}</button></div>
    {copyState==='manual' && <textarea aria-label="复制本期任务" readOnly value={text} onFocus={e=>e.target.select()} autoFocus/>}
    {groups.map(({task,entries})=>{
      const safe=/^[^\\/:?#]+$/.test(task.end)&&!task.end.startsWith('.')&&/^index\.html(?:[?#].*)?$/.test(task.entry);
      const href=safe && location.protocol==='file:' ? '../'+encodeURIComponent(task.end)+'/'+taskEntry(task.entry) : undefined;
      return <details key={task.id}><summary>{task.name}</summary>
        {task.end!==end && <div className="dev-task-path">{href ? <a href={href} target="_blank" rel="noreferrer">{task.page} ↗</a> : task.page}</div>}
        {entries.map(({item,indexInRoute})=><button type="button" className="dev-task-row" key={item.id} onClick={()=>locate(item)}>
          <strong>#{indexInRoute}　{item.title}</strong><small>{pageTitle(item.route)}</small></button>)}
        {task.end===end && sceneLinks(task)}
        {!entries.length && task.end===end && <small>{task.page} · 当前范围无标注</small>}
      </details>;
    })}
    {!groups.length && <small>当前筛选下暂无关联任务</small>}
  </div>;
}
