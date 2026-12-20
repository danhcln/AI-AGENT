import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createBackend } from '../index.mjs';
import { pushTarget } from '../server.mjs';
import { fingerprint } from '../../contracts/index.mjs';
import { mapHook as realMapHook } from '../../integration/hook-mapper.mjs';

function setup() {
  const base = mkdtempSync(join(tmpdir(), 'backend-test-'));
  const root = join(base, 'root');
  const officeDir = join(root, 'office');
  mkdirSync(officeDir, { recursive: true });
  writeFileSync(join(officeDir, 'index.html'), '<h1>Văn phòng</h1>');
  writeFileSync(join(root, 'secret.txt'), 'bí mật');
  return { base, root, officeDir, dataDir: join(root, 'data') };
}
const open = (s, extra = {}) => createBackend({ root: s.root, dataDir: s.dataDir, officeDir: s.officeDir, port: 0, ...extra });

function http(b, { method = 'GET', path = '/', headers = {}, body, token = true } = {}) {
  return new Promise((ok, fail) => {
    const h = { ...headers };
    if (token) h.authorization = `Bearer ${b.token}`;
    let data;
    if (body !== undefined) { data = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const req = request({ host: '127.0.0.1', port: b.port, method, path, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* không phải JSON */ }
        ok({ status: res.statusCode, text, json });
      });
    });
    req.on('error', fail);
    req.end(data);
  });
}

test('CRUD goal/task, kiểm schema', async () => {
  const s = setup();
  const b = await open(s);
  const g = b.store.createGoal('Lập đề xuất chatbot');
  assert.match(g.id, /^G-\d{8}-01$/);
  assert.equal(g.status, 'new');
  assert.throws(() => b.store.createGoal('   '), /không hợp lệ/);
  const t = b.store.createTask({ goal_id: g.id, title: 'Khảo sát', department: 'sales', agent: 'sales', done_when: 'Có file' });
  assert.match(t.id, /^T-\d{8}-001$/);
  assert.equal(t.status, 'queued');
  assert.equal(b.store.listTasks({ goal_id: g.id }).length, 1);
  assert.equal(b.store.listTasks({ status: 'done' }).length, 0);
  const t2 = b.store.updateTask(t.id, { status: 'running', attempts: 1 });
  assert.equal(t2.status, 'running');
  assert.throws(() => b.store.updateTask(t.id, { status: 'bậy' }), /không hợp lệ/);
  assert.throws(() => b.store.updateTask(t.id, { id: 'T-20000101-999' }), /Không được đổi/);
  assert.throws(() => b.store.getTask('T-x'), /Không có/);
  assert.equal(b.store.updateGoal(g.id, { status: 'running' }).status, 'running');
  assert.throws(() => b.store.createTask({ goal_id: 'G-20000101-01', title: 'x', department: 'a', agent: 'a', done_when: 'x' }), /Không có/);
});

