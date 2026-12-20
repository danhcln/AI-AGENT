// Rà bảo mật HTTP của backend: token, Host/Origin, đường dẫn tĩnh, phê duyệt dùng một lần, SSE.
// Bài có `todo` mô tả lỗ hổng còn mở (xem docs/security-review.md); chuyển thành bài thường khi đã sửa.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { startBackend, raw } from './helpers.mjs';

const { b } = await startBackend();
after(() => b.stop());

const PROTECTED = [
  ['GET', '/api/roster'], ['GET', '/api/state'], ['GET', '/api/goals'], ['POST', '/api/goals'],
  ['GET', '/api/tasks'], ['GET', '/api/approvals'], ['POST', '/api/approvals/A-20261220-001/decision'],
  ['POST', '/api/guard/check'], ['GET', '/api/events'], ['POST', '/hook'],
];

test('mọi route API (trừ health) cần token', async () => {
  for (const [method, path] of PROTECTED) {
    const none = await raw(b, { method, path, token: false, body: method === 'POST' ? {} : undefined });
    assert.equal(none.status, 401, `${method} ${path} không token`);
    const wrong = await raw(b, { method, path, token: 'a'.repeat(64), body: method === 'POST' ? {} : undefined });
    assert.equal(wrong.status, 401, `${method} ${path} sai token`);
  }
  assert.equal((await raw(b, { path: '/api/health', token: false })).status, 200);
});

test('token sai độ dài hoặc chỉ là tiền tố không được nhận', async () => {
  for (const t of [b.token.slice(0, 63), `${b.token}0`, b.token.toUpperCase(), ` ${b.token}x`]) {
    assert.equal((await raw(b, { path: '/api/state', token: t })).status, 401);
  }
  assert.equal((await raw(b, { path: `/api/state?token=${b.token.slice(1)}`, token: false })).status, 401);
});

test('Host lạ bị chặn (chống DNS rebinding), kể cả có token', async () => {
  for (const host of ['evil.com', `evil.com:${b.port}`, `127.0.0.1:${b.port + 1}`, `127.0.0.1.nip.io:${b.port}`, `[::1]:${b.port}`, `0.0.0.0:${b.port}`]) {
    const r = await raw(b, { path: '/api/state', host });
    assert.equal(r.status, 403, `host=${host}`);
  }
  assert.equal((await raw(b, { path: '/api/state', host: `localhost:${b.port}` })).status, 200);
});

test('Origin khác máy chủ bị chặn, kể cả "null" và có token', async () => {
  for (const origin of ['http://evil.com', 'null', `https://127.0.0.1:${b.port}`, `http://127.0.0.1:${b.port}.evil.com`]) {
    const r = await raw(b, { method: 'POST', path: '/api/goals', headers: { origin }, body: { text: 'x' } });
    assert.equal(r.status, 403, `origin=${origin}`);
  }
  const same = await raw(b, { path: '/api/state', headers: { origin: `http://127.0.0.1:${b.port}` } });
  assert.equal(same.status, 200);
});

test('tệp tĩnh: không thoát khỏi office/ bằng mọi kiểu mã hóa', async () => {
  const bad = ['/../secret.txt', '/%2e%2e/secret.txt', '/%2E%2E%2Fsecret.txt', '/..%5csecret.txt', '/%5c..%5csecret.txt',
    '/index.html%00.png', '/%252e%252e/secret.txt', '/....//secret.txt', '//..//secret.txt'];
  for (const path of bad) {
    const r = await raw(b, { path, token: false });
    assert.ok([400, 403, 404].includes(r.status), `${path} -> ${r.status}`);
    assert.ok(!r.text.includes('secret'), `${path} lộ nội dung`);
  }
  assert.equal((await raw(b, { path: '/', token: false })).status, 200);
  assert.equal((await raw(b, { method: 'POST', path: '/index.html', token: false })).status, 405);
});

test('phê duyệt: chỉ quyết một lần, chỉ dùng một lần, gắn đúng hành động và phiên', async () => {
  const check = (session_id, command) => raw(b, {
    method: 'POST', path: '/api/guard/check', body: { session_id, tool_name: 'Bash', tool_input: { command } },
  });
  const first = await check('s-1', 'git push origin main');
  assert.equal(first.json.decision, 'deny');
  const id = first.json.approval_id;
  // Gửi lại cùng hành động khi đang chờ: không tạo yêu cầu mới.
  assert.equal((await check('s-1', 'git push origin main')).json.approval_id, id);
  const dec = (decision) => raw(b, { method: 'POST', path: `/api/approvals/${id}/decision`, body: { decision } });
  assert.equal((await dec('approve')).status, 200);
  assert.equal((await dec('reject')).status, 409, 'không đổi được quyết định');
  assert.equal((await dec('approve')).status, 409);
  // Hành động khác hoặc phiên khác không dùng được phê duyệt này.
  assert.equal((await check('s-1', 'git push --force origin main')).json.decision, 'deny');
  assert.equal((await check('s-2', 'git push origin main')).json.decision, 'deny');
  // Đúng phiên, đúng hành động (khác khoảng trắng): cho qua một lần.
  const ok = await check('s-1', '  git   push origin main ');
  assert.equal(ok.json.decision, 'allow');
  assert.equal(ok.json.approval_id, id);
  assert.equal((await check('s-1', 'git push origin main')).json.decision, 'deny', 'không dùng lại được');
});

