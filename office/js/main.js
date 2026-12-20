import { createScene } from './scene.js';
import { createPanels } from './panels.js';
import { createState, loadSnapshot, applyEvent, pendingApprovals, sortedGoals, tasksByGoal, agentStatus, statusCounts, systemNotices } from './state.mjs';
import { STATUSES, STATUS_KEYS, statusInfo, APPROVAL_STATUS_LABELS, TASK_STATUS_LABELS, GOAL_STATUS_LABELS } from './status.mjs';
import { parseQuery, resolveToken, reconnectDelay, stripToken } from './config.mjs';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const { mock } = parseQuery(location.search);
const token = resolveToken(location.search, sessionStorage);
// Token đã lưu vào sessionStorage thì bỏ khỏi thanh địa chỉ (không để lộ qua lịch sử, ảnh chụp, Referer).
if (parseQuery(location.search).token) {
  try { history.replaceState(history.state, '', stripToken(location.search, location.pathname, location.hash)); } catch { /* bỏ qua */ }
}
let state = createState();
let selectedAgent = null;

// Văn phòng 3D v2 (máy dựng Hermes): nhãn tên agent vẽ bằng CSS2D vào #labels.
const scene = createScene($('scene'), $('labels'), { onSelect: (id) => { selectedAgent = id; scene.select(id); renderChips(); renderDetail(); panels?.openForAgent(id); },
  onRoom: (room) => panels?.openForRoom(room) });

function setConn(kind, text) {
  const b = $('conn'); b.className = 'badge ' + kind; b.textContent = text;
}

async function api(path, opts = {}) {
  if (mock) throw new Error('mock');
  const r = await fetch(path, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers ?? {}) } });
  if (!r.ok) {
    let msg = '';
    try { msg = (await r.json())?.error ?? ''; } catch { /* không phải JSON */ }
    throw Object.assign(new Error(msg || `Lỗi ${r.status}`), { status: r.status, serverMessage: msg });
  }
  return r.json();
}

const panels = createPanels({ api, getState: () => state, scene, isMock: mock });

function syncScene() {
  scene.update(state);
}

function render() {
  syncScene();
  renderChips(); renderDetail(); renderApprovals(); renderGoals(); renderSummary(); renderNotices();
}

function renderNotices() {
  $('notice').innerHTML = systemNotices(state).map((n) => `<div class="note ${esc(n.kind)}">${esc(n.text)}</div>`).join('');
}

function renderSummary() {
  const c = statusCounts(state);
  $('sum').textContent = STATUS_KEYS.filter((k) => c[k]).map((k) => `${STATUSES[k].label}: ${c[k]}`).join(' · ');
  $('title').textContent = state.roster?.company ?? 'Văn phòng AI';
}

function renderChips() {
  $('chips').innerHTML = (state.roster?.agents ?? []).map((a) => {
    const s = agentStatus(state, a.agent_id), info = statusInfo(s);
    return `<button class="chip${a.agent_id === selectedAgent ? ' sel' : ''}" data-agent="${esc(a.agent_id)}">
      <span class="dot" style="background:${esc(a.color ?? '#64748b')}"></span><b>${esc(a.display_name)}</b>
      <span class="st" style="color:${info.color}">● ${esc(info.label)}</span></button>`;
  }).join('');
}

function renderDetail() {
  const a = (state.roster?.agents ?? []).find((x) => x.agent_id === selectedAgent);
  const box = $('detail');
  if (!a) { box.hidden = true; return; }
  const ev = state.agents[a.agent_id], info = statusInfo(agentStatus(state, a.agent_id));
  box.hidden = false;
  box.innerHTML = `<b>${esc(a.display_name)}</b> <small>${esc(a.title ?? a.department)}</small>
    <div style="color:${info.color};font-weight:700">${esc(info.label)}</div><div class="muted">${esc(ev?.detail ?? 'Chưa có hoạt động')}</div>`;
}

function renderApprovals() {
  const list = pendingApprovals(state);
  $('apcount').textContent = list.length ? String(list.length) : '';
  $('aplist').innerHTML = list.length ? list.map((p) => `<div class="ap" data-id="${esc(p.id)}">
      <div><b>${esc(p.agent_id)}</b> · ${esc(p.action.tool_name)}</div>
      <code>${esc(p.action.summary)}</code>
      <div class="muted">${esc(p.reason)}</div>
      <div class="row"><button class="ok" data-act="approve">Duyệt</button><button class="no" data-act="reject">Từ chối</button></div>
    </div>`).join('') : '<div class="muted">Không có yêu cầu nào đang chờ.</div>';
}

