// Kiểm thử P4: route quản lý, roster gộp, KPI, nhật ký, hạn mức, bộ nhớ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createBackend } from '../index.mjs';

const REAL_ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function setup() {
  const base = mkdtempSync(join(tmpdir(), 'p4-test-'));
  const root = join(base, 'root');
  mkdirSync(join(root, 'office'), { recursive: true });
  writeFileSync(join(root, 'office', 'index.html'), 'x');
  cpSync(join(REAL_ROOT, 'company'), join(root, 'company'), { recursive: true });
  return { root, officeDir: join(root, 'office'), dataDir: join(root, 'data') };
}
const open = (s) => createBackend({ root: s.root, dataDir: s.dataDir, officeDir: s.officeDir, port: 0 });

function http(b, { method = 'GET', path, body, token = 'chairman', raw } = {}) {
  return new Promise((ok, fail) => {
    const h = {};
    if (token === 'chairman') h.authorization = `Bearer ${b.token}`;
    if (token === 'agent') h.authorization = `Bearer ${b.agentToken}`;
    const data = raw ?? (body !== undefined ? JSON.stringify(body) : undefined);
    if (data !== undefined) h['content-type'] = 'application/json';
    const req = request({ host: '127.0.0.1', port: b.port, method, path, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* không phải JSON */ }
        ok({ status: res.statusCode, json });
      });
    });
    req.on('error', fail);
    req.end(data);
  });
}
async function started(s = setup()) {
  const b = await open(s);
  await b.start();
  return { b, s };
}
const direct = { department: 'sales', title: 'Soạn báo giá', done_when: 'Có file bao-gia.md' };