test('ghi rồi khởi động lại không mất dữ liệu, token giữ nguyên', async () => {
  const s = setup();
  const b1 = await open(s);
  const g = b1.store.createGoal('Mục tiêu A');
  const t = b1.store.createTask({ goal_id: g.id, title: 'Việc', department: 'sales', agent: 'sales', done_when: 'xong' });
  const a = b1.store.createApproval({ task_id: t.id, agent_id: 'sales', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'git push' }, reason: 'r' });
  b1.store.registerSession('s1', { agent_id: 'sales', department: 'sales', task_id: t.id });
  b1.store.appendMemory('sales', 'ghi chú 1');
  await b1.stop();
  const b2 = await open(s);
  assert.equal(b2.token, b1.token);
  assert.match(b2.token, /^[0-9a-f]{64}$/);
  assert.equal(b2.store.listGoals()[0].text, 'Mục tiêu A');
  assert.equal(b2.store.getTask(t.id).approval_ids[0], a.id);
  assert.equal(b2.store.getApproval(a.id).status, 'pending');
  assert.equal(b2.store.lookupSession('s1').agent_id, 'sales');
  assert.equal(b2.store.lookupSession('khong-co'), null);
  assert.match(b2.store.getMemory('sales'), /ghi chú 1/);
  // ID tiếp tục tăng sau khi khởi động lại
  assert.match(b2.store.createGoal('B').id, /-02$/);
  const log = readFileSync(join(s.dataDir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(log.some((e) => e.type === 'approval'));
  assert.ok(log.some((e) => e.type === 'goal'));
});

test('approval: pending → approve → consume đúng một lần, fingerprint khác thì không', async () => {
  const s = setup();
  const b = await open(s);
  const input = { command: 'git push origin main' };
  const fp = fingerprint('Bash', input);
  const a = b.store.createApproval({ agent_id: 'engineering', session_id: 's1', tool_name: 'Bash', tool_input: input, reason: 'đẩy mã' });
  assert.equal(a.status, 'pending');
  assert.equal(a.action.fingerprint, fp);
  assert.equal(a.action.summary, 'git push origin main');
  // trùng fingerprint đang pending → cái cũ
  assert.equal(b.store.createApproval({ agent_id: 'engineering', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'git  push origin main' } }).id, a.id);
  assert.equal(b.store.consumeApproval({ session_id: 's1', fingerprint: fp }), null); // chưa duyệt
  b.store.decideApproval(a.id, 'approve', 'chu-tich');
  assert.throws(() => b.store.decideApproval(a.id, 'reject'), /đã ở trạng thái/);
  assert.equal(b.store.consumeApproval({ session_id: 's1', fingerprint: fingerprint('Bash', { command: 'rm -rf x' }) }), null);
  assert.equal(b.store.consumeApproval({ session_id: 'khac', fingerprint: fp }), null);
  const used = b.store.consumeApproval({ session_id: 's1', fingerprint: fp });
  assert.equal(used.status, 'consumed');
  assert.ok(used.consumed_at);
  assert.equal(b.store.consumeApproval({ session_id: 's1', fingerprint: fp }), null); // một lần
  const r = b.store.createApproval({ agent_id: 'engineering', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'deploy' } });
  assert.equal(b.store.decideApproval(r.id, 'reject').status, 'rejected');
  assert.equal(b.store.consumeApproval({ session_id: 's1', fingerprint: r.action.fingerprint }), null);
});

