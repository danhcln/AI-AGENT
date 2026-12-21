import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../js/panels.mjs';
import { createState, loadSnapshot, applyEvent } from '../js/state.mjs';

const roster = { company: 'X', agents: [
  { agent_id: 'ceo', department: 'executive', display_name: 'CEO', desk: 0, role: 'lead' },
  { agent_id: 'qa', department: 'qa', display_name: 'QA', desk: 1, role: 'lead' },
  { agent_id: 'engineering', department: 'engineering', display_name: 'KT', desk: 2, role: 'lead' },
  { agent_id: 'eng-2', department: 'engineering', display_name: 'KT 2', desk: 3, role: 'staff', enabled: true },
  { agent_id: 'eng-3', department: 'engineering', display_name: 'KT 3', desk: 4, role: 'staff', enabled: false },
  { agent_id: 'sales', department: 'sales', display_name: 'KD', desk: 5 },
] };

test('giao việc: không có qa/executive, chỉ nhân viên đang làm', () => {
  assert.deepEqual(P.assignableDepartments(roster).map((d) => d.id), ['engineering', 'sales']);
  assert.deepEqual(P.assignableAgents(roster, 'engineering').map((a) => a.agent_id), ['engineering', 'eng-2']);
});

test('giao việc: kiểm biểu mẫu và dựng body', () => {
  assert.equal(P.buildTaskBody({}, roster).errors.length, 3);
  assert.ok(P.buildTaskBody({ department: 'qa', title: 'a', done_when: 'b' }, roster).errors[0].includes('không nhận'));
  assert.ok(P.buildTaskBody({ department: 'engineering', agent_id: 'eng-3', title: 'a', done_when: 'b' }, roster).errors.length);
  const r = P.buildTaskBody({ department: 'engineering', agent_id: '', title: ' T ', brief: '', done_when: ' d ', priority: '' }, roster);
  assert.deepEqual(r.body, { department: 'engineering', title: 'T', done_when: 'd', priority: 'normal' });
  assert.equal(P.buildTaskBody({ department: 'engineering', agent_id: 'eng-2', title: 'a', brief: 'x', done_when: 'b', priority: 'high' }, roster).body.agent_id, 'eng-2');
});

test('điền sẵn từ 3D', () => {
  assert.deepEqual(P.prefillFromRoom('sales', roster), { department: 'sales', agent_id: '' });
  assert.equal(P.prefillFromRoom('qa', roster), null);
  assert.equal(P.prefillFromRoom('lobby', roster), null);
  assert.deepEqual(P.prefillFromAgent('eng-2', roster), { department: 'engineering', agent_id: 'eng-2' });
  assert.deepEqual(P.prefillFromAgent('eng-3', roster), { department: 'engineering', agent_id: '' });
  assert.equal(P.prefillFromAgent('ceo', roster), null);
});

test('Kanban: nhóm theo trạng thái, ưu tiên rồi thời gian, lọc phòng', () => {
  const tasks = {
    a: { id: 'a', status: 'queued', priority: 'low', department: 'sales', created_at: '1' },
    b: { id: 'b', status: 'queued', priority: 'high', department: 'sales', created_at: '2' },
    c: { id: 'c', status: 'queued', department: 'engineering', created_at: '0' },
    d: { id: 'd', status: 'done', department: 'sales', created_at: '1' },
    e: { id: 'e', status: 'lạ', department: 'sales', created_at: '1' },
  };
  const cols = P.groupKanban(tasks);
  assert.deepEqual(cols.queued.map((t) => t.id), ['b', 'c', 'a']);
  assert.equal(cols.done.length, 1);
  assert.equal(Object.values(cols).flat().length, 4);
  assert.deepEqual(P.groupKanban(tasks, { department: 'engineering' }).queued.map((t) => t.id), ['c']);
  assert.equal(P.KANBAN_COLUMNS.length, 10);
});

test('Kanban: quy tắc nút theo trạng thái (§6.2)', () => {
  const a = (status, priority) => P.taskActions({ status, priority });
  for (const s of ['queued', 'blocked', 'needs_rework', 'rate_limited', 'waiting_approval', 'running', 'qa_review']) assert.equal(a(s).cancel, true, s);
  for (const s of ['done', 'failed', 'cancelled']) assert.equal(a(s).cancel, false, s);
  for (const s of ['failed', 'cancelled', 'needs_rework']) assert.equal(a(s).retry, true, s);
  for (const s of ['queued', 'running', 'done']) assert.equal(a(s).retry, false, s);
  assert.deepEqual(a('done').priority, []);
  assert.deepEqual(a('queued', 'high').priority, ['low', 'normal']);
  assert.deepEqual(a('queued').priority, ['low', 'high']);
  assert.match(P.patchError(409, 'Việc đã xong'), /Việc đã xong/);
});

