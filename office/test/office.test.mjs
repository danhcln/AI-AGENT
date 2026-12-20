import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { STATUSES, STATUS_KEYS, statusInfo } from '../js/status.mjs';
import { createState, loadSnapshot, applyEvent, pendingApprovals, tasksByGoal, agentStatus, statusCounts, hasPendingApproval, systemNotices, DAILY_BUDGET_PREFIX } from '../js/state.mjs';
import { resolveToken, parseQuery, reconnectDelay, stripToken, TOKEN_KEY } from '../js/config.mjs';
import { check } from '../../contracts/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const mockState = JSON.parse(readFileSync(join(here, '../mock/state.json'), 'utf8'));
const mockEvents = JSON.parse(readFileSync(join(here, '../mock/events.json'), 'utf8'));
const schemaEnum = JSON.parse(readFileSync(join(here, '../../contracts/agent-status-event.schema.json'), 'utf8')).properties.status.enum;

test('9 trạng thái đều có màu và nhãn, khớp schema', () => {
  assert.deepEqual([...STATUS_KEYS].sort(), [...schemaEnum].sort());
  for (const k of STATUS_KEYS) {
    assert.match(STATUSES[k].color, /^#[0-9a-f]{6}$/);
    assert.ok(STATUSES[k].label.length > 0);
  }
  assert.equal(statusInfo('không-biết').label, STATUSES.offline.label);
});

test('mock đúng schema', () => {
  assert.deepEqual(check('roster', mockState.roster), []);
  for (const a of Object.values(mockState.agents)) assert.deepEqual(check('agent-status-event', a), [], JSON.stringify(a));
  for (const e of mockEvents) assert.deepEqual(check(e.type === 'goal' ? 'goal' : 'agent-status-event', e.payload), [], JSON.stringify(e));
  for (const g of mockState.goals) assert.deepEqual(check('goal', g), []);
  for (const t of mockState.tasks) assert.deepEqual(check('task', t), []);
  for (const a of mockState.approvals) assert.deepEqual(check('approval', a), []);
});

test('snapshot và sự kiện', () => {
  let s = loadSnapshot(createState(), mockState);
  assert.equal(pendingApprovals(s).length, 2);
  assert.equal(tasksByGoal(s, mockState.goals[0].id).length, 2);
  assert.equal(agentStatus(s, 'ceo'), 'working');
  const r = applyEvent(s, mockEvents[0]);
  assert.deepEqual(r.effects, [{ kind: 'envelope', from: 'ceo', to: 'engineering', linkKind: 'handoff' }]);
  s = r.state;
  const decided = applyEvent(s, { type: 'approval', payload: { ...pendingApprovals(s).find((x) => x.agent_id === 'engineering'), status: 'approved' } }).state;
  const r2 = applyEvent(decided, { type: 'status', payload: { ...mockEvents[1].payload, status: 'error' } });
  assert.equal(agentStatus(r2.state, 'engineering'), 'error');
  assert.equal(r2.effects.length, 0);
  assert.equal(agentStatus(s, 'nobody'), 'offline');
  const a = pendingApprovals(s)[0];
  const r3 = applyEvent(s, { type: 'approval', payload: { ...a, status: 'approved' } });
  assert.equal(pendingApprovals(r3.state).length, 1);
  assert.equal(applyEvent(s, { type: 'lạ', payload: {} }).state, s);
  assert.equal(applyEvent(s, { type: 'status', payload: null }).state, s);
  const c = statusCounts(s);
  assert.equal(Object.values(c).reduce((x, y) => x + y, 0), mockState.roster.agents.length);
});

test('token: ?token= được lưu, lần sau lấy từ sessionStorage', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(resolveToken('', storage), null);
  assert.equal(resolveToken('?token=abc', storage), 'abc');
  assert.equal(store.get(TOKEN_KEY), 'abc');
  assert.equal(resolveToken('', storage), 'abc');
  assert.equal(parseQuery('?mock=1').mock, true);
  assert.equal(parseQuery('').mock, false);
});

test('nối lại SSE tăng dần, tối đa 15 giây', () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(reconnectDelay), [1000, 2000, 4000, 8000, 15000]);
});

