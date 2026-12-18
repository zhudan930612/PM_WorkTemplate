import React from 'react';
import {ChevronRight} from 'lucide-react';
import {taskVariants,baselineVariants} from './scene-navigator.js';

export function SceneTools({task,data,routes,scope,current,adapter,move,clear,notify}){
 const end=data.endType;
 const page=adapter?.currentRoute?.()||current;
 const baseline=scope==='初始基线 (INIT)';
 if(!task&&!baseline)return null;
 const rows=task?taskVariants(task,data.taskCatalogs||[]):baselineVariants(routes,page,end);
 if(!rows.length)return null;
 const blocked=()=>notify('请先处理当前操作，并确认当前身份可以访问目标页面。');
 const go=r=>{
   if(adapter?.canSwitchScene?.()===false){blocked();return}
   clear();
   if(r.role)adapter?.setRole?.(r.role);
   const key=r.state||'default';
   if(!adapter)move(r.page,key);
   else if(!task&&r.page===page)adapter.setState?.(key);
   else if(!adapter.navigate(r.page,{recordId:r.record||'',when:'state:'+key})){blocked();return}
   window.dispatchEvent(new Event('prototype:render'));
 };
 const links=rows.map((r,i)=><button className="rs-link" type="button" key={i} onClick={()=>go(r)}>
   <span>{routes.find(route=>route.route===r.page)?.title||r.page.slice(2)} · {r.label}</span><ChevronRight size={14}/>
 </button>);
 if(task)return <div className="rs-links" data-rs-task={task.id}><small>关联场景（{rows.length}）</small>{links}</div>;
 return <details className="rs-links rs-baseline"><summary>通用场景（{rows.length}）</summary>
   <button className="rs-link" type="button" onClick={()=>go({page,state:'default'})}>恢复本页正常状态</button>{links}
 </details>;
}