test('HTTP: guard/check qua API, duyệt một lần', async () => {
  const s = setup();
  const b = await open(s);
  await b.start();
  b.store.registerSession('s1', { agent_id: 'engineering', department: 'engineering', task_id: null });
  const check = { session_id: 's1', tool_name: 'Bash', tool_input: { command: 'git push' }, reason: 'đẩy' };
  const r1 = await http(b, { method: 'POST', path: '/api/guard/check', body: check });
  assert.equal(r1.json.decision, 'deny');
  assert.match(r1.json.reason, /Đang chờ Chủ tịch duyệt \(A-/);
  const id = r1.json.approval_id;
  assert.equal((await http(b, { path: '/api/approvals?status=pending' })).json.length, 1);
  const bad = await http(b, { method: 'POST', path: `/api/approvals/${id}/decision`, body: { decision: 'xyz' } });
  assert.equal(bad.status, 400);
  const d = await http(b, { method: 'POST', path: `/api/approvals/${id}/decision`, body: { decision: 'approve' } });
  assert.equal(d.json.status, 'approved');
  assert.equal((await http(b, { method: 'POST', path: `/api/approvals/${id}/decision`, body: { decision: 'approve' } })).status, 409);
  const other = await http(b, { method: 'POST', path: '/api/guard/check', body: { ...check, tool_input: { command: 'git push --force' } } });
  assert.equal(other.json.decision, 'deny'); // hành động khác
  const ok = await http(b, { method: 'POST', path: '/api/guard/check', body: check });
  assert.deepEqual([ok.json.decision, ok.json.approval_id], ['allow', id]);
  assert.equal((await http(b, { method: 'POST', path: '/api/guard/check', body: check })).json.decision, 'deny'); // đã dùng
  assert.equal((await http(b, { method: 'POST', path: '/api/guard/check', body: { tool_name: 'Bash' } })).status, 400);
  await b.stop();
});

test('L5: một việc chỉ hỏi duyệt push một lần; push khác bị trả lại mã cũ, không tạo yêu cầu mới', async () => {
  const s = setup();
  const b = await open(s);
  await b.start();
  const g = b.store.createGoal('Mục tiêu');
  const t = b.store.createTask({ goal_id: g.id, title: 'Push', department: 'engineering', agent: 'engineering', brief: 'b', done_when: 'd' });
  b.store.registerSession('s1', { agent_id: 'engineering', department: 'engineering', task_id: t.id });
  b.store.registerSession('s2', { agent_id: 'engineering', department: 'engineering', task_id: t.id }); // phiên --resume
  const call = (session_id, command) => http(b, { method: 'POST', path: '/api/guard/check',
    body: { session_id, tool_name: 'Bash', tool_input: { command }, reason: 'push' } }).then((r) => r.json);
  const pending = () => b.store.listApprovals({ status: 'pending' });

  const first = await call('s1', 'git add -A && git commit -m x && git push origin main');
  assert.equal(first.decision, 'deny');
  const id = first.approval_id;
  // Đang chờ: lệnh push khác (G-04) không tạo A mới.
  const second = await call('s1', 'git push origin main');
  assert.deepEqual([second.decision, second.approval_id], ['deny', id]);
  assert.match(second.reason, /đang chờ Chủ tịch duyệt/);
  assert.equal(pending().length, 1);
  // Push tới đích khác (tag) là một lần push khác: vẫn hỏi riêng.
  const tag = await call('s1', 'git push origin v1.0');
  assert.notEqual(tag.approval_id, id);
  b.store.decideApproval(tag.approval_id, 'reject');
  // Lệnh không phải push vẫn hỏi duyệt riêng như cũ.
  const rm = await call('s1', 'rm -rf build');
  assert.notEqual(rm.approval_id, id);
  b.store.decideApproval(rm.approval_id, 'reject');
  // Đã duyệt, chưa chạy: push khác bị trả lại, chỉ rõ lệnh đã duyệt; đúng lệnh thì cho chạy.
  b.store.decideApproval(id, 'approve');
  const third = await call('s2', 'git push -u origin main');
  assert.deepEqual([third.decision, third.approval_id], ['deny', id]);
  assert.match(third.reason, /Chạy lại đúng lệnh đó/);
  assert.equal(pending().length, 0);
  const run = await call('s1', 'git add -A && git commit -m x && git push origin main');
  assert.deepEqual([run.decision, run.approval_id], ['allow', id]);
  // Việc khác không bị ảnh hưởng.
  const t2 = b.store.createTask({ goal_id: g.id, title: 'Khác', department: 'engineering', agent: 'engineering', brief: 'b', done_when: 'd' });
  b.store.registerSession('s3', { agent_id: 'engineering', department: 'engineering', task_id: t2.id });
  b.store.registerSession('s4', { agent_id: 'engineering', department: 'engineering', task_id: t.id });
  const p2 = await call('s4', 'git push origin feature');
  assert.equal(p2.decision, 'deny');
  const other = await call('s3', 'git push origin other');
  assert.notEqual(other.approval_id, p2.approval_id);
  assert.equal(pending().length, 2);
  await b.stop();
});

test('pushTarget: remote mặc định origin, bỏ cờ, lấy nhánh đích', () => {
  assert.deepEqual(pushTarget('git push'), { remote: 'origin', refs: [] });
  assert.deepEqual(pushTarget('git add -A && git commit -m "x" && git push -u origin main'), { remote: 'origin', refs: ['main'] });
  assert.deepEqual(pushTarget('git push origin HEAD:refs/heads/feat +dev'), { remote: 'origin', refs: ['feat', 'dev'] });
  assert.deepEqual(pushTarget('git -C . push --tags upstream'), { remote: 'upstream', refs: [] });
  assert.equal(pushTarget('git status'), null);
});

test('HTTP: token, Host, Origin, health, state, goals', async () => {
  const s = setup();
  const b = await open(s);
  await b.start();
  assert.equal((await http(b, { path: '/api/health', token: false })).json.ok, true);
  assert.equal((await http(b, { path: '/api/state', token: false })).status, 401);
  assert.equal((await http(b, { path: '/api/state', headers: { authorization: 'Bearer sai' }, token: false })).status, 401);
  assert.equal((await http(b, { path: `/api/state?token=${b.token}`, token: false })).status, 200);
  assert.equal((await http(b, { path: '/api/health', headers: { host: 'evil.example.com' } })).status, 403);
  assert.equal((await http(b, { path: '/api/health', headers: { host: `127.0.0.1:${b.port + 1}` } })).status, 403);
  assert.equal((await http(b, { path: '/api/health', headers: { host: `localhost:${b.port}` } })).status, 200);
  assert.equal((await http(b, { method: 'POST', path: '/api/goals', body: { text: 'x' }, headers: { origin: 'http://evil.example.com' } })).status, 403);
  assert.equal((await http(b, { method: 'POST', path: '/api/goals', body: { text: 'x' }, headers: { origin: `http://127.0.0.1:${b.port}` } })).status, 201);
  const g = await http(b, { method: 'POST', path: '/api/goals', body: { text: 'Mục tiêu 2' } });
  assert.equal(g.status, 201);
  assert.equal((await http(b, { method: 'POST', path: '/api/goals', body: {} })).status, 400);
  const st = (await http(b, { path: '/api/state' })).json;
  assert.equal(st.goals.length, 2);
  assert.equal(st.roster.agents[0].agent_id, 'ceo'); // roster mặc định
  assert.equal((await http(b, { path: '/api/roster' })).status, 200);
  assert.equal((await http(b, { path: `/api/tasks?goal_id=${g.json.id}` })).json.length, 0);
  assert.equal((await http(b, { path: '/api/khong-co' })).status, 404);
  await b.stop();
});

test('HTTP: tệp tĩnh office/ và chặn ../', async () => {
  const s = setup();
  const b = await open(s);
  await b.start();
  const idx = await http(b, { path: '/', token: false });
  assert.equal(idx.status, 200);
  assert.match(idx.text, /Văn phòng/);
  assert.equal((await http(b, { path: '/index.html', token: false })).status, 200);
  assert.equal((await http(b, { path: '/nope.js', token: false })).status, 404);
  for (const p of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/..%5csecret.txt', '/a/..%2f..%2fsecret.txt', '/%00']) {
    const r = await http(b, { path: p, token: false });
    assert.ok([400, 403, 404].includes(r.status), `${p} → ${r.status}`);
    assert.ok(!r.text.includes('bí mật'), p);
  }
  await b.stop();
});

test('F-02: agentToken chỉ gọi /hook và /api/guard/check, token Chủ tịch gọi mọi route', async () => {
  const b = await open(setup());
  await b.start();
  assert.match(b.agentToken, /^[0-9a-f]{64}$/);
  assert.notEqual(b.agentToken, b.token);
  const ag = (path, method = 'GET', body) => http(b, { method, path, token: false, headers: { authorization: `Bearer ${b.agentToken}` }, body });
  assert.equal((await ag('/api/state')).status, 403);
  assert.equal((await ag('/api/events')).status, 403);
  assert.equal((await ag('/api/goals', 'POST', { text: 'x' })).status, 403);
  assert.equal((await ag('/hook', 'POST', {})).status, 200);
  const g = await ag('/api/guard/check', 'POST', { session_id: 's1', tool_name: 'Bash', tool_input: { command: 'x' } });
  assert.equal(g.json.decision, 'deny');
  assert.equal((await ag(`/api/approvals/${g.json.approval_id}/decision`, 'POST', { decision: 'approve' })).status, 403);
  assert.equal(b.store.getApproval(g.json.approval_id).status, 'pending');
  assert.equal((await http(b, { method: 'POST', path: '/hook', body: {} })).status, 200);
  await b.stop();
  const s2 = setup();
  const b2 = await open(s2);
  assert.notEqual(b2.agentToken, b.agentToken); // đổi mỗi lần khởi động
  assert.ok(!existsSync(join(s2.dataDir, 'agent-token')));
});

test('F-09: session_id rỗng bị từ chối, không dùng chéo phiên', async () => {
  const b = await open(setup());
  await b.start();
  const body = { tool_name: 'Bash', tool_input: { command: 'git push' } };
  assert.equal((await http(b, { method: 'POST', path: '/api/guard/check', body: { ...body, session_id: '' } })).status, 400);
  const a = (await http(b, { method: 'POST', path: '/api/guard/check', body: { ...body, session_id: 'sA' } })).json;
  b.store.decideApproval(a.approval_id, 'approve');
  assert.equal((await http(b, { method: 'POST', path: '/api/guard/check', body: { ...body, session_id: 'sB' } })).json.decision, 'deny');
  assert.equal(b.store.consumeApproval({ session_id: '', fingerprint: a.approval_id && b.store.getApproval(a.approval_id).action.fingerprint }), null);
  assert.equal((await http(b, { method: 'POST', path: '/api/guard/check', body: { ...body, session_id: 'sA' } })).json.decision, 'allow');
  await b.stop();
});

test('F-10, F-11: JSON không phải object trả 400; tệp tĩnh có CSP và Referrer-Policy', async () => {
  const b = await open(setup());
  await b.start();
  for (const body of ['null', '[]', '5']) {
    const r = await new Promise((ok, fail) => {
      const req = request({ host: '127.0.0.1', port: b.port, method: 'POST', path: '/api/goals', headers: { authorization: `Bearer ${b.token}` } }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); });
      req.on('error', fail);
      req.end(body);
    });
    assert.equal(r, 400, body);
  }
  const r = await new Promise((ok, fail) => {
    request({ host: '127.0.0.1', port: b.port, path: '/' }, (res) => { res.resume(); res.on('end', () => ok(res.headers)); }).on('error', fail).end();
  });
  assert.equal(r['referrer-policy'], 'no-referrer');
  assert.match(r['content-security-policy'], /default-src 'self'.*frame-ancestors 'none'/);
  // Trang office dùng <style> và style="" nội tuyến: CSP phải cho phép kiểu nội tuyến nhưng không cho script nội tuyến.
  assert.match(r['content-security-policy'], /style-src 'self' 'unsafe-inline'/);
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(r['content-security-policy']));
  assert.ok(!/default-src[^;]*'unsafe-inline'/.test(r['content-security-policy']));
  await b.stop();
});

