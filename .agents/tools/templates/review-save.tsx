import React,{useCallback,useEffect,useRef,useState} from 'react';
import {FolderOpen,RotateCcw} from 'lucide-react';
import {numberReview} from '../lib/review-numbers.mjs';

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

type NumberLedger = Record<string, {ids:string[]; locked:boolean}>;
function buildItemMap(items: CommentItem[] | undefined): Record<string, CommentItem> {
  const map: Record<string, CommentItem> = {};
  for (const item of items || []) {
    map[item.id] = item;
  }
  return map;
}

function areItemsEquivalent(a: CommentItem, b: CommentItem): boolean {
  const refsA = JSON.stringify([...(a.ruleRefs || [])].sort());
  const refsB = JSON.stringify([...(b.ruleRefs || [])].sort());
  return (
    a.updatedAt === b.updatedAt &&
    a.route === b.route &&
    a.changeId === b.changeId &&
    a.body === b.body &&
    a.status === b.status &&
    Boolean(a.deleted) === Boolean(b.deleted) &&
    a.title === b.title &&
    (a.depId || '') === (b.depId || '') &&
    (a.reviewReason || '') === (b.reviewReason || '') &&
    a.target.selector === b.target.selector &&
    (a.target.surface || '') === (b.target.surface || '') &&
    (a.target.when || '') === (b.target.when || '') &&
    refsA === refsB
  );
}


interface ReviewData {
  systemName:string;
  endType:string;
  commentsByModule:Record<string,ModuleCommentFile>;
  numbering?:NumberLedger;
}

const DB_NAME = 'proto_governance_handles_v1';
const STORE_NAME = 'dir_handles';
function makePickerId(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `proto_${(hash >>> 0).toString(36)}`;
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getSavedHandle(key: string): Promise<any | null> {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveHandle(key: string, handle: any): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // 受限上下文降级为 localStorage 暂存
  }
}

async function deleteSavedHandle(key: string): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // 忽略删除异常
  }
}