test('index.html không dùng CDN', () => {
  const html = readFileSync(join(here, '../index.html'), 'utf8');
  assert.equal(/https?:\/\//.test(html), false);
});

test('bàn giữ waiting_approval cho đến khi Approval được quyết, bỏ qua sự kiện working muộn', () => {
  let s = loadSnapshot(createState(), mockState);
  assert.equal(hasPendingApproval(s, 'engineering'), true);
  assert.equal(agentStatus(s, 'engineering'), 'waiting_approval');
  // sự kiện working/done muộn không đổi được
  s = applyEvent(s, { type: 'status', payload: { ...mockEvents[1].payload, status: 'working' } }).state;
  assert.equal(agentStatus(s, 'engineering'), 'waiting_approval');
  s = applyEvent(s, { type: 'status', payload: { ...mockEvents[1].payload, status: 'done' } }).state;
  assert.equal(agentStatus(s, 'engineering'), 'waiting_approval');
  assert.equal(statusCounts(s).waiting_approval, 3); // + sales (sự kiện có sẵn trong mock)
  // Approval của agent khác được quyết không ảnh hưởng engineering
  const fin = pendingApprovals(s).find((a) => a.agent_id === 'finance');
  s = applyEvent(s, { type: 'approval', payload: { ...fin, status: 'rejected' } }).state;
  assert.equal(agentStatus(s, 'engineering'), 'waiting_approval');
  assert.equal(agentStatus(s, 'finance'), mockState.agents.finance.status);
  // quyết xong thì theo trạng thái mới nhất
  const eng = pendingApprovals(s).find((a) => a.agent_id === 'engineering');
  s = applyEvent(s, { type: 'approval', payload: { ...eng, status: 'approved' } }).state;
  assert.equal(agentStatus(s, 'engineering'), 'done');
  // đã consumed/expired cũng không giữ
  s = applyEvent(s, { type: 'approval', payload: { ...eng, status: 'consumed' } }).state;
  assert.equal(agentStatus(s, 'engineering'), 'done');
});

test('stripToken bỏ token khỏi URL, giữ tham số khác và hash', () => {
  assert.equal(stripToken('?token=abc', '/'), '/');
  assert.equal(stripToken('?mock=1&token=abc&replay=0', '/office/', '#x'), '/office/?mock=1&replay=0#x');
  assert.equal(stripToken('', '/'), '/');
  assert.equal(stripToken('?a=1', '/'), '/?a=1');
});

test('main.js xóa token khỏi URL sau khi lưu', () => {
  const src = readFileSync(join(here, '../js/main.js'), 'utf8');
  assert.match(src, /history\.replaceState[^;]*stripToken/);
  assert.ok(src.indexOf('resolveToken(') < src.indexOf('history.replaceState'));
});

test('chạm trần lượt chạy trong ngày: hiện thông báo trên trang, gỡ khi sang ngày mới', async () => {
  const { DAILY_BUDGET } = await import('../../orchestrator/index.mjs');
  assert.equal(DAILY_BUDGET_PREFIX, DAILY_BUDGET, 'chuỗi phải khớp orchestrator');
  const ev = (status, detail, agent_id = 'ceo') => ({ type: 'status', payload: {
    v: 1, ts: '2026-12-20T10:00:00Z', agent_id, department: 'executive', status, task_id: null, session_id: null, source: 'orchestrator', detail } });
  let st = createState();
  assert.deepEqual(systemNotices(st), []);
  st = applyEvent(st, ev('rate_limited', 'Hạn mức: tạm dừng đến 2026-12-20T12:00:00Z', 'engineering')).state;
  st = applyEvent(st, ev('rate_limited', `${DAILY_BUDGET} (40/40 lượt). Việc mới chờ trong hàng đợi, tự chạy tiếp sau 0 giờ nếu máy chủ còn mở.`)).state;
  const n = systemNotices(st);
  assert.equal(n.length, 2);
  assert.equal(n[0].kind, 'budget');
  assert.match(n[0].text, /^Đã chạm trần lượt chạy hôm nay \(40\/40 lượt\)\. Việc mới chờ/);
  assert.equal(n[1].kind, 'rate_limited');
  st = applyEvent(st, ev('idle', 'Ngân sách lượt chạy đã làm mới cho ngày mới (0/40 lượt)')).state;
  assert.deepEqual(systemNotices(st).map((x) => x.kind), ['rate_limited']);
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
  assert.match(html, /id="notice"/);
  const main = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'js', 'main.js'), 'utf8');
  assert.match(main, /systemNotices\(state\)/);
});

test('agent mới trong roster chưa có sự kiện: rảnh; chỉ offline khi máy chủ báo hoặc đã tắt/không có', () => {
  let s = applyEvent(createState(), { type: 'roster', payload: { agents: [
    { agent_id: 'new-1', department: 'engineering', display_name: 'KT mới' },
    { agent_id: 'off-1', department: 'engineering', display_name: 'Tắt', enabled: false },
    { agent_id: 'srv-off', department: 'qa', display_name: 'Q' },
  ] } }).state;
  assert.equal(agentStatus(s, 'new-1'), 'idle');
  assert.equal(agentStatus(s, 'off-1'), 'offline');
  assert.equal(agentStatus(s, 'nobody'), 'offline');
  s = applyEvent(s, { type: 'status', payload: { agent_id: 'srv-off', status: 'offline', source: 'orchestrator', at: new Date().toISOString() } }).state;
  assert.equal(agentStatus(s, 'srv-off'), 'offline');
});