test('POST /api/tasks: thành công, 400, 401, 403', async () => {
  const { b } = await started();
  const seen = [];
  b.bus.subscribe((e) => seen.push(e.type));
  const r = await http(b, { method: 'POST', path: '/api/tasks', body: { ...direct, priority: 'high' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.source, 'direct');
  assert.equal(r.json.agent, 'sales');
  assert.equal(r.json.priority, 'high');
  assert.equal(r.json.status, 'queued');
  assert.deepEqual(seen.slice(0, 2), ['goal', 'task']);
  const g = b.store.getGoal(r.json.goal_id);
  assert.equal(g.source, 'direct');
  assert.equal(g.status, 'running');
  assert.deepEqual(g.task_ids, [r.json.id]);
  for (const bad of [{ ...direct, department: 'khong-co' }, { ...direct, title: ' ' }, { ...direct, done_when: undefined },
    { ...direct, priority: 'gấp' }, { ...direct, agent_id: 'marketing' }, { ...direct, agent_id: 'nobody' }]) {
    const x = await http(b, { method: 'POST', path: '/api/tasks', body: bad });
    assert.equal(x.status, 400, JSON.stringify(bad));
    assert.ok(x.json.error);
  }
  assert.equal((await http(b, { method: 'POST', path: '/api/tasks', body: direct, token: 'none' })).status, 401);
  assert.equal((await http(b, { method: 'POST', path: '/api/tasks', body: direct, token: 'agent' })).status, 403);
  assert.equal((await http(b, { method: 'POST', path: '/api/tasks', raw: 'khong-json' })).status, 400);
  assert.equal((await http(b, { method: 'POST', path: '/api/tasks', raw: JSON.stringify({ ...direct, brief: 'x'.repeat(70000) }) })).status, 413);
  await b.stop();
});

test('direct task: agent_id nhân viên, nhân viên nghỉ bị từ chối', async () => {
  const { b } = await started();
  const add = await http(b, { method: 'POST', path: '/api/roster/agents', body: { agent_id: 'sales-2', department: 'sales', display_name: 'Sale 2', model: 'haiku' } });
  assert.equal(add.status, 201);
  const t = await http(b, { method: 'POST', path: '/api/tasks', body: { ...direct, agent_id: 'sales-2' } });
  assert.equal(t.json.agent, 'sales-2');
  await http(b, { method: 'PATCH', path: '/api/roster/agents/sales-2', body: { enabled: false } });
  assert.equal((await http(b, { method: 'POST', path: '/api/tasks', body: { ...direct, agent_id: 'sales-2' } })).status, 400);
  await b.stop();
});

test('PATCH /api/tasks/:id: hủy, thử lại, ưu tiên, 400/404/409/401/403', async () => {
  const { b } = await started();
  const t = (await http(b, { method: 'POST', path: '/api/tasks', body: direct })).json;
  const p = `/api/tasks/${t.id}`;
  let r = await http(b, { method: 'PATCH', path: p, body: { priority: 'low' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.priority, 'low');
  r = await http(b, { method: 'PATCH', path: p, body: { status: 'cancelled' } });
  assert.equal(r.json.status, 'cancelled');
  assert.ok(r.json.finished_at);
  assert.equal((await http(b, { method: 'PATCH', path: p, body: { status: 'cancelled' } })).status, 409);
  r = await http(b, { method: 'PATCH', path: p, body: { status: 'queued' } });
  assert.equal(r.json.status, 'queued');
  assert.equal(r.json.attempts, 0);
  b.store.updateTask(t.id, { status: 'running', attempts: 1 });
  assert.equal((await http(b, { method: 'PATCH', path: p, body: { status: 'queued' } })).status, 409);
  assert.equal((await http(b, { method: 'PATCH', path: p, body: { status: 'cancelled' } })).status, 200); // F-19
  b.store.updateTask(t.id, { status: 'failed' });
  r = await http(b, { method: 'PATCH', path: p, body: { status: 'queued' } });
  assert.equal(r.json.status, 'queued');
  assert.equal(r.json.attempts, 1);
  for (const bad of [{}, { status: 'done' }, { priority: 'x' }, { title: 'đổi' }]) {
    assert.equal((await http(b, { method: 'PATCH', path: p, body: bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await http(b, { method: 'PATCH', path: '/api/tasks/T-20000101-999', body: { priority: 'low' } })).status, 404);
  assert.equal((await http(b, { method: 'PATCH', path: '/api/tasks/..%2Fx', body: { priority: 'low' } })).status, 400);
  assert.equal((await http(b, { method: 'PATCH', path: p, body: { priority: 'low' }, token: 'none' })).status, 401);
  assert.equal((await http(b, { method: 'PATCH', path: p, body: { priority: 'low' }, token: 'agent' })).status, 403);
  await b.stop();
});

const logEntry = (n, extra = {}) => ({ v: 1, ts: new Date().toISOString(), agent_id: 'sales', task_id: 'T-20261220-001', kind: 'text', text: `dòng ${n}`, ...extra });

test('logs: ghi, lọc, giới hạn, 400/401/403, phát sự kiện log', async () => {
  const { b } = await started();
  const seen = [];
  b.bus.subscribe((e) => seen.push(e.type));
  b.store.appendLog(logEntry(1));
  b.store.appendLog(logEntry(2, { agent_id: 'qa', task_id: null }));
  b.store.appendLog(logEntry(3));
  assert.ok(seen.includes('log'));
  assert.throws(() => b.store.appendLog({ ...logEntry(4), kind: 'sai' }), /không hợp lệ/);
  let r = await http(b, { path: '/api/logs' });
  assert.equal(r.json.length, 3);
  assert.equal(r.json.at(-1).text, 'dòng 3');
  assert.equal((await http(b, { path: '/api/logs?agent_id=qa' })).json.length, 1);
  assert.equal((await http(b, { path: '/api/logs?task_id=T-20261220-001' })).json.length, 2);
  r = await http(b, { path: '/api/logs?limit=1' });
  assert.deepEqual(r.json.map((x) => x.text), ['dòng 3']);
  assert.equal((await http(b, { path: '/api/logs?limit=abc' })).status, 400);
  assert.equal((await http(b, { path: '/api/logs', token: 'none' })).status, 401);
  assert.equal((await http(b, { path: '/api/logs', token: 'agent' })).status, 403);
  await b.stop();
});

test('log cắt còn 5000 dòng gần nhất khi khởi động lại', async () => {
  const s = setup();
  mkdirSync(s.dataDir, { recursive: true });
  const lines = [];
  for (let i = 1; i <= 5200; i++) lines.push(JSON.stringify(logEntry(i)));
  writeFileSync(join(s.dataDir, 'logs.jsonl'), `${lines.join('\n')}\n`);
  const { b } = await started(s);
  assert.equal(b.store.listLogs({ limit: 10000 }).length, 5000);
  assert.equal(b.store.listLogs({ limit: 1 })[0].text, 'dòng 5200');
  assert.equal(b.store.listLogs({ limit: 10000 })[0].text, 'dòng 201');
  assert.equal(readFileSync(join(s.dataDir, 'logs.jsonl'), 'utf8').trim().split('\n').length, 5000);
  b.store.appendLog(logEntry(5201));
  assert.equal(b.store.listLogs({ limit: 10000 }).length, 5000);
  assert.equal(b.store.listLogs({ limit: 10000 })[0].text, 'dòng 202');
  await b.stop();
});

const usage = (extra = {}) => ({
  ts: new Date().toISOString(), day: '2026-12-20', runs_today: 3, max_runs_per_day: 40, running: 1, queued: 2,
  tokens_today: { input: 10, output: 20, cache_read: 5 }, rate_limit: null, ...extra,
});

test('usage: null ban đầu, setUsage, /api/usage, /api/state, 401/403', async () => {
  const { b, s } = await started();
  assert.equal((await http(b, { path: '/api/usage' })).json, null);
  assert.equal((await http(b, { path: '/api/state' })).json.usage, null);
  const seen = [];
  b.bus.subscribe((e) => seen.push(e.type));
  b.store.setUsage(usage());
  assert.ok(seen.includes('usage'));
  assert.equal((await http(b, { path: '/api/usage' })).json.runs_today, 3);
  assert.equal((await http(b, { path: '/api/state' })).json.usage.running, 1);
  assert.throws(() => b.store.setUsage({ ...usage(), runs_today: -1 }), /không hợp lệ/);
  assert.equal((await http(b, { path: '/api/usage', token: 'none' })).status, 401);
  assert.equal((await http(b, { path: '/api/usage', token: 'agent' })).status, 403);
  await b.stop();
  const b2 = await open(s);
  assert.equal(b2.store.getUsage().queued, 2);
});

test('memory: GET/PUT, xóa bằng text rỗng, 400/404/401/403/413', async () => {
  const { b } = await started();
  assert.deepEqual((await http(b, { path: '/api/memory/sales' })).json, { agent_id: 'sales', text: '' });
  let r = await http(b, { method: 'PUT', path: '/api/memory/sales', body: { text: 'Nhớ: khách thích PDF' } });
  assert.equal(r.status, 200);
  assert.equal(b.store.getMemory('sales'), 'Nhớ: khách thích PDF');
  b.store.appendMemory('sales', 'ghi thêm');
  assert.match((await http(b, { path: '/api/memory/sales' })).json.text, /ghi thêm/);
  r = await http(b, { method: 'PUT', path: '/api/memory/sales', body: { text: '' } });
  assert.equal(r.json.text, '');
  assert.equal(b.store.getMemory('sales'), '');
  assert.equal((await http(b, { method: 'PUT', path: '/api/memory/sales', body: { text: 5 } })).status, 400);
  assert.equal((await http(b, { method: 'PUT', path: '/api/memory/sales', body: { text: 'x'.repeat(9000) } })).status, 400);
  assert.equal((await http(b, { path: '/api/memory/..%2Fsecret' })).status, 400);
  assert.equal((await http(b, { path: '/api/memory/Bad' })).status, 400);
  assert.equal((await http(b, { path: '/api/memory/khong-co' })).status, 404);
  assert.equal((await http(b, { method: 'PUT', path: '/api/memory/sales', body: { text: 'x' }, token: 'none' })).status, 401);
  assert.equal((await http(b, { method: 'PUT', path: '/api/memory/sales', body: { text: 'x' }, token: 'agent' })).status, 403);
  assert.equal((await http(b, { path: '/api/memory/sales', token: 'agent' })).status, 403);
  assert.equal((await http(b, { method: 'PUT', path: '/api/memory/sales', raw: JSON.stringify({ text: 'x'.repeat(70000) }) })).status, 413);
  await b.stop();
});

test('roster gộp: thêm, sửa, cho nghỉ, desk tự cấp, 400/404/409/401/403', async () => {
  const { b, s } = await started();
  const base = JSON.parse(readFileSync(join(s.root, 'company', 'roster.json'), 'utf8'));
  const seen = [];
  b.bus.subscribe((e) => seen.push(e.type));
  let r = await http(b, { method: 'POST', path: '/api/roster/agents', body: { agent_id: 'dev-2', department: 'engineering', display_name: 'Dev Hai', title: 'Lập trình viên', color: '#112233', model: 'opus' } });
  assert.equal(r.status, 201);
  const dev = r.json.agents.find((a) => a.agent_id === 'dev-2');
  assert.equal(dev.role, 'staff');
  assert.equal(dev.enabled, true);
  assert.equal(dev.model, 'opus');
  assert.equal(r.json.agents.length, base.agents.length + 1);
  assert.ok(!base.agents.some((a) => a.desk === dev.desk), 'desk phải trống');
  assert.ok(seen.includes('roster'));
  r = await http(b, { method: 'PATCH', path: '/api/roster/agents/dev-2', body: { display_name: 'Dev 2', enabled: false } });
  assert.equal(r.status, 200);
  assert.equal(r.json.agents.find((a) => a.agent_id === 'dev-2').enabled, false);
  assert.equal(r.json.agents.find((a) => a.agent_id === 'dev-2').display_name, 'Dev 2');
  // sửa agent gốc: ghi đè, file company/roster.json không đổi
  r = await http(b, { method: 'PATCH', path: '/api/roster/agents/sales', body: { model: 'haiku', title: 'TP KD' } });
  const sales = r.json.agents.find((a) => a.agent_id === 'sales');
  assert.equal(sales.model, 'haiku');
  assert.equal(sales.department, 'sales');
  assert.deepEqual(JSON.parse(readFileSync(join(s.root, 'company', 'roster.json'), 'utf8')), base);
  assert.equal((await http(b, { path: '/api/roster' })).json.agents.find((a) => a.agent_id === 'sales').model, 'haiku');
  // bền qua khởi động lại
  await b.stop();
  const b2 = await open(s);
  assert.equal(b2.store.getRoster().agents.find((a) => a.agent_id === 'dev-2').enabled, false);
  assert.equal(b2.store.getRoster().agents.find((a) => a.agent_id === 'sales').title, 'TP KD');
  await b2.start();
  const bad = (method, path, body) => http(b2, { method, path, body });
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'dev-2', department: 'engineering', display_name: 'x' })).status, 409);
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'Bad_Id', department: 'engineering', display_name: 'x' })).status, 400);
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'x1', department: 'khong-co', display_name: 'x' })).status, 400);
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'x1', department: 'sales' })).status, 400);
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'x1', department: 'sales', display_name: 'x', model: 'gpt' })).status, 400);
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'x1', department: 'sales', display_name: 'x', color: 'đỏ' })).status, 400);
  assert.equal((await bad('POST', '/api/roster/agents', { agent_id: 'x1', department: 'sales', display_name: 'x', role: 'lead' })).status, 400);
  assert.equal((await bad('PATCH', '/api/roster/agents/khong-co', { enabled: false })).status, 404);
  assert.equal((await bad('PATCH', '/api/roster/agents/Bad', { enabled: false })).status, 400);
  assert.equal((await bad('PATCH', '/api/roster/agents/sales', {})).status, 400);
  assert.equal((await bad('PATCH', '/api/roster/agents/sales', { department: 'hr' })).status, 400);
  assert.equal((await bad('PATCH', '/api/roster/agents/sales', { desk: 0 })).status, 409);
  assert.equal((await bad('PATCH', '/api/roster/agents/sales', { enabled: 'có' })).status, 400);
  for (const [m, p] of [['POST', '/api/roster/agents'], ['PATCH', '/api/roster/agents/sales']]) {
    const body = { agent_id: 'zz', department: 'sales', display_name: 'z' };
    assert.equal((await http(b2, { method: m, path: p, body, token: 'none' })).status, 401);
    assert.equal((await http(b2, { method: m, path: p, body, token: 'agent' })).status, 403);
  }
  await b2.stop();
});