async function validatePrototypeDirectory(
  handle: any,
  expectedSystem: string,
  expectedEndType: string
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const expectedPathHint = `${expectedSystem}/02_现行原型/${expectedEndType}`;
  try {
    await handle.getFileHandle('index.html', { create: false });
    await handle.getFileHandle('app.bundle.js', { create: false });
  } catch {
    return {
      ok: false,
      reason: `选错目录了！请选中「${expectedPathHint}」（该目录下应包含 index.html 与 app.bundle.js）`,
    };
  }
  try {
    const offlineHandle = await handle.getFileHandle('offline-data.js', { create: false });
    const file = await offlineHandle.getFile();
    const text = await file.text();
    const prefix = 'window.__PROTOTYPE_DATA__ = ';
    const idx = text.indexOf(prefix);
    if (idx !== -1) {
      const jsonPart = text.slice(idx + prefix.length).trim().replace(/;\s*$/, '');
      const parsed = JSON.parse(jsonPart);
      if (
        (parsed?.systemName && parsed.systemName !== expectedSystem) ||
        (parsed?.endType && parsed.endType !== expectedEndType)
      ) {
        return {
          ok: false,
          reason: `所选目录属于「${parsed.systemName}/${parsed.endType}」，与当前页面「${expectedSystem}/${expectedEndType}」不匹配，请重新选择「${expectedPathHint}」`,
        };
      }
    }
  } catch {
    // offline-data.js 首次尚未生成或无法解析时，仅凭 index.html + app.bundle.js 放行
  }
  return { ok: true };
}
const stable=(value:any):string=>JSON.stringify(value,(_,v)=> v && typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
async function writeFile(handle:any,content:string){
  const stream=await handle.createWritable();
  try {await stream.write(content);await stream.close()} catch(e){await stream.abort().catch(()=>{});throw e}
}
function localReviewTarget(data:ReviewData) {
  if(window.top!==window || location.protocol!=='file:' || new URLSearchParams(location.search).get('offline')==='1' || document.querySelector('meta[name="review-readonly"]'))return;
  const path=decodeURIComponent(location.pathname);
  if(!path.endsWith('/02_现行原型/'+data.endType+'/index.html'))return;
  const key=path.slice(0,-'/index.html'.length).replace(/^\/(?=[A-Za-z]:\/)/,'').toLowerCase();
  let hash=0;
  for(const c of key)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
  return {origin:'http://127.0.0.1:'+(20000+hash%20000),signal:'review-ready-'+hash};
}

function reviewConnection(data:ReviewData) {
  const key=location.pathname;
  let token=(window as any).__LOCAL_REVIEW__;
  if(new URLSearchParams(location.search).get('offline')==='1'||document.querySelector('meta[name="review-readonly"]'))return {};
  if(location.hostname==='127.0.0.1' && token) return {
    saveModule:async(module:string,edits:any[])=>{
      const submit=()=>fetch('/review/module',{method:'POST',headers:{'Content-Type':'application/json','X-Review-Token':token},body:JSON.stringify({module,edits}),signal:AbortSignal.timeout(10000)});
      let res=await submit();
      if(res.status===403){
        const session=await fetch('/review/session',{headers:{'X-Review-Session':'1'},signal:AbortSignal.timeout(3000)});
        if(session.ok){token=(await session.json()).token;res=await submit()}
      }
      const result=await res.json();
      if(!res.ok)throw new Error(result.error||'保存失败');
      return result;
    }
  };
  const picker=(window as any).showDirectoryPicker;
  if(location.protocol!=='file:'||!picker)return {};
  let selected:any;
  async function authorize(){
    const dir=await picker.call(window,{id:makePickerId(key),mode:'readwrite'});
    const check=await validatePrototypeDirectory(dir,data.systemName,data.endType);
    if(!check.ok)throw new Error(check.reason);
    selected=dir;
    await saveHandle(key,dir).catch(()=>{});
  }
  async function restore(){
    const dir=await getSavedHandle(key).catch(()=>null);
    if(dir && await dir.queryPermission({mode:'readwrite'})==='granted' &&
        (await validatePrototypeDirectory(dir,data.systemName,data.endType)).ok)selected=dir;
    return Boolean(selected);
  }
  async function saveModule(module:string,edits:any[]){
    if(!selected)throw new Error('请关联当前端的目录后重试。');
    const dir=selected;
    if(!module||/[\\/:]/.test(module)||module.startsWith('.'))throw new Error('模块名无效');
    const perform=async()=>{
      const offline=await dir.getFileHandle('offline-data.js');
      const original=await (await offline.getFile()).text();
      const payload=JSON.parse(original.slice(original.indexOf(' = ')+3).trim().replace(/;$/,''));
      if(payload.systemName!==data.systemName||payload.endType!==data.endType||!payload.routes.some((r:any)=>r.module===module))
        throw new Error('目录或模块不匹配，请重新关联。');
      const folder=await dir.getDirectoryHandle('comments',{create:true});
      const file=await folder.getFileHandle(module+'.json',{create:true});
      const raw=await (await file.getFile()).text();
      const group=raw?JSON.parse(raw):{schemaVersion:1,module,items:[]};
      const items=buildItemMap(group.items);
      for(const {id,previous,next} of edits){
        if(!/^cmt-[\w-]+$/.test(id))throw new Error('无效标注');
        const disk=items[id]||null;
        if(stable(disk)===stable(next))continue;
        if(stable(disk)!==stable(previous))throw new Error('同一条标注已被修改，请核对最新文件。');
        if(!next){
          if(disk?.body||disk?.basis)throw new Error('已有正文的标注只能标记删除');
          delete items[id];
        } else {
          if(next.id!==id || (disk?.deleted&&!next.deleted) || !payload.routes.some((r:any)=>r.route===next.route&&r.module===module))
            throw new Error('标注身份或页面不匹配');
          items[id]=next;
        }
      }
      group.items=Object.values(items);
      group.updatedAt=new Date().toISOString();
      payload.commentsByModule[module]=group;
      const ledger=await dir.getFileHandle('review-numbering.json',{create:true});
      const prior=await (await ledger.getFile()).text();
      payload.numbering=numberReview(payload,payload.commentsByModule,prior?JSON.parse(prior):payload.numbering).ledger;
      await writeFile(file,JSON.stringify(group,null,2)+'\n');
      await writeFile(ledger,JSON.stringify(payload.numbering,null,2)+'\n');
      await writeFile(offline,'// AUTO-GENERATED FILE — DO NOT EDIT MANUALLY\nwindow.__PROTOTYPE_DATA__ = '+JSON.stringify(payload,null,2)+';\n');
      return {...group,numbering:payload.numbering};
    };
    return navigator.locks?navigator.locks.request('review:'+key,perform):perform();
  }
  return {authorize,restore,saveModule};
}

export function useReviewSave(initialData:ReviewData,compiledNumbers:NumberLedger={}) {
  const [adapter]=useState(()=>reviewConnection(initialData));
  const pathKey=window.location.pathname;
  const draftStorageKey='review:unsaved:v3:'+initialData.systemName+':'+initialData.endType+':'+pathKey;
  const oldKey='proto_draft_comments_v2::'+pathKey+':pending-v2';
  const canEdit = Boolean(adapter?.saveModule);
  const [linked,setLinked]=useState(false);
  useEffect(()=>{adapter.restore?.().then(setLinked).catch(()=>{});},[adapter]);
  // Keep the original revision with each pending edit. Never restore an entire stale module.
  type PendingEdit = {module:string; id:string; previous:CommentItem|null; next:CommentItem|null};
  const [recovered] = useState<PendingEdit[]>(() => {
    if (!canEdit) return [];
    try {
      const saved = JSON.parse(localStorage.getItem(draftStorageKey) || sessionStorage.getItem(oldKey) || '[]');
      return Array.isArray(saved) ? saved.filter(e=>e && typeof e.module==='string' &&
        /^cmt-[a-zA-Z0-9_-]+$/.test(e.id) && (e.next===null || e.next?.id===e.id)) : [];
    } catch { return []; }
  });
  const [commentsByModule, setCommentsByModule] = useState<Record<string, ModuleCommentFile>>(() => {
    const result = {...initialData.commentsByModule};
    for (const {module, id, next} of recovered) {
      const file = result[module] || {schemaVersion:1, module, updatedAt:'', items:[]};
      const items = buildItemMap(file.items);
      if (next) items[id] = next; else delete items[id];
      result[module] = {...file, items:Object.values(items)};
    }
    return result;
  });
  // An already-running legacy save service may rebuild the offline payload without numbering.
  const numberCacheKey = 'review-numbers:' + initialData.endType;
  const [ledger,setLedger] = useState<NumberLedger>(() => {
    if (initialData.numbering) return initialData.numbering;
    try {
      const cached = localStorage.getItem(numberCacheKey);
      if (cached) return JSON.parse(cached);
    } catch { /* Offline file storage may be disabled. */ }
    return compiledNumbers;
  });
  const ledgerRef = useRef(ledger);
  ledgerRef.current = ledger;
  const commentsByModuleRef = useRef<Record<string, ModuleCommentFile>>(commentsByModule);
  commentsByModuleRef.current = commentsByModule;
  const loadedItemsByModuleRef = useRef<Record<string, Record<string, CommentItem>>>({});
  const dirtyItemIdsByModuleRef = useRef<Record<string, Set<string>>>({});
  const queuedWrites = useRef(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const debounceTimersRef = useRef<Record<string, number>>({});

  const [writeState,setWriteState] = useState<'idle'|'writing'|'saved'|'failed'>(recovered.length?'failed':'idle');
  const [saveError,setSaveError] = useState(recovered.length?'已恢复未保存的草稿，点击重试写入项目。':'');
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [local]=useState(()=>localReviewTarget(initialData));
  const [attempt,reconnect]=useState(0);
  useEffect(()=>{
    if(!local)return;
    const busy=()=>Object.values(dirtyItemIdsByModuleRef.current).some(ids=>ids.size) || queuedWrites.current ||
      localStorage.getItem(draftStorageKey) || sessionStorage.getItem(oldKey) || document.querySelector('textarea:focus,[contenteditable=true]:focus');
    if(busy()){if(attempt)setStatusNotice('请先保存当前草稿，再重新连接。');return}
    let timer=0, frame:HTMLIFrameElement, count=0;
    const clear=()=>{clearTimeout(timer);frame?.remove();window.removeEventListener('message',ready)};
    function ready(e:MessageEvent){
      if(e.source!==frame.contentWindow || e.origin!==local!.origin || e.data!==local!.signal)return;
      clear();
      if(!busy())location.replace(local!.origin+'/index.html'+location.search+location.hash);
    }
    function probe(){
      frame=document.createElement('iframe');frame.hidden=true;frame.title='检查本机标注服务';
      frame.src=local!.origin+'/review/ready';window.addEventListener('message',ready);
      document.body.append(frame);
      timer=window.setTimeout(()=>{
        clear();
        if(++count<3)probe();
        else if(attempt)setStatusNotice('未能连接。请双击「02_现行原型」里的「启动标注服务」，再点重新连接。');
      },1800);
    }
    probe();return clear;
  },[local,attempt,draftStorageKey,oldKey]);

  useEffect(() => {
    if (!statusNotice) return;
    const isWarn = /未能|未完成|不匹配/.test(statusNotice);
    const timer = window.setTimeout(() => setStatusNotice(''), isWarn ? 6000 : 3000);
    return () => window.clearTimeout(timer);
  }, [statusNotice]);
  useEffect(() => {
    const itemsBaseline: Record<string, Record<string, CommentItem>> = {};
    const initialDirty: Record<string, Set<string>> = {};
    for (const [mod,file] of Object.entries(initialData.commentsByModule || {})) {
      itemsBaseline[mod] = buildItemMap(file.items);
    }
    for (const {module,id,previous} of recovered) {
      const items = itemsBaseline[module] ??= {};
      if (previous) items[id]=previous; else delete items[id];
      (initialDirty[module] ??= new Set()).add(id);
    }
    loadedItemsByModuleRef.current = itemsBaseline;
    dirtyItemIdsByModuleRef.current = initialDirty;
  }, [initialData,recovered]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(debounceTimersRef.current)) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const cachePending = useCallback(() => {
    const pending: PendingEdit[] = [];
    for (const [module,ids] of Object.entries(dirtyItemIdsByModuleRef.current)) {
      if (!ids.size) continue;
      const baseline = loadedItemsByModuleRef.current[module] || {};
      const current = buildItemMap(commentsByModuleRef.current[module]?.items);
      for (const id of ids) pending.push({module,id,previous:baseline[id] || null,next:current[id] || null});
    }
    try {
      if (pending.length) localStorage.setItem(draftStorageKey,JSON.stringify(pending));
      else localStorage.removeItem(draftStorageKey);
      sessionStorage.removeItem(oldKey);
      return true;
    } catch { return false; }
  },[draftStorageKey,oldKey]);

  const persistModuleToDisk = useCallback(
    async (moduleName: string, customNotice?: string) => {
      if (!adapter?.saveModule) return;
      try {
        const baseline = loadedItemsByModuleRef.current[moduleName] || {};
        const current = buildItemMap(commentsByModuleRef.current[moduleName]?.items);
        const ids = [...(dirtyItemIdsByModuleRef.current[moduleName] || [])];
        if (ids.length) {
          if(ids.some(id=>current[id] && !current[id].deleted && baseline[id]?.body.trim() && !current[id].body.trim()))
            throw new Error('标注正文不能为空，项目中保留原文。');
          const {numbering, ...saved} = await adapter.saveModule(moduleName, ids.map(id => ({id, previous: baseline[id] || null, next: current[id] || null})));
          if (numbering) setLedger(numbering);
          else {
            const snapshot = {...commentsByModuleRef.current, [moduleName]: saved};
            const backup = numberReview(initialData, snapshot, ledgerRef.current).ledger;
            setLedger(backup);
            try { localStorage.setItem(numberCacheKey, JSON.stringify(backup)); } catch { /* use compiled snapshot */ }
          }
          const pending = dirtyItemIdsByModuleRef.current[moduleName];
          const latest = buildItemMap(commentsByModuleRef.current[moduleName]?.items);
          for (const id of ids) if (latest[id] === current[id]) pending.delete(id);
          const merged = buildItemMap(saved.items);
          for (const id of pending) { if (latest[id]) merged[id] = latest[id]; else delete merged[id]; }
          loadedItemsByModuleRef.current[moduleName] = buildItemMap(saved.items);
          const snapshot = {...commentsByModuleRef.current, [moduleName]: {...saved,items:Object.values(merged)}};
          commentsByModuleRef.current = snapshot;
          setCommentsByModule(snapshot);
          cachePending();
        }
        if (!Object.values(dirtyItemIdsByModuleRef.current).some(ids=>ids.size)) {
          setWriteState('saved');
          setSaveError('');
          setStatusNotice(customNotice || '');
        } else if (queuedWrites.current===1 && !Object.keys(debounceTimersRef.current).length) {
          setWriteState('failed');
        }
      } catch (err:any) {
        const retained = cachePending();
        setWriteState('failed');
        setSaveError((err?.message || '保存失败。') + (retained ? ' 草稿已保留。' : ' 仅保留在当前页面，请勿关闭。'));
      }
    },[adapter,cachePending,initialData,numberCacheKey]
  );

  const enqueueModuleFlush = useCallback((moduleName:string, debounceMs=0, notice?:string) => {
    setWriteState('writing');
    window.clearTimeout(debounceTimersRef.current[moduleName]);
    const push = () => {
      delete debounceTimersRef.current[moduleName];
      queuedWrites.current++;
      const task = writeQueueRef.current.then(()=>persistModuleToDisk(moduleName,notice))
        .finally(()=>{queuedWrites.current--});
      writeQueueRef.current = task;
      return task;
    };
    if (!debounceMs) return push();
    debounceTimersRef.current[moduleName] = window.setTimeout(push,debounceMs);
  },[persistModuleToDisk]);

  const retryPending = useCallback(() => {
    for (const [mod,ids] of Object.entries(dirtyItemIdsByModuleRef.current)) {
      if (ids.size) enqueueModuleFlush(mod);
    }
  },[enqueueModuleFlush]);

  const commitModuleUpdate = useCallback(
    async (
      moduleName: string,
      updater: (prev: CommentItem[]) => CommentItem[],
      noticeOrOptions?: string | { notice?: string; debounceMs?: number }
    ) => {
      if (!canEdit) return;
      const opts = typeof noticeOrOptions === 'string' ? { notice: noticeOrOptions } : noticeOrOptions || {};
      const customNotice = opts.notice;
      const debounceMs = opts.debounceMs ?? 0;

      const nowIso = new Date().toISOString();
      const prevAll = commentsByModuleRef.current;
      const prevMod = prevAll[moduleName] || {
        schemaVersion: 1,
        module: moduleName,
        updatedAt: nowIso,
        items: [],
      };
      const prevItems = prevMod.items || [];
      const nextItems = updater(prevItems);
      const updatedModule: ModuleCommentFile = { ...prevMod, updatedAt: nowIso, items: nextItems };
      const nextAll = { ...prevAll, [moduleName]: updatedModule };

      const prevMap = buildItemMap(prevItems);
      const nextMap = buildItemMap(nextItems);
      const dirtySet = dirtyItemIdsByModuleRef.current[moduleName] || new Set<string>();
      for (const item of nextItems) {
        const prevItem = prevMap[item.id];
        if (!prevItem || !areItemsEquivalent(prevItem, item)) {
          dirtySet.add(item.id);
        }
      }
      for (const prevItem of prevItems) {
        if (!nextMap[prevItem.id]) {
          dirtySet.add(prevItem.id);
        }
      }
      dirtyItemIdsByModuleRef.current[moduleName] = dirtySet;

      commentsByModuleRef.current = nextAll;
      setCommentsByModule(nextAll);
      cachePending();
      await enqueueModuleFlush(moduleName, debounceMs, customNotice);
    },
    [canEdit, cachePending, enqueueModuleFlush]
  );


  const handleResetLocalDraft=()=>{
    if(!window.confirm('放弃未保存的标注修改，重新读取项目中的内容？'))return;
    localStorage.removeItem(draftStorageKey);
    sessionStorage.removeItem(oldKey);
    location.reload();
  };
  const saveStatus=(
            <span role="status" className="inline-flex items-center gap-1 px-2 py-1 text-slate-500">
              {local && <button type="button" title="双击「02_现行原型」里的「启动标注服务」后可重试" onClick={()=>reconnect(n=>n+1)}>重新连接</button>}
              {adapter.authorize && <button type="button" onClick={async()=>{
                try{await adapter.authorize();setLinked(true);setSaveError('');retryPending()}
                catch(e){setStatusNotice(e.name==='AbortError'?'已取消关联':e.message)}
              }}>{linked?'切换目录':'关联目录保存'}</button>}
              {adapter.authorize&&!linked ? '本地草稿' : canEdit ? (
                writeState === 'failed' ?
                  <button type="button" onClick={retryPending} title={saveError}
                    className="inline-flex items-center gap-1 text-amber-700">
                    <RotateCcw className="h-3.5 w-3.5" />未保存，点击重试
                  </button> :
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <FolderOpen className="h-3.5 w-3.5" />
                    {writeState==='writing'?'保存中…':writeState==='saved'?'已保存':'自动保存'}
                  </span>
              ) : '只读预览'}
            </span>


  );
  return {canEdit,commentsByModule,commentsByModuleRef,ledger,dirtyItemIdsByModuleRef,commitModuleUpdate,
    writeState,saveError,saveStatus,handleResetLocalDraft,hasPendingLocalDraft:writeState==='failed',
    statusNotice,setStatusNotice};
}