test('quyết định sai giá trị bị từ chối', async () => {
  const a = await raw(b, { method: 'POST', path: '/api/guard/check', body: { session_id: 's-9', tool_name: 'Bash', tool_input: { command: 'git clean -fd' } } });
  for (const decision of ['APPROVE', 'yes', '', null, ['approve']]) {
    const r = await raw(b, { method: 'POST', path: `/api/approvals/${a.json.approval_id}/decision`, body: { decision } });
    assert.equal(r.status, 400, JSON.stringify(decision));
  }
});

test('thân yêu cầu quá 1 MB bị từ chối', async () => {
  // Máy chủ trả 413 rồi đóng kết nối; tùy thời điểm, máy khách thấy 413 hoặc kết nối bị đóng.
  const r = await raw(b, { method: 'POST', path: '/api/goals', body: JSON.stringify({ text: 'x'.repeat(1024 * 1024 + 10) }) })
    .catch((e) => ({ status: e.code }));
  assert.ok([413, 'ECONNRESET', 'EPIPE'].includes(r.status), String(r.status));
  assert.equal((await raw(b, { path: '/api/health', token: false })).status, 200, 'máy chủ vẫn sống');
});

test('/hook trả 200 {} ngay cả khi payload rác', async () => {
  for (const body of ['{}', '[]', '{"hook_event_name":"PreToolUse","session_id":1}']) {
    const r = await raw(b, { method: 'POST', path: '/hook', body });
    assert.equal(r.status, 200);
  }
});

test('SSE không token không nhận được sự kiện', async () => {
  const r = await raw(b, { path: '/api/events', token: false });
  assert.equal(r.status, 401);
  assert.ok(!r.text.includes('event:'));
});

test('SSE có token nhận sự kiện goal', async () => {
  const got = await new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: b.port, path: `/api/events?token=${b.token}`, headers: { host: `127.0.0.1:${b.port}` } }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { buf += d; if (buf.includes('event: goal')) { req.destroy(); ok(buf); } });
      raw(b, { method: 'POST', path: '/api/goals', body: { text: 'kiểm SSE' } }).catch(fail);
    });
    req.on('error', () => {});
    req.end();
    setTimeout(() => fail(new Error('hết giờ')), 3000).unref();
  });
  assert.match(got, /kiểm SSE/);
});

// ---- Lỗ hổng còn mở ----

test('F-02: token của agent không được tự duyệt phê duyệt của chính nó', { todo: 'F-02 cần token riêng cho Chủ tịch' }, async () => {
  // Agent nhận đúng token này qua COMPANY_TOKEN (orchestrator/index.mjs:125).
  const agentToken = b.token;
  const a = await raw(b, { method: 'POST', path: '/api/guard/check', token: agentToken, body: { session_id: 's-f02', tool_name: 'Bash', tool_input: { command: 'git push' } } });
  const r = await raw(b, { method: 'POST', path: `/api/approvals/${a.json.approval_id}/decision`, token: agentToken, body: { decision: 'approve' } });
  assert.equal(r.status, 403);
});

test('F-09: session_id rỗng không dùng được phê duyệt của phiên khác', { todo: 'F-09' }, async () => {
  const a = await raw(b, { method: 'POST', path: '/api/guard/check', body: { session_id: 's-f09', tool_name: 'Bash', tool_input: { command: 'git push f09' } } });
  await raw(b, { method: 'POST', path: `/api/approvals/${a.json.approval_id}/decision`, body: { decision: 'approve' } });
  const r = await raw(b, { method: 'POST', path: '/api/guard/check', body: { session_id: '', tool_name: 'Bash', tool_input: { command: 'git push f09' } } });
  assert.notEqual(r.json?.decision, 'allow');
});

test('F-10: thân JSON không phải object trả 400, không phải 500', { todo: 'F-10' }, async () => {
  for (const path of ['/api/goals', '/api/guard/check', '/api/approvals/A-1/decision']) {
    const r = await raw(b, { method: 'POST', path, body: 'null' });
    assert.equal(r.status, 400, path);
  }
});

test('F-11: trang có Referrer-Policy no-referrer (token nằm trong URL)', { todo: 'F-11' }, async () => {
  const r = await raw(b, { path: '/', token: false });
  assert.equal(r.headers['referrer-policy'], 'no-referrer');
});