test('F-14: tối đa 16 kết nối SSE', async () => {
  const b = await open(setup());
  await b.start();
  const open1 = () => new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: b.port, path: `/api/events?token=${b.token}` }, ok);
    req.on('error', fail);
    req.end();
  });
  const rs = [];
  for (let i = 0; i < 16; i++) rs.push(await open1());
  assert.ok(rs.every((r) => r.statusCode === 200));
  const extra = await open1();
  assert.equal(extra.statusCode, 503);
  extra.resume();
  rs.forEach((r) => r.destroy());
  await b.stop();
});

test('khởi động lại: agent có Approval pending hiện waiting_approval, agent khác idle; mapHook nhận getTask', async () => {
  const s = setup();
  mkdirSync(join(s.root, 'company'), { recursive: true });
  writeFileSync(join(s.root, 'company', 'roster.json'), JSON.stringify({
    company: 'T', agents: [
      { agent_id: 'ceo', department: 'executive', display_name: 'CEO', desk: 0 },
      { agent_id: 'engineering', department: 'engineering', display_name: 'KT', desk: 1 },
    ],
  }));
  const b1 = await open(s);
  b1.store.createApproval({ agent_id: 'engineering', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'git push' } });
  await b1.stop();
  let ctx = null;
  const b2 = await open(s, { mapHook: (p, c) => { ctx = c; return []; } });
  await b2.start();
  const st = b2.bus.latestStatuses();
  assert.equal(st.engineering.status, 'waiting_approval');
  assert.equal(st.ceo.status, 'idle');
  await http(b2, { method: 'POST', path: '/hook', body: { session_id: 'x' } });
  assert.equal(typeof ctx.getTask, 'function');
  assert.equal(typeof ctx.lookupSession, 'function');
  await b2.stop();
});

