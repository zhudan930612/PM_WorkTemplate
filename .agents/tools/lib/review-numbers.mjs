// Preserve filter values for existing review links. Sort only the visible options.
export const sprintNumber = name => Number(/^Sprint\s*(\d+)$/i.exec(name)?.[1] ?? -1);
export const sprintLabel = name => name === '初始基线 (INIT)' ? '初始基线' : name;

export function sprintOptionsFor(changes, includeBaseline) {
  const batches = new Set(changes.map(c => c.sprint || '待排期'));
  // Named changes can describe existing functionality in the same baseline as INIT.
  const hasBaseline = batches.delete('初始基线');
  const options = ['全部批次'];
  if (batches.delete('待排期')) options.push('待排期');
  options.push(...Array.from(batches).sort((a,b) => sprintNumber(b) - sprintNumber(a) || b.localeCompare(a,'zh-CN',{numeric:true})));
  if (includeBaseline || hasBaseline) options.push('初始基线 (INIT)');
  return options;
}

// 只记用户在批次菜单中的选择。打开分享链接不改个人偏好。
function latestSprint(options) {
  // 参数沿用下拉框已排好的顺序，兼容年度排期。
  return options.find(v => /^(?:Sprint\s*\d+|\d{4}-S\d+)$/i.test(v)) || '全部批次';
}
function sprintPreference() {
  const key = 'review:sprint:v1:' + location.pathname.replace(/\/(?:index|canvas)\.html$/, '/');
  const normalized = v => {
    const text = String(v || '').trim();
    if (/^(?:Sprint\s*)?\d+$/i.test(text)) return 'Sprint ' + text.match(/\d+$/)[0];
    if (['未登记','未排期'].includes(text)) return '待排期';
    if (['初始基线 (INIT)','INIT'].includes(text)) return '初始基线';
    return text;
  };
  function initial(options, linked = '') {
    let requested = new URLSearchParams(location.search).get('sprint')?.trim() || linked;
    if (!requested) {
      try { requested = localStorage.getItem(key) || ''; } catch { /* 禁用存储时仍可使用链接 */ }
    }
    const name = normalized(requested);
    if (name === '全部批次') return name;
    return options.find(v => name && normalized(v) === name) || latestSprint(options);
  }
  function choose(value) {
    const name = normalized(value) || '全部批次';
    try { localStorage.setItem(key, name); } catch { /* 仍保留本页筛选 */ }
    const url = new URL(location.href);
    url.searchParams.set('sprint', name.replace(/^Sprint /, ''));
    url.searchParams.delete('change');
    try { history.replaceState(history.state, '', url.href); } catch { /* 内嵌预览可能禁止修改地址 */ }
  }
  return {initial, choose};
}
export {latestSprint, sprintPreference};

// Each end owns an append-only list of stable comment IDs per batch.
// Old item.number values are references, never sequence counters.
export function batchOf(changeId, changes) {
  if (changeId === 'INIT') return '初始基线';
  const sprint = changes.find(c => c.changeId === changeId)?.sprint?.trim();
  return sprint && sprint !== '待排期' ? sprint : '待排期 · ' + changeId;
}

export function numberReview(data, comments = data.commentsByModule, previous = data.numbering || {}) {
  const ledger = JSON.parse(JSON.stringify(previous));
  const pages = new Map(data.routes.map((r, i) => [r.route, i]));
  const grouped = new Map(), rows = [];
  for (const [module, file] of Object.entries(comments)) {
    for (const item of file.items) {
      const batch = batchOf(item.changeId, data.changes);
      if (!grouped.has(batch)) grouped.set(batch, []);
      grouped.get(batch).push({module, item, batch});
    }
  }
  for (const [batch, group] of grouped) {
    const book = ledger[batch] ??= {ids: [], locked: false};
    const slots = new Set(book.ids);
    if (slots.size !== book.ids.length) throw Error('重复标注 ID：' + batch);
    const tasks = data.taskCatalogs?.find(c => c.sprint === batch)?.tasks.filter(t => t.end === data.endType) || [];
    const ranks = new Map();
    for (const [i, task] of tasks.entries()) {
      for (const id of task.comments) if (!ranks.has(id)) ranks.set(id, i);
    }
    const rank = row => ranks.get(row.item.id) ?? Infinity;
    const page = row => pages.get(row.item.route) ?? Infinity;
    // The first task catalog establishes delivery order. Later edits never close gaps.
    // Adding a baseline catalog must never resequence previously numbered INIT notes.
    const arrange = batch !== '初始基线' && !book.locked && group.some(row => ranks.has(row.item.id));
    const ordered = [...group].sort((a,b) => rank(a)-rank(b) || page(a)-page(b) ||
      (a.item.number ?? Infinity)-(b.item.number ?? Infinity));
    if (arrange) {
      const live = ordered.filter(row => !row.item.deleted).map(row => row.item.id);
      const active = new Set(live);
      let i = 0;
      book.ids = book.ids.map(id => active.has(id) ? live[i++] : id);
      book.ids.push(...live.slice(i));
      book.locked = true;
    }
    const numbers = new Map(book.ids.map((id,i) => [id, i+1]));
    // Multiple locally added pins can arrive in a single save. The review UI's IDs
    // carry the creation timestamp in base 36, even when modules were saved out of order.
    const created = ({item}) => parseInt(/^cmt-([a-z0-9]{8,})-[a-z0-9]{1,3}$/.exec(item.id)?.[1] || '0',36);
    if (!arrange && slots.size) ordered.sort((a,b) => created(a)-created(b));
    for (const {item} of ordered) {
      if (!numbers.has(item.id)) numbers.set(item.id,book.ids.push(item.id));
    }
    for (const row of group) {
      if (!row.item.deleted) rows.push({...row, indexInRoute:numbers.get(row.item.id)});
    }
  }
  rows.sort((a,b) => a.batch.localeCompare(b.batch,'zh-CN',{numeric:true}) || a.indexInRoute-b.indexInRoute);
  return {ledger, rows};
}

export function batchTag(batch) {
  return batch.replace(/^Sprint\s*/i,'S').replace(/^待排期 · ([^-]+).*/, '$1').replace(/^初始基线$/, '基线');
}

export function byBatch(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.batch)) groups.set(row.batch, []);
    groups.get(row.batch).push(row);
  }
  return [...groups];
}
