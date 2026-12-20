// Rà bảo mật các route quản lý P4 (contracts/interfaces.md §6.2, §6.3): token, id trong đường dẫn, giới hạn thân,
// nhân sự, bộ nhớ, Kanban, giao việc trực tiếp. Backend thật, thư mục company/ thật chép sang thư mục tạm.
// Bài có `todo` là lỗ hổng còn mở (mã F-xx trong docs/security-review.md); sửa xong thì bỏ `todo`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../../backend/index.mjs';
import { raw } from './helpers.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const base = mkdtempSync(join(tmpdir(), 'qa-p4-'));
const root = join(base, 'root');
cpSync(join(REPO, 'company'), join(root, 'company'), { recursive: true });
mkdirSync(join(root, 'office'), { recursive: true });
writeFileSync(join(root, 'office', 'index.html'), '<h1>office</h1>');
const dataDir = join(root, 'data');
const b = await createBackend({ root, dataDir, officeDir: join(root, 'office'), port: 0 });
await b.start();
after(async () => { await b.stop(); rmSync(base, { recursive: true, force: true }); });

const call = (method, path, body, token = true) => raw(b, { method, path, body, token });
const directTask = async (fields = {}) => {
  const r = await call('POST', '/api/tasks', { department: 'engineering', title: 'Việc QA', done_when: 'có file a.md', ...fields });
  assert.equal(r.status, 201, r.text);
  return r.json;
};

const P4_ROUTES = [
  ['POST', '/api/tasks', { department: 'engineering', title: 'x', done_when: 'y' }],
  ['PATCH', '/api/tasks/T-20261220-001', { priority: 'high' }],
  ['GET', '/api/logs'], ['GET', '/api/usage'], ['GET', '/api/kpi?days=7'],
  ['GET', '/api/memory/engineering'], ['PUT', '/api/memory/engineering', { text: 'x' }],
  ['POST', '/api/roster/agents', { agent_id: 'qa-x', department: 'engineering', display_name: 'X' }],
  ['PATCH', '/api/roster/agents/engineering', { title: 'x' }],
];

test('§6.3: mọi route P4 cần token Chủ tịch: không token 401, token sai 401, agentToken 403', async () => {
  assert.ok(b.agentToken && b.agentToken !== b.token);
  for (const [m, p, body] of P4_ROUTES) {
    assert.equal((await call(m, p, body, false)).status, 401, `${m} ${p} không token`);
    assert.equal((await call(m, p, body, 'f'.repeat(64))).status, 401, `${m} ${p} token sai`);
    assert.equal((await call(m, p, body, b.token.slice(0, 63))).status, 401, `${m} ${p} token cụt`);
    assert.equal((await call(m, p, body, b.agentToken)).status, 403, `${m} ${p} agentToken`);
    const q = await raw(b, { method: m, path: `${p}${p.includes('?') ? '&' : '?'}token=${b.agentToken}`, body, token: false });
    assert.equal(q.status, 403, `${m} ${p} agentToken trong query`);
  }
  // agentToken không làm được gì trên dữ liệu: không có việc, không có ghi nhớ, roster giữ nguyên.
  assert.equal((await call('GET', '/api/tasks')).json.length, 0);
  assert.equal((await call('GET', '/api/memory/engineering')).json.text, '');
  assert.ok(!existsSync(join(dataDir, 'roster.json')));
});

test('§6.3: agent_id / task_id trong đường dẫn: chặn .., %2e%2e, chữ hoa, ký tự lạ; không ghi file ra ngoài data/memory', async () => {
  const bad = ['..', '%2e%2e', '%2E%2E', '..%2f..%2fcompany', '%2e%2e%2f%2e%2e%2fx', 'ENGINEERING', 'Engineering', 'a.b', 'a%2fb', 'a%5cb',
    'x%00', '-x', '1x', 'engineering%20', '%c3%a9', 'engineering.md'];
  for (const id of bad) {
    const g = await call('GET', `/api/memory/${id}`);
    assert.ok([400, 404].includes(g.status), `GET memory ${id} -> ${g.status}`);
    const p = await call('PUT', `/api/memory/${id}`, { text: 'pwn' });
    assert.ok([400, 404].includes(p.status), `PUT memory ${id} -> ${p.status}`);
    const r = await call('PATCH', `/api/roster/agents/${id}`, { title: 'pwn' });
    assert.ok([400, 404].includes(r.status), `PATCH roster ${id} -> ${r.status}`);
  }
  for (const id of ['..', '%2e%2e', 't-20261220-001', 'T-20261220-001%2f..', 'T-20261220-1', 'T-2026122-001', 'G-20261220-01']) {
    const r = await call('PATCH', `/api/tasks/${id}`, { status: 'cancelled' });
    assert.ok([400, 404].includes(r.status), `PATCH task ${id} -> ${r.status}`);
  }
  const mem = join(dataDir, 'memory');
  assert.deepEqual(existsSync(mem) ? readdirSync(mem) : [], []);
  assert.ok(!existsSync(join(root, 'company', 'pwn')) && !existsSync(join(dataDir, 'pwn')));
});