test('SSE: nhận sự kiện goal/approval/status, gửi lại trạng thái mới nhất', async () => {
  const s = setup();
  const b = await open(s);
  await b.start();
  const ev = { v: 1, ts: new Date().toISOString(), agent_id: 'ceo', department: 'executive', status: 'working', source: 'orchestrator' };
  b.bus.publish('status', ev);
  assert.throws(() => b.bus.publish('status', { ...ev, status: 'bay' }), /không hợp lệ/);
  assert.throws(() => b.bus.publish('khac', {}), /không hợp lệ/);
  const got = [];
  const res = await new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: b.port, path: `/api/events?token=${b.token}` }, ok);
    req.on('error', fail);
    req.end();
  });
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /text\/event-stream/);
  let buf = '';
  const waiting = new Promise((ok) => {
    res.on('data', (c) => {
      buf += c;
      for (const m of buf.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)) got.push([m[1], JSON.parse(m[2])]);
      buf = buf.slice(buf.lastIndexOf('\n\n') + 2);
      if (got.length >= 3) ok();
    });
  });
  b.store.createGoal('qua SSE');
  b.store.createApproval({ agent_id: 'ceo', tool_name: 'Bash', tool_input: { command: 'x' } });
  await waiting;
  assert.deepEqual(got.map((g) => g[0]), ['status', 'goal', 'approval']);
  assert.equal(got[0][1].agent_id, 'ceo');
  assert.equal(got[1][1].text, 'qua SSE');
  res.destroy();
  // không token → 401
  assert.equal((await http(b, { path: '/api/events', token: false })).status, 401);
  await b.stop();
});