test('roster: tối đa 30 agent', async () => {
  const { b } = await started();
  const n = b.store.getRoster().agents.length;
  for (let i = n; i < 30; i++) b.store.upsertAgent({ agent_id: `nv-${i}`, department: 'hr', display_name: `NV ${i}` });
  assert.equal(b.store.getRoster().agents.length, 30);
  assert.throws(() => b.store.upsertAgent({ agent_id: 'nv-thua', department: 'hr', display_name: 'x' }), /không hợp lệ/);
  await b.stop();
});

test('KPI với dữ liệu mẫu', async () => {
  const { b } = await started();
  const mk = (department, agent, patch) => {
    const t = b.store.createDirectTask({ department, agent_id: agent, title: `Việc ${department}`, done_when: 'xong' });
    return b.store.updateTask(t.id, patch);
  };
  const iso = (min) => new Date(Date.UTC(2026, 11, 20, 8, min)).toISOString();
  mk('engineering', 'engineering', { status: 'done', started_at: iso(0), finished_at: iso(10), qa: { verdict: 'pass', notes: null } });
  mk('engineering', 'engineering', { status: 'done', started_at: iso(0), finished_at: iso(15), qa: { verdict: 'pass', notes: null } });
  mk('engineering', 'engineering', { status: 'failed', qa: { verdict: 'fail', notes: 'sai' } });
  mk('engineering', 'engineering', { status: 'running' });
  mk('engineering', 'engineering', { status: 'needs_rework' });
  mk('sales', 'sales', { status: 'cancelled' });
  const eng = b.store.listTasks().find((t) => t.department === 'engineering' && t.status === 'done');
  b.store.createApproval({ task_id: eng.id, agent_id: 'engineering', session_id: 's', tool_name: 'Bash', tool_input: { command: 'git push' } });
  // việc cũ nằm ngoài khoảng
  const r = await http(b, { path: '/api/kpi?days=7' });
  assert.equal(r.status, 200);
  assert.ok(r.json.since);
  const e = r.json.departments.find((d) => d.department === 'engineering');
  assert.equal(e.done, 2);
  assert.equal(e.failed, 1);
  assert.equal(e.in_progress, 1);
  assert.equal(e.rework, 1);
  assert.equal(e.approvals, 1);
  assert.equal(e.avg_minutes, 12.5);
  assert.equal(e.qa_pass_rate, 0.667); // 2 pass / 3 đã qua QA (2 pass + 1 fail)
  const sa = r.json.departments.find((d) => d.department === 'sales');
  assert.equal(sa.cancelled, 1);
  assert.equal(sa.qa_pass_rate, null);
  assert.equal(sa.avg_minutes, null);
  assert.equal(r.json.departments.length, b.store.listDepartments().length);
  const ag = r.json.agents.find((a) => a.agent_id === 'engineering');
  assert.equal(ag.done, 2);
  assert.equal(ag.failed, 1);
  assert.equal(ag.avg_minutes, 12.5);
  assert.equal((await http(b, { path: '/api/kpi' })).status, 200);
  for (const d of ['0', '-1', 'abc', '1.5', '400']) assert.equal((await http(b, { path: `/api/kpi?days=${d}` })).status, 400, d);
  assert.equal((await http(b, { path: '/api/kpi', token: 'none' })).status, 401);
  assert.equal((await http(b, { path: '/api/kpi', token: 'agent' })).status, 403);
  await b.stop();
});

