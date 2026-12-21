// Kiểm thử xem kết quả: /api/results, /api/results/file (chỉ đọc, chỉ token Chủ tịch, khóa trong workspace).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, cpSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createBackend } from '../index.mjs';
import { checkRelPath, MAX_FILE_BYTES } from '../results.mjs';

const REAL_ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function http(b, path, token = 'chairman') {
  return new Promise((ok, fail) => {
    const headers = {};
    if (token === 'chairman') headers.authorization = `Bearer ${b.token}`;
    if (token === 'agent') headers.authorization = `Bearer ${b.agentToken}`;
    const req = request({ host: '127.0.0.1', port: b.port, method: 'GET', path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* không phải JSON */ }
        ok({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', fail);
    req.end();
  });
}

// Symlink trên Windows có thể cần quyền: không tạo được thì bỏ qua phần đó.
function tryLink(target, path, type) {
  try { symlinkSync(target, path, type); return true; } catch { return false; }
}

async function setup() {
  const base = mkdtempSync(join(tmpdir(), 'results-test-'));
  const root = join(base, 'root');
  mkdirSync(join(root, 'office'), { recursive: true });
  writeFileSync(join(root, 'office', 'index.html'), 'x');
  cpSync(join(REAL_ROOT, 'company'), join(root, 'company'), { recursive: true });
  const b = await createBackend({ root, dataDir: join(root, 'data'), officeDir: join(root, 'office'), port: 0 });
  await b.start();
  const goal = b.store.createGoal('Đề xuất 3 dự án AI');
  const other = b.store.createGoal('Mục tiêu chưa có thư mục');
  const ws = join(root, 'workspace');
  const dir = join(ws, goal.id);
  mkdirSync(join(dir, 'docs'), { recursive: true });
  mkdirSync(join(dir, '.orchestrator'), { recursive: true });
  mkdirSync(join(dir, '.git'), { recursive: true });
  writeFileSync(join(dir, 'bao-cao.md'), '# Báo cáo\n\n- Dự án **A**\n');
  writeFileSync(join(dir, 'docs', 'ghi-chu.txt'), 'ghi chú');
  writeFileSync(join(dir, '.orchestrator', 'T-20261221-001.md'), 'kết quả nội bộ');
  writeFileSync(join(dir, '.git', 'config'), '[core]');
  writeFileSync(join(dir, '.env.md'), 'SECRET=1');
  writeFileSync(join(dir, 'api-token.txt'), 'abc');
  writeFileSync(join(dir, 'anh.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1]));
  writeFileSync(join(dir, 'nhi-phan.md'), Buffer.from([0x41, 0, 0x42]));
  writeFileSync(join(dir, 'latin1.txt'), Buffer.from([0xe9, 0xe8]));
  writeFileSync(join(dir, 'lon.md'), 'x'.repeat(MAX_FILE_BYTES + 1));
  writeFileSync(join(root, 'bi-mat.md'), 'ngoài workspace');
  return { b, root, ws, dir, goal, other };
}

const file = (g, p) => `/api/results/file?goal_id=${encodeURIComponent(g)}&path=${encodeURIComponent(p)}`;

test('GET /api/results: liệt kê mục tiêu, việc và file; bỏ thư mục ẩn', async () => {
  const s = await setup();
  try {
    const r = await http(s.b, '/api/results');
    assert.equal(r.status, 200);
    assert.equal(r.headers['cache-control'], 'no-store');
    const g = r.json.goals.find((x) => x.goal_id === s.goal.id);
    const paths = g.files.map((f) => f.path);
    assert.ok(paths.includes('bao-cao.md') && paths.includes('docs/ghi-chu.txt'));
    assert.ok(!paths.some((p) => p.startsWith('.')), 'không lộ .orchestrator, .git, .env');
    assert.equal(g.files.find((f) => f.path === 'bao-cao.md').viewable, true);
    assert.equal(g.files.find((f) => f.path === 'anh.png').viewable, false);
    assert.equal(g.files.find((f) => f.path === 'api-token.txt').viewable, false);
    assert.equal(g.files.find((f) => f.path === 'lon.md').viewable, false);
    const o = r.json.goals.find((x) => x.goal_id === s.other.id);
    assert.deepEqual(o.files, []);
    assert.ok(!JSON.stringify(r.json).includes(s.b.token), 'không lộ token');
  } finally { await s.b.stop(); }
});

test('GET /api/results/file: đọc file văn bản trong workspace', async () => {
  const s = await setup();
  try {
    const r = await http(s.b, file(s.goal.id, 'bao-cao.md'));
    assert.equal(r.status, 200);
    assert.equal(r.json.text, '# Báo cáo\n\n- Dự án **A**\n');
    assert.equal(r.json.path, 'bao-cao.md');
    assert.equal((await http(s.b, file(s.goal.id, 'docs/ghi-chu.txt'))).json.text, 'ghi chú');
  } finally { await s.b.stop(); }
});

test('kết quả: chỉ token Chủ tịch', async () => {
  const s = await setup();
  try {
    for (const p of ['/api/results', file(s.goal.id, 'bao-cao.md')]) {
      assert.equal((await http(s.b, p, null)).status, 401);
      assert.equal((await http(s.b, p, 'agent')).status, 403);
    }
  } finally { await s.b.stop(); }
});

test('kết quả: chặn path traversal, tuyệt đối, file ẩn, đuôi lạ, quá lớn, nhị phân', async () => {
  const s = await setup();
  try {
    const cases = [
      ['../../data/token', 403], ['../../bi-mat.md', 403], ['..%2F..%2Fbi-mat.md', 403], ['docs/../../x.md', 403],
      ['/etc/passwd.txt', 403], ['C:/Windows/win.ini', 403], ['docs\\..\\..\\bi-mat.md', 403], ['./bao-cao.md', 403],
      ['.orchestrator/T-20261221-001.md', 403], ['.git/config', 403], ['.env.md', 403], ['bao-cao.md.', 403],
      ['bao-cao.md::$DATA', 403], ['docs//ghi-chu.txt', 403], ['bao-cao.md\0.txt', 403],
      ['anh.png', 415], ['api-token.txt', 415], ['khong-duoi', 415], ['nhi-phan.md', 415], ['latin1.txt', 415],
      ['lon.md', 413], ['khong-co.md', 404], ['', 400],
    ];
    for (const [p, want] of cases) {
      const r = await http(s.b, file(s.goal.id, p));
      assert.equal(r.status, want, `path ${JSON.stringify(p)} → ${r.status}`);
      assert.ok(!r.text.includes('ngoài workspace') && !r.text.includes(s.b.token));
    }
    // Thiếu path hoàn toàn
    assert.equal((await http(s.b, `/api/results/file?goal_id=${s.goal.id}`)).status, 400);
    // goal_id sai mẫu, không có trong store, hoặc chưa có thư mục
    for (const [g, want] of [['../data', 400], ['..', 400], ['G-20261221-1', 400], ['G-19990101-99', 404], [s.other.id, 404]]) {
      assert.equal((await http(s.b, file(g, 'bao-cao.md'))).status, want, `goal ${g}`);
    }
  } finally { await s.b.stop(); }
});

test('kết quả: không đi qua symlink/junction ra ngoài workspace', async (t) => {
  const s = await setup();
  try {
    const okFile = tryLink(join(s.root, 'data', 'token'), join(s.dir, 'link.md'), 'file');
    const okDir = tryLink(join(s.root, 'data'), join(s.dir, 'dulieu'), 'junction');
    const okIn = tryLink(join(s.dir, 'bao-cao.md'), join(s.dir, 'trong.md'), 'file');
    if (!okFile && !okDir) { t.skip('máy không cho tạo symlink'); return; }
    if (okFile) assert.equal((await http(s.b, file(s.goal.id, 'link.md'))).status, 403);
    if (okDir) assert.equal((await http(s.b, file(s.goal.id, 'dulieu/events.md'))).status, 403);
    if (okIn) assert.equal((await http(s.b, file(s.goal.id, 'trong.md'))).status, 403, 'kể cả symlink trỏ vào trong');
    const list = (await http(s.b, '/api/results')).json.goals.find((x) => x.goal_id === s.goal.id).files.map((f) => f.path);
    assert.ok(!list.some((p) => p.startsWith('link') || p.startsWith('dulieu') || p === 'trong.md'), 'danh sách bỏ symlink');
    // Thư mục mục tiêu là symlink: coi như chưa có
    const g3 = s.b.store.createGoal('Mục tiêu trỏ ra ngoài');
    if (tryLink(join(s.root, 'data'), join(s.ws, g3.id), 'junction')) {
      assert.equal((await http(s.b, file(g3.id, 'x.md'))).status, 404);
    }
  } finally { await s.b.stop(); }
});

test('checkRelPath: hàm thuần', () => {
  assert.deepEqual(checkRelPath('a/b/c.md'), ['a', 'b', 'c.md']);
  assert.deepEqual(checkRelPath('Báo cáo tháng 12.md'), ['Báo cáo tháng 12.md']);
  for (const bad of ['../a.md', 'a/../../b.md', '/a.md', 'a\\b.md', '.a.md', 'a/.git/b.md', 'c:a.md', 'a/', 'x.exe']) {
    assert.throws(() => checkRelPath(bad), (e) => e.status >= 400, bad);
  }
  assert.throws(() => checkRelPath(123), (e) => e.status === 400);
  assert.throws(() => checkRelPath('a/'.repeat(300) + 'b.md'), (e) => e.status === 400);
});