test('§6.3: thân quá 64 KB bị 413 ở mọi route P4 có thân, không đổi dữ liệu', async () => {
  const big = 'x'.repeat(65 * 1024);
  const cases = [
    ['POST', '/api/tasks', { department: 'engineering', title: 'big', done_when: 'y', brief: big }],
    ['PATCH', '/api/tasks/T-20261220-001', { priority: 'high', pad: big }],
    ['PUT', '/api/memory/engineering', { text: big }],
    ['POST', '/api/roster/agents', { agent_id: 'big', department: 'engineering', display_name: big }],
    ['PATCH', '/api/roster/agents/engineering', { title: big }],
  ];
  for (const [m, p, body] of cases) assert.equal((await call(m, p, body)).status, 413, `${m} ${p}`);
  // Dưới 64 KB thì không bị chặn vì kích thước (bị chặn vì luật khác, ví dụ ghi nhớ > 8 KB).
  assert.equal((await call('PUT', '/api/memory/engineering', { text: 'x'.repeat(60 * 1024) })).status, 400);
  assert.equal((await call('GET', '/api/memory/engineering')).json.text, '');
});

test('§6.2: setMemory tối đa 8 KB tính theo byte UTF-8; rỗng là xóa; agent không có trong roster là 404', async () => {
  assert.equal((await call('PUT', '/api/memory/engineering', { text: 'a'.repeat(8192) })).status, 200);
  assert.equal((await call('PUT', '/api/memory/engineering', { text: 'a'.repeat(8193) })).status, 400);
  assert.equal((await call('PUT', '/api/memory/engineering', { text: 'ệ'.repeat(2731) })).status, 400, '2731 x 3 byte = 8193 byte');
  assert.equal((await call('GET', '/api/memory/engineering')).json.text.length, 8192, 'bản cũ giữ nguyên khi bị từ chối');
  assert.equal((await call('PUT', '/api/memory/engineering', { text: 42 })).status, 400);
  assert.equal((await call('PUT', '/api/memory/engineering', { text: '  ' })).status, 200);
  assert.equal((await call('GET', '/api/memory/engineering')).json.text, '');
  assert.equal((await call('PUT', '/api/memory/khong-co', { text: 'x' })).status, 404);
  assert.throws(() => b.store.setMemory('../x', 'y'));
  assert.throws(() => b.store.setMemory('engineering', 'a'.repeat(8193)));
  // appendMemory tự cắt phần cũ, không vượt 8 KB.
  for (let i = 0; i < 200; i += 1) b.store.appendMemory('engineering', `2026-12-20 T-${i}: ${'ghi nhớ '.repeat(10)}`);
  assert.ok(Buffer.byteLength(b.store.getMemory('engineering'), 'utf8') <= 8192);
  b.store.setMemory('engineering', '');
});