test('KPI chỉ tính việc trong khoảng days', async () => {
  const s = setup();
  const { b } = await started(s);
  const t = b.store.createDirectTask({ department: 'hr', title: 'Cũ', done_when: 'x' });
  await b.stop();
  const f = join(s.dataDir, 'tasks.json');
  const tasks = JSON.parse(readFileSync(f, 'utf8'));
  tasks[0].created_at = new Date(Date.now() - 30 * 86400000).toISOString();
  writeFileSync(f, JSON.stringify(tasks));
  const b2 = await open(s);
  assert.equal(b2.store.kpi({ days: 7 }).departments.find((d) => d.department === 'hr').in_progress, 0);
  assert.equal(b2.store.kpi({ days: 60 }).departments.find((d) => d.department === 'hr').in_progress, 1);
  void t;
});

test('SSE phát log, usage, roster', async () => {
  const { b } = await started();
  const got = [];
  await new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: b.port, path: '/api/events', headers: { authorization: `Bearer ${b.token}` } }, (res) => {
      res.on('data', (c) => {
        for (const m of String(c).matchAll(/^event: (\w+)$/gm)) got.push(m[1]);
        if (['log', 'usage', 'roster'].every((x) => got.includes(x))) { req.destroy(); ok(); }
      });
      setTimeout(() => {
        b.store.appendLog(logEntry(1));
        b.store.setUsage(usage());
        b.store.upsertAgent({ agent_id: 'hr-2', department: 'hr', display_name: 'HR 2' });
      }, 100);
    });
    req.on('error', (e) => (e.code === 'ECONNRESET' ? ok() : fail(e)));
    req.end();
    setTimeout(() => fail(new Error('quá giờ chờ SSE')), 5000);
  });
  await b.stop();
});