function renderGoals() {
  const goals = sortedGoals(state);
  $('goals').innerHTML = goals.length ? goals.map((g) => `<div class="goal">
      <div><b>${esc(g.text)}</b></div>
      <div class="muted">${esc(GOAL_STATUS_LABELS[g.status] ?? g.status)}</div>
      <ul>${tasksByGoal(state, g.id).map((t) => `<li><span class="tk ${esc(t.status)}">${esc(TASK_STATUS_LABELS[t.status] ?? t.status)}</span> ${esc(t.title)} <small>(${esc(t.department)})</small></li>`).join('')}</ul>
    </div>`).join('') : '<div class="muted">Chưa có mục tiêu nào.</div>';
}

function dispatch(evt) {
  const r = applyEvent(state, evt);
  state = r.state;
  setTimeout(() => panels.refresh(evt.type));
  for (const e of r.effects) if (e.kind === 'envelope') scene.sendEnvelope(e.from, e.to);
  render();
}

// --- UI ---
$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-agent]'); if (!b) return;
  selectedAgent = selectedAgent === b.dataset.agent ? null : b.dataset.agent;
  scene.select(selectedAgent); renderChips(); renderDetail();
});
$('aplist').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('[data-id]').dataset.id;
  const decision = b.dataset.act;
  b.disabled = true;
  try {
    if (mock) {
      const cur = state.approvals[id];
      dispatch({ type: 'approval', payload: { ...cur, status: decision === 'approve' ? 'approved' : 'rejected', decided_at: new Date().toISOString(), decided_by: 'chairman' } });
    } else {
      await api(`/api/approvals/${encodeURIComponent(id)}/decision`, { method: 'POST', body: JSON.stringify({ decision }) });
    }
  } catch { b.disabled = false; $('msg').textContent = 'Không gửi được quyết định. Thử lại.'; }
});
$('goalform').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('goaltext').value.trim(); if (!text) return;
  try {
    if (mock) {
      const now = new Date().toISOString();
      const n = String(Object.keys(state.goals).length + 1).padStart(2, '0');
      dispatch({ type: 'goal', payload: { id: `G-20261220-${n}`, text, status: 'new', task_ids: [], summary: null, error: null, created_at: now, updated_at: now } });
    } else {
      await api('/api/goals', { method: 'POST', body: JSON.stringify({ text }) });
    }
    $('goaltext').value = ''; $('msg').textContent = '';
  } catch { $('msg').textContent = 'Không tạo được mục tiêu.'; }
});
for (const [btn, panel] of [['btn-ap', 'p-ap'], ['btn-goal', 'p-goal']]) {
  $(btn).addEventListener('click', () => panels.open(panel)); // mở một bảng thì bảng khác đóng
}

// --- Dữ liệu ---
async function loadState() {
  state = loadSnapshot(state, await api('/api/state'));
  render();
  panels.refresh('snapshot');
  panels.onConnect();
}

let attempt = 0, es = null;
function connect() {
  if (es) es.close();
  setConn('lost', 'Đang kết nối…');
  es = new EventSource(`/api/events?token=${encodeURIComponent(token ?? '')}`);
  es.onopen = async () => {
    attempt = 0; setConn('live', 'TRỰC TIẾP');
    try { await loadState(); } catch { /* chờ sự kiện */ }
  };
  for (const type of ['goal', 'task', 'approval', 'status', 'usage', 'roster']) {
    es.addEventListener(type, (m) => { try { dispatch({ type, payload: JSON.parse(m.data) }); } catch { /* bỏ qua dữ liệu hỏng */ } });
  }
  es.addEventListener('log', (m) => { try { panels.onLog(JSON.parse(m.data)); } catch { /* bỏ qua dữ liệu hỏng */ } });
  es.onerror = () => {
    es.close(); setConn('lost', 'Mất kết nối');
    setTimeout(connect, reconnectDelay(attempt++));
  };
}

async function startMock() {
  setConn('demo', 'MẪU');
  const [snap, events] = await Promise.all([fetch('mock/state.json').then((r) => r.json()), fetch('mock/events.json').then((r) => r.json())]);
  state = loadSnapshot(state, snap);
  render();
  if (new URLSearchParams(location.search).get('replay') !== '0') {
    events.forEach((evt, i) => setTimeout(() => dispatch(evt), 2500 + i * 2200));
  }
}

if (mock) startMock();
else if (!token) { setConn('lost', 'Thiếu token'); $('msg').textContent = 'Mở lại bằng đường dẫn có ?token=…'; }
else { connect(); }
window.__office = { get state() { return state; }, scene, dispatch };