test('POST /hook gọi mapHook, luôn trả 200 {}', async () => {
  const s = setup();
  const seen = [];
  const mapHook = (payload, { lookupSession }) => {
    seen.push(lookupSession(payload.session_id));
    if (payload.boom) throw new Error('hỏng');
    return [{ v: 1, ts: new Date().toISOString(), agent_id: 'ceo', department: 'executive', status: 'working', source: 'hook' }];
  };
  const b = await open(s, { mapHook });
  await b.start();
  b.store.registerSession('s9', { agent_id: 'ceo', department: 'executive', task_id: null });
  assert.equal((await http(b, { method: 'POST', path: '/hook', body: { session_id: 's9' }, token: false })).status, 401);
  const r = await http(b, { method: 'POST', path: '/hook', body: { session_id: 's9' } });
  assert.deepEqual([r.status, r.json], [200, {}]);
  assert.equal(seen[0].agent_id, 'ceo');
  assert.equal(b.bus.latestStatuses().ceo.status, 'working');
  assert.equal((await http(b, { method: 'POST', path: '/hook', body: { boom: 1 } })).status, 200);
  await b.stop();
  const b2 = await open(setup()); // không có mapHook
  await b2.start();
  assert.equal((await http(b2, { method: 'POST', path: '/hook', body: {} })).status, 200);
  await b2.stop();
});

test('demo: phát AgentStatusEvent giả theo roster, nguồn demo', async () => {
  const s = setup();
  mkdirSync(join(s.root, 'company'), { recursive: true });
  writeFileSync(join(s.root, 'company', 'roster.json'), JSON.stringify({
    company: 'T', agents: [
      { agent_id: 'ceo', department: 'executive', display_name: 'CEO', desk: 0 },
      { agent_id: 'sales', department: 'sales', display_name: 'KD', desk: 1 },
    ],
  }));
  const b = await open(s, { demo: true, demoIntervalMs: 10 });
  const events = [];
  b.bus.subscribe((e) => events.push(e));
  await b.start();
  await new Promise((r) => setTimeout(r, 120));
  await b.stop();
  const st = events.filter((e) => e.type === 'status');
  assert.ok(st.length >= 3);
  assert.ok(st.every((e) => e.payload.source === 'demo'));
  assert.ok(new Set(st.map((e) => e.payload.agent_id)).size === 2);
  const n = events.length;
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(events.length, n); // dừng sau stop
});

test('memory: giới hạn 8 KB, agent_id sai bị từ chối; roster/departments', async () => {
  const s = setup();
  const b = await open(s);
  assert.throws(() => b.store.getMemory('../x'), /không hợp lệ/);
  assert.throws(() => b.store.appendMemory('A/b', 'x'), /không hợp lệ/);
  for (let i = 0; i < 400; i++) b.store.appendMemory('ceo', `dòng ghi chú số ${i} với tiếng Việt có dấu ăâêôơư`);
  const m = b.store.getMemory('ceo');
  assert.ok(Buffer.byteLength(m) <= 8192);
  assert.ok(m.includes('số 399'));
  assert.ok(!m.includes('số 0 '));
  assert.ok(!m.includes('\uFFFD'));
  assert.deepEqual(b.store.listDepartments(), []);
  assert.throws(() => b.store.getDepartment('nope'), /Không có/);
  mkdirSync(join(s.root, 'company', 'departments'), { recursive: true });
  writeFileSync(join(s.root, 'company', 'departments', 'sales.json'), JSON.stringify({
    id: 'sales', name: 'KD', role: 'r', agent: 'sales', model: 'sonnet', max_turns: 5, max_minutes: 5,
    tools: ['Read'], deny: [], quality_gate: ['x'],
  }));
  assert.equal(b.store.listDepartments().length, 1);
  assert.equal(b.store.getDepartment('sales').model, 'sonnet');
  writeFileSync(join(s.root, 'company', 'departments', 'bad.json'), '{"id":"bad"}');
  assert.throws(() => b.store.listDepartments(), /không hợp lệ/);
});