test('§6.2: upsertAgent không ghi đè agent phòng khác, không đổi department/agent_id/role', async () => {
  const before = JSON.stringify(b.store.getRoster());
  // POST trùng agent_id của phòng khác: 409.
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'engineering', department: 'sales', display_name: 'X' })).status, 409);
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'ceo', department: 'engineering', display_name: 'X' })).status, 409);
  // POST không nhận role/enabled (tự phong trưởng phòng).
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'x1', department: 'sales', display_name: 'X', role: 'lead' })).status, 400);
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'x1', department: 'khong-co', display_name: 'X' })).status, 400);
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'X1', department: 'sales', display_name: 'X' })).status, 400);
  // PATCH không đổi department, role, agent_id; không nhận trường lạ.
  for (const body of [{ department: 'sales' }, { role: 'staff' }, { agent_id: 'sales' }, { agent_id: 'engineering', department: 'qa' }, { is_admin: true }, {}]) {
    const r = await call('PATCH', '/api/roster/agents/engineering', body);
    assert.equal(r.status, 400, JSON.stringify(body));
  }
  assert.equal((await call('PATCH', '/api/roster/agents/engineering', { model: 'gpt-4' })).status, 400);
  assert.equal((await call('PATCH', '/api/roster/agents/engineering', { enabled: 'false' })).status, 400);
  assert.equal(JSON.stringify(b.store.getRoster()), before, 'roster không đổi sau các yêu cầu bị từ chối');
  // Gọi thẳng store (orchestrator hoặc mã khác): cũng không đổi được department.
  assert.throws(() => b.store.upsertAgent({ agent_id: 'engineering', department: 'sales', display_name: 'x' }), /department/);
  assert.throws(() => b.store.upsertAgent({ agent_id: 'engineering', role: 'staff' }));
  // Thêm nhân viên hợp lệ: role luôn staff, enabled true, bàn tự cấp không trùng.
  const ok = await call('POST', '/api/roster/agents', { agent_id: 'eng-2', department: 'engineering', display_name: 'Kỹ sư 2' });
  assert.equal(ok.status, 201, ok.text);
  const a = ok.json.agents.find((x) => x.agent_id === 'eng-2');
  assert.equal(a.role, 'staff');
  assert.equal(a.enabled, true);
  assert.equal(ok.json.agents.filter((x) => x.enabled !== false && x.desk === a.desk).length, 1);
});

test('F-18: cho đi làm lại nhân viên có bàn đã bị người khác lấy tạo hai người cùng một bàn', async () => {
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'desk-a', department: 'sales', display_name: 'A', desk: 28 })).status, 201);
  assert.equal((await call('PATCH', '/api/roster/agents/desk-a', { enabled: false })).status, 200);
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'desk-b', department: 'sales', display_name: 'B', desk: 28 })).status, 201);
  const r = await call('PATCH', '/api/roster/agents/desk-a', { enabled: true });
  const onDesk = b.store.getRoster().agents.filter((x) => x.enabled !== false && x.desk === 28);
  assert.ok(r.status === 409 || onDesk.length === 1, `hai người cùng bàn 28: ${onDesk.map((x) => x.agent_id)}`);
});

test('§6.2: giao việc trực tiếp kiểm phòng, nhân viên, nhân viên đã nghỉ, trường bắt buộc', async () => {
  const bad = [
    { department: 'khong-co', title: 'x', done_when: 'y' },
    { department: 'engineering', agent_id: 'sales', title: 'x', done_when: 'y' },
    { department: 'engineering', agent_id: 'khong-co', title: 'x', done_when: 'y' },
    { department: 'engineering', title: '  ', done_when: 'y' },
    { department: 'engineering', title: 'x' },
    { department: 'engineering', title: 'x', done_when: 'y', priority: 'urgent' },
    { department: ['engineering'], title: 'x', done_when: 'y' },
  ];
  for (const body of bad) assert.equal((await call('POST', '/api/tasks', body)).status, 400, JSON.stringify(body));
  assert.equal((await call('POST', '/api/tasks', '[1,2]')).status, 400);
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'eng-off', department: 'engineering', display_name: 'Nghỉ' })).status, 201);
  assert.equal((await call('PATCH', '/api/roster/agents/eng-off', { enabled: false })).status, 200);
  assert.equal((await call('POST', '/api/tasks', { department: 'engineering', agent_id: 'eng-off', title: 'x', done_when: 'y' })).status, 400);
  // Body không cài được trường nội bộ (status, depends_on, qa, source...).
  const t = await directTask({ status: 'done', depends_on: ['T-x'], qa: { verdict: 'pass', notes: '' }, source: 'plan', attempts: 9, id: 'T-1' });
  assert.equal(t.status, 'queued');
  assert.deepEqual(t.depends_on, []);
  assert.equal(t.qa.verdict, null);
  assert.equal(t.source, 'direct');
  assert.equal(t.attempts, 0);
  assert.match(t.id, /^T-\d{8}-\d{3,}$/);
  assert.equal(b.store.getGoal(t.goal_id).source, 'direct');
});

