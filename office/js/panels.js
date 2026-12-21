// Giao diện các bảng điều khiển (DOM thuần). Mọi chuỗi từ máy chủ đặt bằng textContent, không innerHTML.
// Luồng tham khảo Agent Office (MIT): NewTask.tsx, ExecutionInspector.tsx, Team.tsx.
import * as P from './panels.mjs';
import { TASK_STATUS_LABELS } from './status.mjs';

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const clear = (el) => { el.replaceChildren(); return el; };
const option = (value, label, selected) => h('option', { value, text: label, selected: !!selected });
const field = (label, input) => h('label', { class: 'fld' }, h('span', { text: label }), input);

async function errText(err) { return err?.serverMessage || err?.message || 'Lỗi không rõ'; }

export function createPanels({ api, getState, scene, isMock }) {
  const R = {}; // vùng của từng bảng
  const names = ['assign', 'kanban', 'logs', 'hr', 'kpi', 'memory', 'quota', 'results'];
  for (const n of names) R[n] = document.getElementById('p-' + n);
  const state = { logs: [], logFilter: { task_id: '', agent_id: '' }, hrEdit: null, assignPrefill: null, memAgent: '', kpiDays: 7, kanbanDept: '', res: { goals: [], filter: 'done', goal: '', path: '', file: null, error: '', loading: false } };
  let openName = null;

  // --- đóng/mở: chỉ một bảng một lúc (kể cả bảng Chờ duyệt và Mục tiêu có sẵn) ---
  const ALL = ['p-ap', 'p-goal', ...names.map((n) => 'p-' + n)];
  function closeAll() { for (const id of ALL) document.getElementById(id)?.classList.remove('on'); for (const b of document.querySelectorAll('.tb[data-panel]')) b.classList.remove('act'); }
  function open(name) {
    const el = document.getElementById(name.startsWith('p-') ? name : 'p-' + name);
    const was = el.classList.contains('on');
    closeAll();
    if (was) { openName = null; return; }
    el.classList.add('on');
    document.querySelector(`.tb[data-panel="${name.replace(/^p-/, '')}"]`)?.classList.add('act');
    openName = name.replace(/^p-/, '');
    if (openName === 'kanban') renderKanban();
    else if (openName === 'logs') loadLogs();
    else if (openName === 'hr') renderHr();
    else if (openName === 'kpi') loadKpi();
    else if (openName === 'memory') renderMemory();
    else if (openName === 'quota') renderQuota();
    else if (openName === 'assign') renderAssign();
    else if (openName === 'results') loadResults();
  }
  const isOpen = (n) => openName === n;

  const note = (box, text, kind = 'ok') => { let n = box.querySelector(':scope > .pmsg'); if (!n) { n = h('div', { class: 'pmsg' }); box.append(n); } n.className = 'pmsg ' + kind; n.textContent = text; };

  async function call(path, opts) {
    if (isMock) throw Object.assign(new Error('Chế độ mẫu: không gọi máy chủ.'), { serverMessage: 'Chế độ mẫu: không gọi máy chủ.' });
    return api(path, opts);
  }

  // --- 1. Giao việc ---
  function renderAssign(prefill) {
    if (prefill) state.assignPrefill = prefill;
    const pf = state.assignPrefill ?? {}; state.assignPrefill = null;
    const roster = getState().roster;
    const box = clear(R.assign);
    const dep = h('select', { name: 'department', required: true }, option('', '— Chọn phòng —'), P.assignableDepartments(roster).map((d) => option(d.id, d.label, d.id === pf.department)));
    const emp = h('select', { name: 'agent_id' });
    const fillEmp = (sel) => { clear(emp).append(option('', dep.value ? 'Trưởng phòng (mặc định)' : '—'), ...P.assignableAgents(roster, dep.value).map((a) => option(a.agent_id, `${a.display_name}${a.title ? ' · ' + a.title : ''}`, a.agent_id === sel))); };
    fillEmp(pf.agent_id);
    dep.addEventListener('change', () => fillEmp(''));
    const title = h('input', { name: 'title', maxLength: 200, placeholder: 'Ví dụ: Viết báo giá mẫu', autocomplete: 'off' });
    const brief = h('textarea', { name: 'brief', rows: 3, placeholder: 'Mô tả chi tiết (không bắt buộc)' });
    const done = h('textarea', { name: 'done_when', rows: 2, placeholder: 'Ví dụ: có file docs/bao-gia.md với bảng giá 3 gói' });
    const prio = h('select', { name: 'priority' }, P.PRIORITIES.map(([v, l]) => option(v, l, v === 'normal')));
    const form = h('form', { class: 'pform', onsubmit: async (e) => {
      e.preventDefault();
      const r = P.buildTaskBody({ department: dep.value, agent_id: emp.value, title: title.value, brief: brief.value, done_when: done.value, priority: prio.value }, getState().roster);
      if (r.errors) return note(box, r.errors.join(' '), 'err');
      btn.disabled = true;
      try {
        const t = await call('/api/tasks', { method: 'POST', body: JSON.stringify(r.body) });
        title.value = brief.value = done.value = '';
        note(box, `Đã giao việc ${t.id}. Xem ở bảng Kanban.`, 'ok');
      } catch (err) { note(box, await errText(err), 'err'); }
      btn.disabled = false;
    } },
    field('Phòng ban', dep), field('Nhân viên', emp), field('Tiêu đề', title), field('Mô tả', brief), field('Điều kiện hoàn thành', done), field('Ưu tiên', prio));
    const btn = h('button', { type: 'submit', class: 'primary', text: 'Giao việc' });
    form.append(btn);
    box.append(h('h3', { text: 'Giao việc trực tiếp' }), h('div', { class: 'muted', text: 'Bỏ qua CEO: việc đi thẳng vào hàng đợi của phòng. QA vẫn chấm theo điều kiện hoàn thành.' }), form);
  }
  function openAssign(prefill) { closeAll(); R.assign.classList.add('on'); document.querySelector('.tb[data-panel="assign"]')?.classList.add('act'); openName = 'assign'; renderAssign(prefill); }

  // --- 2. Kanban ---
  function renderKanban() {
    if (!isOpen('kanban')) return;
    const s = getState();
    const box = clear(R.kanban);
    const deps = [...new Set(Object.values(s.tasks).map((t) => t.department))].sort();
    const sel = h('select', { onchange: (e) => { state.kanbanDept = e.target.value; renderKanban(); } }, option('', 'Mọi phòng'), deps.map((d) => option(d, P.departmentLabel(d), d === state.kanbanDept)));
    box.append(h('h3', {}, 'Kanban việc ', sel));
    const cols = P.groupKanban(s.tasks, { department: state.kanbanDept || null });
    const board = h('div', { class: 'kb' });
    for (const c of P.KANBAN_COLUMNS) {
      const list = cols[c.status];
      if (!list.length && ['blocked', 'rate_limited', 'cancelled'].includes(c.status)) continue; // cột hiếm: chỉ hiện khi có thẻ
      board.append(h('div', { class: 'kcol' }, h('div', { class: 'khead', text: `${c.label} (${list.length})` }), list.map(card)));
    }
    box.append(board, h('div', { class: 'pmsg', id: 'kmsg' }));
  }
  function card(t) {
    const act = P.taskActions(t);
    const mini = (text, fn, cls = '') => h('button', { type: 'button', class: 'mini ' + cls, text, onclick: (e) => { e.stopPropagation(); fn(); } });
    return h('div', { class: `kcard prio-${t.priority ?? 'normal'}`, title: 'Bấm để xem nhật ký', onclick: () => { state.logFilter = { task_id: t.id, agent_id: '' }; open('logs'); if (!isOpen('logs')) open('logs'); } },
      h('div', { class: 'kt', text: t.title }),
      h('div', { class: 'km', text: `${P.departmentLabel(t.department)} · ${P.PRIORITY_LABELS[t.priority ?? 'normal']} · lần thử ${t.attempts ?? 0}` }),
      h('div', { class: 'km', text: t.id }),
      h('div', { class: 'ka' },
        act.cancel && mini('Hủy', () => patchTask(t, { status: 'cancelled' }), 'no'),
        act.retry && mini('Thử lại', () => patchTask(t, { status: 'queued' })),
        act.priority.map((p) => mini(`↦ ${P.PRIORITY_LABELS[p]}`, () => patchTask(t, { priority: p })))));
  }
  async function patchTask(t, body) {
    const msg = R.kanban.querySelector('#kmsg');
    try { await call(`/api/tasks/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: JSON.stringify(body) }); if (msg) msg.textContent = ''; }
    catch (err) { if (msg) { msg.className = 'pmsg err'; msg.textContent = P.patchError(err.status, await errText(err)); } }
  }

  // --- 3. Nhật ký realtime ---
  function renderLogsShell() {
    const s = getState();
    const box = clear(R.logs);
    const taskSel = h('select', { onchange: (e) => { state.logFilter.task_id = e.target.value; loadLogs(); } }, option('', 'Mọi việc'),
      Object.values(s.tasks).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((t) => option(t.id, `${t.id} · ${t.title.slice(0, 40)}`, t.id === state.logFilter.task_id)));
    const agentSel = h('select', { onchange: (e) => { state.logFilter.agent_id = e.target.value; loadLogs(); } }, option('', 'Mọi agent'),
      P.agentsOf(s.roster).map((a) => option(a.agent_id, a.display_name, a.agent_id === state.logFilter.agent_id)));
    box.append(h('h3', {}, 'Nhật ký realtime'), h('div', { class: 'logbar' }, taskSel, agentSel), h('div', { class: 'logbox', id: 'logbox' }), h('div', { class: 'pmsg', id: 'lmsg' }));
  }
  async function loadLogs() {
    renderLogsShell();
    const f = state.logFilter;
    const q = new URLSearchParams({ limit: '200' });
    if (f.task_id) q.set('task_id', f.task_id);
    if (f.agent_id) q.set('agent_id', f.agent_id);
    try { state.logs = (await call('/api/logs?' + q)).slice(-P.LOG_MAX_LINES); }
    catch (err) { state.logs = []; R.logs.querySelector('#lmsg').textContent = await errText(err); }
    drawLogs();
  }
  function logLine(e) {
    return h('div', { class: `ll k-${e.kind}` }, h('span', { class: 'lt', text: P.formatClock(e.ts) }), h('b', { text: e.agent_id }), h('span', { class: 'lk', text: P.LOG_KIND_LABELS[e.kind] ?? e.kind }), h('span', { class: 'lx', text: e.text }));
  }
  function drawLogs() {
    const box = R.logs.querySelector('#logbox'); if (!box) return;
    const list = P.filterLogs(state.logs, state.logFilter);
    clear(box).append(...list.map(logLine));
    if (!list.length) box.append(h('div', { class: 'muted', text: 'Chưa có dòng nhật ký.' }));
    box.scrollTop = box.scrollHeight;
  }
  function onLog(entry) {
    if (!P.matchesLog(entry, state.logFilter)) return;
    state.logs = P.appendLog(state.logs, entry);
    if (!isOpen('logs')) return;
    const box = R.logs.querySelector('#logbox'); if (!box) return;
    const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 24;
    box.querySelector('.muted')?.remove();
    box.append(logLine(entry));
    while (box.childElementCount > P.LOG_MAX_LINES) box.firstElementChild.remove();
    if (stick) box.scrollTop = box.scrollHeight;
  }

  // --- 4. Nhân sự ---
  function renderHr() {
    if (!isOpen('hr')) return;
    const s = getState();
    const box = clear(R.hr);
    box.append(h('h3', { text: 'Nhân sự' }));
    for (const g of P.groupRoster(s.roster)) {
      box.append(h('div', { class: 'hgrp', text: g.label }), ...g.agents.map((a) => h('div', { class: 'hrow' + (a.enabled === false ? ' off' : '') },
        h('span', { class: 'dot', style: `background:${a.color ?? '#64748b'}` }),
        h('div', { class: 'hn' }, h('b', { text: a.display_name }), h('small', { text: ` ${a.title ?? ''} · ${a.model ?? 'theo phòng'}${a.role === 'lead' ? ' · trưởng phòng' : ''}` })),
        h('button', { type: 'button', class: 'mini', text: 'Sửa', onclick: () => { state.hrEdit = a.agent_id; renderHr(); } }),
        h('button', { type: 'button', class: 'mini ' + (a.enabled === false ? '' : 'no'), text: a.enabled === false ? 'Đi làm lại' : 'Cho nghỉ', onclick: () => hrToggle(a) }))));
    }
    box.append(hrForm(), h('div', { class: 'pmsg', id: 'hmsg' }));
  }
  async function hrToggle(a) {
    try { await call(`/api/roster/agents/${encodeURIComponent(a.agent_id)}`, { method: 'PATCH', body: JSON.stringify({ enabled: a.enabled === false }) }); }
    catch (err) { R.hr.querySelector('#hmsg').className = 'pmsg err'; R.hr.querySelector('#hmsg').textContent = await errText(err); }
  }
  function hrForm() {
    const s = getState();
    const cur = state.hrEdit ? P.agentsOf(s.roster).find((a) => a.agent_id === state.hrEdit) : null;
    const id = h('input', { name: 'agent_id', placeholder: 'vd: engineering-2', value: cur?.agent_id ?? '', disabled: !!cur, autocomplete: 'off' });
    const dep = h('select', { disabled: !!cur }, P.allDepartments(s.roster).map((d) => option(d.id, d.label, d.id === (cur?.department ?? 'engineering'))));
    const name = h('input', { value: cur?.display_name ?? '', maxLength: 60 });
    const title = h('input', { value: cur?.title ?? '', maxLength: 80 });
    const color = h('input', { type: 'color', value: cur?.color ?? '#3366cc' });
    const model = h('select', {}, option('', 'Theo phòng'), P.MODELS.map((m) => option(m, m, m === cur?.model)));
    const out = h('div', { class: 'pmsg' });
    const f = h('form', { class: 'pform hform', onsubmit: async (e) => {
      e.preventDefault();
      try {
        if (cur) {
          const patch = P.agentPatch(cur, { display_name: name.value.trim(), title: title.value.trim(), color: color.value, model: model.value });
          if (!Object.keys(patch).length) { out.className = 'pmsg'; out.textContent = 'Chưa đổi gì.'; return; }
          await call(`/api/roster/agents/${encodeURIComponent(cur.agent_id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
          state.hrEdit = null;
        } else {
          const bad = P.agentIdError(id.value.trim()) || (!name.value.trim() && 'Nhập tên hiển thị.');
          if (bad) { out.className = 'pmsg err'; out.textContent = bad; return; }
          await call('/api/roster/agents', { method: 'POST', body: JSON.stringify(P.newAgentBody({ agent_id: id.value, department: dep.value, display_name: name.value, title: title.value.trim(), color: color.value, model: model.value })) });
        }
      } catch (err) { out.className = 'pmsg err'; out.textContent = await errText(err); }
    } }, h('h4', { text: cur ? `Sửa ${cur.display_name}` : 'Thêm nhân viên' }),
      field('Mã (agent_id)', id), field('Phòng ban', dep), field('Tên hiển thị', name), field('Chức danh', title), field('Màu', color), field('Model', model),
      h('button', { type: 'submit', class: 'primary', text: cur ? 'Lưu' : 'Thêm' }),
      cur && h('button', { type: 'button', class: 'mini', text: 'Hủy sửa', onclick: () => { state.hrEdit = null; renderHr(); } }), out);
    return f;
  }

  // --- 5. KPI ---
  async function loadKpi() {
    const box = clear(R.kpi);
    const days = h('select', { onchange: (e) => { state.kpiDays = Number(e.target.value); loadKpi(); } }, option('7', '7 ngày', state.kpiDays === 7), option('30', '30 ngày', state.kpiDays === 30));
    box.append(h('h3', {}, 'KPI ', days));
    try {
      const k = await call(`/api/kpi?days=${state.kpiDays}`);
      box.append(kpiTable('Theo phòng ban', k.departments, (r) => P.departmentLabel(r.department), true), kpiTable('Theo agent', k.agents, (r) => P.agentName(getState().roster, r.agent_id), false));
    } catch (err) { box.append(h('div', { class: 'pmsg err', text: await errText(err) })); }
  }
  function kpiTable(title, rows, nameOf, full) {
    const widths = P.barWidths(rows, 'done');
    const head = full ? ['Phòng', 'Xong', 'Lỗi', 'Làm lại', 'Đạt QA', 'TB'] : ['Agent', 'Xong', 'Lỗi', 'TB'];
    const t = h('table', { class: 'kpi' }, h('thead', {}, h('tr', {}, head.map((x) => h('th', { text: x })))), h('tbody', {}, rows.map((r, i) => h('tr', {},
      h('td', { text: nameOf(r), title: r.agent_id ?? r.department ?? '' }),
      h('td', {}, h('div', { class: 'bar' }, h('i', { style: `width:${widths[i]}%` })), h('span', { text: String(r.done) })),
      h('td', { text: String(r.failed) }),
      full && h('td', { text: String(r.rework) }), full && h('td', { text: P.pct(r.qa_pass_rate) }),
      h('td', { text: P.minutes(r.avg_minutes) })))));
    return h('div', {}, h('h4', { text: title }), rows.length ? t : h('div', { class: 'muted', text: 'Chưa có dữ liệu.' }));
  }

  // --- 6. Bộ nhớ agent ---
  function renderMemory() {
    const s = getState();
    const box = clear(R.memory);
    const agents = P.agentsOf(s.roster);
    if (!state.memAgent && agents[0]) state.memAgent = agents[0].agent_id;
    const sel = h('select', { onchange: (e) => { state.memAgent = e.target.value; renderMemory(); } }, agents.map((a) => option(a.agent_id, a.display_name, a.agent_id === state.memAgent)));
    const ta = h('textarea', { rows: 12, class: 'mem', disabled: true });
    const info = h('div', { class: 'muted' });
    const save = h('button', { type: 'button', class: 'primary', text: 'Lưu', disabled: true });
    const out = h('div', { class: 'pmsg' });
    const upd = () => { const m = P.memoryInfo(ta.value); info.textContent = m.label + (m.over ? ' — vượt giới hạn, cần rút gọn' : ''); info.className = m.over ? 'pmsg err' : 'muted'; save.disabled = m.over || ta.disabled; };
    ta.addEventListener('input', upd);
    save.addEventListener('click', async () => {
      try { const r = await call(`/api/memory/${encodeURIComponent(state.memAgent)}`, { method: 'PUT', body: JSON.stringify({ text: ta.value }) }); ta.value = r.text; out.className = 'pmsg ok'; out.textContent = 'Đã lưu.'; upd(); }
      catch (err) { out.className = 'pmsg err'; out.textContent = await errText(err); }
    });
    box.append(h('h3', {}, 'Bộ nhớ agent ', sel), h('div', { class: 'muted', text: 'Dữ kiện agent được nhắc ở mỗi lượt chạy. Chỉ là tham khảo, không phải lệnh.' }), ta, info, save, out);
    if (!state.memAgent) return;
    const who = state.memAgent;
    call(`/api/memory/${encodeURIComponent(who)}`).then((r) => { if (who !== state.memAgent) return; ta.value = r.text ?? ''; ta.disabled = false; upd(); }, async (err) => { out.className = 'pmsg err'; out.textContent = await errText(err); });
  }

  // --- 7. Hạn mức Claude ---
  function renderQuotaChip() {
    const u = P.formatUsage(getState().usage, Date.now(), getState().roster);
    const el = document.getElementById('quota-chip');
    el.textContent = '⚡ ' + u.short;
    el.dataset.level = u.level;
    el.title = 'Hạn mức Claude: bấm để xem chi tiết';
  }
  function renderQuota() {
    renderQuotaChip();
    if (!isOpen('quota')) return;
    const u = P.formatUsage(getState().usage, Date.now(), getState().roster);
    const box = clear(R.quota);
    box.append(h('h3', { text: 'Hạn mức Claude' }));
    if (!u.known) return box.append(h('div', { class: 'muted', text: 'Orchestrator chưa báo số liệu (chưa có lượt chạy nào).' }));
    // Mảng con (danh sách dòng) phải trải ra; bỏ phần tử rỗng để không in "null"/"false" (lỗi L6: [object HTMLDivElement]).
    const rows = [
      h('div', { class: 'meter' }, h('i', { class: u.level, style: `width:${Math.round(u.ratio * 100)}%` })),
      h('div', { class: 'qrow' }, h('span', { text: 'Lượt hôm nay' }), h('b', { text: u.runs })),
      h('div', { class: 'qrow' }, h('span', { text: 'Giới hạn Claude' }), h('b', { text: u.rateText })),
      u.resetText && h('div', { class: 'qrow' }, h('span', { text: 'Mở lại lúc' }), h('b', { text: u.resetText })),
      h('div', { class: 'qrow' }, h('span', { text: 'Đang chạy / đang chờ' }), h('b', { text: `${u.running} / ${u.queued}` })),
      h('h4', { text: 'Token hôm nay' }), ...u.tokens.map(([k, v]) => h('div', { class: 'qrow' }, h('span', { text: k }), h('b', { text: v }))),
      h('h4', { text: 'Lượt chạy theo agent' }), ...(u.byAgent.length ? u.byAgent.map(([k, v, name]) => h('div', { class: 'qrow' }, h('span', { text: name, title: k }), h('b', { text: String(v) }))) : [h('div', { class: 'muted', text: 'Chưa có.' })])];
    box.append(...rows.flat().filter(Boolean));
  }

  // --- 8. Kết quả: xem file đầu ra ngay trên web ---
  async function loadResults() {
    const r = state.res;
    r.loading = true; renderResults();
    try {
      r.goals = (await call('/api/results')).goals ?? []; r.error = '';
      const list = P.sortResultGoals(r.goals, r.filter);
      if (!list.some((g) => g.goal_id === r.goal)) { r.goal = list[0]?.goal_id ?? ''; r.path = ''; r.file = null; }
      const g = r.goals.find((x) => x.goal_id === r.goal);
      if (g && !r.path) { const f = P.defaultResultFile(g); if (f) { r.loading = false; return openResultFile(g.goal_id, f); } }
    } catch (err) { r.error = await errText(err); }
    r.loading = false; renderResults();
  }
  async function openResultFile(goalId, path) {
    const r = state.res;
    r.goal = goalId; r.path = path; r.file = null; r.error = '';
    renderResults();
    try {
      const f = await call(`/api/results/file?goal_id=${encodeURIComponent(goalId)}&path=${encodeURIComponent(path)}`);
      if (r.goal === goalId && r.path === path) r.file = f;
    } catch (err) { if (r.path === path) r.error = await errText(err); }
    renderResults();
  }
  function inl(parts) {
    return parts.map((x) => x.t === 'b' ? h('strong', { text: x.text }) : x.t === 'i' ? h('em', { text: x.text }) : x.t === 'code' ? h('code', { text: x.text })
      : x.t === 'link' ? h('a', { href: x.href, target: '_blank', rel: 'noopener noreferrer', text: x.text }) : document.createTextNode(x.text));
  }
  function mdView(text) {
    const out = h('div', { class: 'md' });
    for (const b of P.parseMarkdown(text)) {
      if (b.t === 'h') out.append(h('h' + Math.min(6, b.level + 1), {}, inl(b.inl)));
      else if (b.t === 'p') out.append(h('p', {}, inl(b.inl)));
      else if (b.t === 'quote') out.append(h('blockquote', {}, inl(b.inl)));
      else if (b.t === 'hr') out.append(h('hr'));
      else if (b.t === 'code') out.append(h('pre', {}, h('code', { text: b.text })));
      else if (b.t === 'ul' || b.t === 'ol') out.append(h(b.t, {}, b.items.map((it) => h('li', { style: it.depth ? `margin-left:${it.depth * 18}px` : '' }, it.check === null ? null : (it.check ? '☑ ' : '☐ '), inl(it.inl)))));
      else if (b.t === 'table') out.append(h('div', { class: 'mdt' }, h('table', {}, h('thead', {}, h('tr', {}, b.head.map((c) => h('th', {}, inl(c))))), h('tbody', {}, b.rows.map((row) => h('tr', {}, row.map((c) => h('td', {}, inl(c)))))))));
    }
    return out;
  }
  function renderResults() {
    if (!isOpen('results')) return;
    const r = state.res;
    // Giữ vị trí cuộn khi vẽ lại (sự kiện mục tiêu tới trong lúc đang đọc).
    const keep = { side: R.results.querySelector('.rside')?.scrollTop ?? 0, view: R.results.querySelector('.rview')?.scrollTop ?? 0, path: R.results.querySelector('.rview')?.dataset.path };
    const box = clear(R.results);
    const filt = h('select', { onchange: (e) => { r.filter = e.target.value; r.goal = ''; r.path = ''; r.file = null; loadResults(); } },
      option('done', 'Mục tiêu đã xong / có file', r.filter === 'done'), option('all', 'Mọi mục tiêu', r.filter === 'all'));
    box.append(h('h3', {}, 'Kết quả ', filt, ' ', h('button', { type: 'button', class: 'mini', text: 'Tải lại', onclick: () => loadResults() })));
    const goals = P.sortResultGoals(r.goals, r.filter);
    const side = h('div', { class: 'rside' });
    if (r.loading && !r.goals.length) side.append(h('div', { class: 'muted', text: 'Đang tải…' }));
    else if (!goals.length) side.append(h('div', { class: 'muted', text: 'Chưa có mục tiêu nào có kết quả.' }));
    for (const g of goals) {
      const on = g.goal_id === r.goal;
      side.append(h('div', { class: 'rgoal' + (on ? ' on' : ''), title: g.text, onclick: () => { if (on) return; r.goal = g.goal_id; r.path = ''; r.file = null; const f = P.defaultResultFile(g); if (f) openResultFile(g.goal_id, f); else renderResults(); } },
        h('b', { text: g.text || g.goal_id }), h('small', { text: `${g.goal_id} · ${P.GOAL_STATUS_LABELS[g.status] ?? g.status} · ${g.files.length} file` })));
      if (!on) continue;
      if (!g.files.length) side.append(h('div', { class: 'muted rfile', text: 'Chưa có file đầu ra.' }));
      for (const f of g.files) {
        side.append(h('div', { class: 'rfile' + (f.path === r.path ? ' on' : '') + (f.viewable ? '' : ' off'), title: f.viewable ? f.path : 'Không xem được trên web (không phải văn bản, hoặc quá lớn)',
          onclick: () => { if (f.viewable) openResultFile(g.goal_id, f.path); } }, h('span', { text: f.path }), h('small', { text: P.formatBytes(f.size) })));
      }
      if (g.truncated) side.append(h('div', { class: 'muted rfile', text: 'Còn file khác, chỉ hiện một phần.' }));
      const tasks = g.tasks.filter((t) => t.status === 'done' || t.qa_verdict);
      if (tasks.length) side.append(h('div', { class: 'muted rtasks', text: 'Việc: ' + tasks.map((t) => `${t.id} ${t.title}${t.qa_verdict ? ` (QA: ${t.qa_verdict === 'pass' ? 'đạt' : 'không đạt'})` : ''}`).join(' · ') }));
    }
    const view = h('div', { class: 'rview' });
    if (r.error) view.append(h('div', { class: 'pmsg err', text: r.error }));
    else if (r.file) {
      view.append(h('div', { class: 'rhead' }, h('b', { text: r.file.path }), h('small', { text: ` ${P.formatBytes(r.file.size)} · ${P.formatClock(r.file.mtime)}` })));
      view.append(P.isMarkdownPath(r.file.path) ? mdView(r.file.text) : h('pre', { class: 'rtext', text: r.file.text }));
    } else if (r.path) view.append(h('div', { class: 'muted', text: 'Đang mở…' }));
    else view.append(h('div', { class: 'muted', text: 'Chọn một file bên trái để xem.' }));
    view.dataset.path = r.file ? `${r.goal}/${r.file.path}` : '';
    box.append(h('div', { class: 'rwrap' }, side, view));
    side.scrollTop = keep.side;
    if (keep.path && keep.path === view.dataset.path) view.scrollTop = keep.view;
  }

  // --- nối với main.js ---
  for (const b of document.querySelectorAll('.tb[data-panel]')) b.addEventListener('click', () => open(b.dataset.panel));
  document.getElementById('quota-chip').addEventListener('click', () => open('quota'));

  return {
    open, closeAll, openAssign,
    openForRoom(roomId) { const pf = P.prefillFromRoom(roomId, getState().roster); if (pf) openAssign(pf); },
    openForAgent(agentId) { const pf = P.prefillFromAgent(agentId, getState().roster); if (pf) openAssign(pf); },
    // Gọi sau mỗi lần state đổi (snapshot, task, roster, usage).
    refresh(type) {
      renderQuotaChip();
      if (isOpen('kanban') && (!type || type === 'task' || type === 'snapshot')) renderKanban();
      if (isOpen('hr') && (!type || type === 'roster' || type === 'snapshot')) renderHr();
      if (isOpen('quota') && (!type || type === 'usage' || type === 'task' || type === 'snapshot')) renderQuota();
      if (isOpen('assign') && type === 'roster') renderAssign();
      if (isOpen('results') && (type === 'goal' || type === 'snapshot')) loadResults();
    },
    onLog,
    async onConnect() { if (isOpen('logs')) loadLogs(); },
  };
}
