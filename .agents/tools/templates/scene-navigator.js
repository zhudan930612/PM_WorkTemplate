// Only explicitly declared, mutually exclusive results get task links.
export function taskVariants(task,catalogs){
  const refs=task.sceneRefs||[];
  const sources=refs.length?catalogs.flatMap(g=>g.tasks).filter(t=>t.end===task.end):[];
  const inherited=refs.flatMap(ref=>{
    const source=sources.find(t=>t.id===ref.task);
    return (source?.scenes||[]).filter(s=>s.page===ref.page&&(!ref.states||ref.states.includes(s.state)));
  });
  const distinct=new Map();
  for(const s of [...inherited,...(task.scenes||[])]){
    if(!s.page||!s.label||(!s.record&&!s.role&&(!s.state||s.state==='default')))continue;
    distinct.set(JSON.stringify([s.page,s.state||'default',s.record||'',s.role||'']),s);
  }
  return [...distinct.values()];
}

export function baselineVariants(routes,page){
  const states=routes.find(r=>r.route===page)?.states||[];
  return states.filter(s=>s.key!=='default' && s.baseline!==false)
    .map(s=>({page,state:s.key,label:s.label}));
}