test('nhật ký: lọc và giới hạn 500 dòng', () => {
  const e = (i, task_id, agent_id) => ({ ts: '2026-12-20T10:00:00Z', task_id, agent_id, kind: 'text', text: String(i) });
  let list = [];
  for (let i = 0; i < 520; i++) list = P.appendLog(list, e(i, 'T1', 'sales'));
  assert.equal(list.length, 500);
  assert.equal(list[0].text, '20');
  assert.equal(list.at(-1).text, '519');
  const mix = [e(1, 'T1', 'sales'), e(2, 'T2', 'sales'), e(3, 'T2', 'rnd')];
  assert.equal(P.filterLogs(mix, { task_id: 'T2' }).length, 2);
  assert.equal(P.filterLogs(mix, { task_id: 'T2', agent_id: 'rnd' }).length, 1);
  assert.equal(P.filterLogs(mix, {}).length, 3);
  assert.equal(P.matchesLog(mix[0], { agent_id: 'rnd' }), false);
  assert.equal(P.formatClock('hỏng'), '');
});

test('nhân sự: nhóm theo phòng, chỉ gửi trường đã đổi, kiểm agent_id', () => {
  assert.equal(P.groupRoster(roster).find((g) => g.department === 'engineering').agents.length, 3);
  assert.deepEqual(P.agentPatch({ display_name: 'A', title: 'x', model: 'haiku' }, { display_name: 'A', title: 'y', color: '', model: 'haiku' }), { title: 'y' });
  assert.deepEqual(P.newAgentBody({ agent_id: ' eng-9 ', department: 'engineering', display_name: ' N ', title: '', color: '#112233', model: '' }), { agent_id: 'eng-9', department: 'engineering', display_name: 'N', color: '#112233' });
  assert.ok(P.agentIdError('Eng 9'));
  assert.equal(P.agentIdError('eng-9'), null);
  assert.ok(P.allDepartments(roster).length >= 10);
});

test('KPI: định dạng và chiều rộng thanh', () => {
  assert.equal(P.pct(0.8), '80%');
  assert.equal(P.pct(null), '—');
  assert.equal(P.minutes(12.54), '12.5 phút');
  assert.deepEqual(P.barWidths([{ done: 4 }, { done: 2 }, { done: 0 }], 'done'), [100, 50, 0]);
  assert.deepEqual(P.barWidths([{ done: 0 }], 'done'), [0]);
});

test('bộ nhớ: đếm byte UTF-8, báo vượt 8 KB', () => {
  assert.equal(P.memoryInfo('a'.repeat(8192)).over, false);
  assert.equal(P.memoryInfo('a'.repeat(8193)).over, true);
  assert.equal(P.memoryInfo('ệ'.repeat(3000)).over, true); // 3 byte mỗi ký tự
  assert.equal(P.memoryInfo('').label, '0.0 / 8 KB');
});

test('hạn mức: gọn trên thanh, giờ mở lại, mức cảnh báo', () => {
  assert.equal(P.formatUsage(null).known, false);
  const base = { ts: 'x', day: '2026-12-20', runs_today: 10, max_runs_per_day: 40, running: 1, queued: 2, tokens_today: { input: 1500, output: 2_500_000, cache_read: 12 }, by_agent: { a: 1, b: 5 }, rate_limit: { status: 'allowed', type: null, resets_at: null } };
  const ok = P.formatUsage(base);
  assert.equal(ok.short, 'Lượt 10/40');
  assert.equal(ok.level, 'ok');
  assert.deepEqual(ok.tokens, [['Đầu vào', '1.5k'], ['Đầu ra', '2.5M'], ['Đọc cache', '12']]);
  assert.deepEqual(ok.byAgent[0], ['b', 5, 'b']);
  assert.equal(P.formatUsage({ ...base, runs_today: 32 }).level, 'warn');
  assert.equal(P.formatUsage({ ...base, runs_today: 40 }).level, 'full');
  const now = new Date(2026, 11, 20, 10, 0).getTime();
  const lim = P.formatUsage({ ...base, rate_limit: { status: 'rejected', type: 'five_hour', resets_at: new Date(2026, 11, 20, 14, 5).toISOString() } }, now);
  assert.equal(lim.level, 'full');
  assert.equal(lim.resetText, '14:05');
  assert.match(lim.short, /giới hạn.*mở lại 14:05/);
  const next = P.formatUsage({ ...base, rate_limit: { status: 'rejected', type: null, resets_at: new Date(2026, 11, 21, 1, 0).toISOString() } }, now);
  assert.equal(next.resetText, '01:00 21/12');
  assert.equal(P.formatUsage({ ...base, rate_limit: { status: 'allowed_warning', type: null, resets_at: null } }).level, 'warn');
  assert.equal(P.formatUsage({ ...base, rate_limit: { status: 'allowed', type: null, resets_at: new Date(2020, 0, 1).toISOString() } }, now).resetText, null);
});