test('chỉ nghe 127.0.0.1', async () => {
  const s = setup();
  await assert.rejects(() => createBackend({ root: s.root, dataDir: s.dataDir, officeDir: s.officeDir, host: '0.0.0.0', port: 0 }), /127\.0\.0\.1/);
  assert.ok(existsSync(s.base));
  rmSync(s.base, { recursive: true, force: true });
});

test('/hook thật: task waiting_approval thì PostToolUse/Stop muộn không đổi trạng thái bàn', async () => {
  const b = await open(setup(), { mapHook: realMapHook });
  await b.start();
  const g = b.store.createGoal('Mục tiêu');
  const t = b.store.createTask({ goal_id: g.id, title: 'Đẩy mã', department: 'engineering', agent: 'engineering', done_when: 'xong' });
  b.store.registerSession('s-wait', { agent_id: 'engineering', department: 'engineering', task_id: t.id });
  const ev = (status) => ({ v: 1, ts: new Date().toISOString(), agent_id: 'engineering', department: 'engineering', status, task_id: t.id, session_id: 's-wait', source: 'orchestrator' });
  b.store.updateTask(t.id, { status: 'waiting_approval' });
  b.bus.publish('status', ev('waiting_approval'));
  for (const hook_event_name of ['PostToolUse', 'PreToolUse', 'Stop']) {
    const r = await http(b, { method: 'POST', path: '/hook', body: { hook_event_name, session_id: 's-wait', tool_name: 'Bash', tool_input: { command: 'ls' }, cwd: '/x' } });
    assert.equal(r.status, 200);
    assert.equal(b.bus.latestStatuses().engineering.status, 'waiting_approval', hook_event_name);
  }
  // Đối chứng: hết chờ duyệt thì hook đổi được trạng thái
  b.store.updateTask(t.id, { status: 'running' });
  await http(b, { method: 'POST', path: '/hook', body: { hook_event_name: 'PostToolUse', session_id: 's-wait', tool_name: 'Bash', tool_input: { command: 'ls' } } });
  assert.notEqual(b.bus.latestStatuses().engineering.status, 'waiting_approval');
  await b.stop();
});

test('expireApproval: pending/approved -> expired, bền, phát sự kiện; trạng thái cuối thì no-op', async () => {
  const s = setup();
  const b = await open(s);
  const events = [];
  b.bus.subscribe((e) => e.type === 'approval' && events.push(e.payload.status));
  const mk = (cmd) => b.store.createApproval({ agent_id: 'ceo', session_id: 's1', tool_name: 'Bash', tool_input: { command: cmd } });
  const p = mk('a');
  const ap = mk('b');
  b.store.decideApproval(ap.id, 'approve');
  const rj = mk('c');
  b.store.decideApproval(rj.id, 'reject');
  const cs = mk('d');
  b.store.decideApproval(cs.id, 'approve');
  b.store.consumeApproval({ session_id: 's1', fingerprint: cs.action.fingerprint });
  events.length = 0;
  assert.equal(b.store.expireApproval(p.id).status, 'expired');
  assert.equal(b.store.expireApproval(ap.id).status, 'expired');
  assert.deepEqual(events, ['expired', 'expired']);
  // đã ở trạng thái cuối: không đổi, không phát sự kiện
  assert.equal(b.store.expireApproval(p.id).status, 'expired');
  assert.equal(b.store.expireApproval(rj.id).status, 'rejected');
  const used = b.store.expireApproval(cs.id);
  assert.equal(used.status, 'consumed');
  assert.ok(used.consumed_at);
  assert.equal(events.length, 2);
  assert.throws(() => b.store.expireApproval('A-20000101-999'), /Không có/);
  // approval đã hết hạn không dùng được, kể cả đã duyệt trước đó
  assert.equal(b.store.consumeApproval({ session_id: 's1', fingerprint: ap.action.fingerprint }), null);
  assert.throws(() => b.store.decideApproval(p.id, 'approve'), /đã ở trạng thái expired/);
  // bền qua khởi động lại
  await b.stop();
  const b2 = await open(s);
  assert.equal(b2.store.getApproval(p.id).status, 'expired');
  assert.equal(b2.store.getApproval(ap.id).status, 'expired');
  // sau khi hết hạn, cùng hành động tạo Approval mới (không dùng lại cái cũ)
  assert.notEqual(b2.store.createApproval({ agent_id: 'ceo', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'a' } }).id, p.id);
});