test('F-16: giao việc trực tiếp cho phòng qa hoặc executive (QA tự chấm việc của mình, CEO làm việc thay phòng ban)', async () => {
  for (const department of ['qa', 'executive']) {
    const r = await call('POST', '/api/tasks', { department, title: 'x', done_when: 'y' });
    assert.equal(r.status, 400, `${department} -> ${r.status}`);
  }
});

test('§6.2: PATCH /api/tasks không đổi việc running/qa_review/done trái quy tắc; chỉ nhận status, priority', async () => {
  const set = (id, status) => b.store.updateTask(id, { status });
  const patch = (id, body) => call('PATCH', `/api/tasks/${id}`, body);
  for (const st of ['running', 'qa_review']) { // F-19: hủy được
    const t = await directTask({ title: `việc ${st}` });
    set(t.id, st);
    assert.equal((await patch(t.id, { status: 'queued' })).status, 409, `thử lại ${st}`);
    assert.equal((await patch(t.id, { status: 'cancelled' })).status, 200, `hủy ${st}`);
  }
  for (const st of ['done']) {
    const t = await directTask({ title: `việc ${st}` });
    set(t.id, st);
    assert.equal((await patch(t.id, { status: 'cancelled' })).status, 409, `hủy ${st}`);
    assert.equal((await patch(t.id, { status: 'queued' })).status, 409, `thử lại ${st}`);
    assert.equal(b.store.getTask(t.id).status, st);
  }
  const t = await directTask({ title: 'quy tắc' });
  for (const body of [{ status: 'done' }, { status: 'running' }, { status: 'qa_review' }, { agent: 'sales' }, { depends_on: [] },
    { qa: { verdict: 'pass', notes: '' } }, { priority: 'urgent' }, {}, { status: 'cancelled', done_when: 'không gì' }]) {
    assert.equal((await patch(t.id, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await patch(t.id, '[]')).status, 400);
  assert.equal(b.store.getTask(t.id).status, 'queued');
  // Hủy rồi thử lại: attempts giữ nguyên, quay về queued.
  set(t.id, 'failed');
  b.store.updateTask(t.id, { attempts: 2 });
  const q = await patch(t.id, { status: 'queued' });
  assert.equal(q.status, 200);
  assert.equal(q.json.attempts, 2);
  assert.equal((await patch(t.id, { status: 'cancelled' })).status, 200);
  assert.ok(b.store.getTask(t.id).finished_at);
  assert.equal((await patch('T-20991231-999', { status: 'cancelled' })).status, 404);
});

test('F-17: thử lại việc đã bị QA đánh trượt thì QA lần sau phải là lần chấm mới (qa.verdict được xóa)', async () => {
  const t = await directTask({ title: 'trượt QA' });
  b.store.updateTask(t.id, { status: 'failed', qa: { verdict: 'fail', notes: 'thiếu bằng chứng' } });
  const r = await call('PATCH', `/api/tasks/${t.id}`, { status: 'queued' });
  assert.equal(r.status, 200);
  assert.equal(r.json.qa.verdict, null, 'qa.verdict cũ = fail làm lần chấm sau tính là "QA không đạt lần 2"');
});

test('§6.3: /api/logs, /api/kpi kiểm tham số', async () => {
  for (const q of ['limit=-1', 'limit=abc', 'limit=1e9', 'limit=1%00']) assert.equal((await call('GET', `/api/logs?${q}`)).status, 400, q);
  assert.equal((await call('GET', '/api/logs?limit=999999999')).status, 200);
  for (const q of ['days=0', 'days=366', 'days=-1', 'days=abc', 'days=1.5']) assert.equal((await call('GET', `/api/kpi?${q}`)).status, 400, q);
  assert.equal((await call('GET', '/api/kpi?days=7')).status, 200);
});

test('F-22: agent_id tối đa 40 ký tự và không là tên thiết bị Windows', async () => {
  for (const id of ['con', 'nul', 'aux', 'prn', 'com1', 'lpt9', 'a'.repeat(41)]) {
    const r = await call('POST', '/api/roster/agents', { agent_id: id, department: 'sales', display_name: 'x' });
    assert.equal(r.status, 400, id);
  }
  assert.equal((await call('POST', '/api/roster/agents', { agent_id: 'a'.repeat(40), department: 'sales', display_name: 'x' })).status, 201);
});