test('state: usage và roster từ snapshot và SSE', () => {
  let s = loadSnapshot(createState(), { roster, usage: { runs_today: 1 } });
  assert.equal(s.usage.runs_today, 1);
  s = applyEvent(s, { type: 'usage', payload: { runs_today: 2 } }).state;
  assert.equal(s.usage.runs_today, 2);
  const r2 = { company: 'X', agents: [roster.agents[0]] };
  assert.equal(applyEvent(s, { type: 'roster', payload: r2 }).state.roster, r2);
  assert.equal(applyEvent(s, { type: 'roster', payload: { lạ: 1 } }).state, s);
  assert.equal(loadSnapshot(createState(), { roster }).usage, null);
});

test('agentName: tên hiển thị từ roster, agent đã rời roster hiện mã; byAgent mang tên', async () => {
  const P = await import('../js/panels.mjs');
  const roster = { agents: [{ agent_id: 'ceo', display_name: 'Giám đốc' }] };
  assert.equal(P.agentName(roster, 'ceo'), 'Giám đốc');
  assert.equal(P.agentName(roster, 'old-agent'), 'old-agent');
  assert.equal(P.agentName(null, 'ceo'), 'ceo');
  const u = P.formatUsage({ runs_today: 3, max_runs_per_day: 40, running: 0, queued: 0, by_agent: { ceo: 2, 'old-agent': 1 } }, Date.now(), roster);
  assert.deepEqual(u.byAgent, [['ceo', 2, 'Giám đốc'], ['old-agent', 1, 'old-agent']]);
});

test('Kết quả: markdown thành khối, không sinh HTML', () => {
  const md = '# Tiêu đề\n\nĐoạn **đậm** và *nghiêng*, `mã`, [web](https://a.vn) và [xấu](javascript:alert(1)).\n<script>alert(1)</script>\n\n- một\n  tiếp\n- [x] hai\n\n1. a\n2. b\n\n> trích\n\n---\n\n| Cột | B |\n|---|:-:|\n| 1 | **2** |\n\n```js\nconst x = "<b>";\n```\n';
  const b = P.parseMarkdown(md);
  assert.deepEqual(b.map((x) => x.t), ['h', 'p', 'ul', 'ol', 'quote', 'hr', 'table', 'code']);
  assert.equal(b[0].level, 1);
  const p = b[1].inl;
  assert.deepEqual(p.filter((x) => x.t !== 'text').map((x) => x.t), ['b', 'i', 'code', 'link']);
  assert.equal(p.find((x) => x.t === 'link').href, 'https://a.vn');
  assert.ok(p.filter((x) => x.t === 'text').map((x) => x.text).join('').includes('xấu (javascript:alert(1)'), 'liên kết không phải http(s) chỉ là chữ');
  assert.equal(p.filter((x) => x.t === 'link').length, 1);
  assert.ok(p.some((x) => x.t === 'text' && x.text.includes('<script>')), 'thẻ HTML giữ nguyên là chữ');
  assert.equal(b[2].items.length, 2);
  assert.deepEqual(b[2].items[0].inl, [{ t: 'text', text: 'một tiếp' }]);
  assert.equal(b[2].items[1].check, true);
  assert.equal(b[6].rows[0][1][0].t, 'b');
  assert.equal(b[7].text, 'const x = "<b>";');
  assert.deepEqual(P.parseMarkdown(''), []);
  assert.deepEqual(P.parseMarkdown('|chỉ một dòng|').map((x) => x.t), ['p']);
  assert.deepEqual(P.parseInline('snake_case_name'), [{ t: 'text', text: 'snake_case_name' }]);
});

test('Kết quả: sắp mục tiêu, chọn file mặc định, định dạng cỡ', () => {
  const goals = [
    { goal_id: 'G-1', status: 'running', created_at: '3', files: [] },
    { goal_id: 'G-2', status: 'done', created_at: '1', files: [{ path: 'a.txt', viewable: true }, { path: 'x/bao-cao-de-xuat.md', viewable: true }] },
    { goal_id: 'G-3', status: 'failed', created_at: '2', files: [{ path: 'b.md', viewable: true }] },
    { goal_id: 'G-4', status: 'done', created_at: '4', files: [] },
  ];
  assert.deepEqual(P.sortResultGoals(goals).map((g) => g.goal_id), ['G-4', 'G-2', 'G-3']);
  assert.deepEqual(P.sortResultGoals(goals, 'all').map((g) => g.goal_id), ['G-4', 'G-2', 'G-1', 'G-3']);
  assert.equal(P.defaultResultFile(goals[1]), 'x/bao-cao-de-xuat.md');
  assert.equal(P.defaultResultFile(goals[2]), 'b.md');
  assert.equal(P.defaultResultFile({ files: [{ path: 'a.png', viewable: false }, { path: 'c.csv', viewable: true }] }), 'c.csv');
  assert.equal(P.defaultResultFile(goals[0]), null);
  assert.equal(P.formatBytes(500), '500 B');
  assert.equal(P.formatBytes(2048), '2.0 KB');
  assert.equal(P.isMarkdownPath('a/B.MD'), true);
});
