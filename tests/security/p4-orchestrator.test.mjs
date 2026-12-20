// Rà bảo mật phần orchestrator P4 (contracts/interfaces.md §6.5): việc trực tiếp không lách guard hay QA,
// ưu tiên high không bỏ qua phụ thuộc, hủy qua Kanban, nhật ký che token và đường dẫn data/.
// Backend thật (store P4 thật) + `claude` giả lập của orchestrator/test. Không gọi Claude thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../../backend/index.mjs';
import { mapHook } from '../../integration/hook-mapper.mjs';
import { createOrchestrator } from '../../orchestrator/index.mjs';
import { redact, toolSummary, eventToEntries } from '../../orchestrator/logs.mjs';
import { raw } from './helpers.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FAKE = join(REPO, 'orchestrator', 'test', 'fake-claude.mjs');
const bases = [];
const open = [];
after(async () => {
  for (const c of open) await c.close();
  for (const d of bases) rmSync(d, { recursive: true, force: true });
});

// scenario(backend) -> kịch bản cho fake-claude (biết agentToken để thử che token).
async function setup(scenario) {
  const base = mkdtempSync(join(tmpdir(), 'qa-p4-orch-'));
  bases.push(base);
  const root = join(base, 'root');
  cpSync(join(REPO, 'company'), join(root, 'company'), { recursive: true });
  mkdirSync(join(root, 'office'), { recursive: true });
  const b = await createBackend({ root, dataDir: join(root, 'data'), officeDir: join(root, 'office'), port: 0, mapHook });
  await b.start();
  const scenarioFile = join(base, 'scenario.json');
  const logFile = join(base, 'calls.jsonl');
  writeFileSync(scenarioFile, JSON.stringify(typeof scenario === 'function' ? scenario(b) : scenario));
  process.env.FAKE_CLAUDE_SCENARIO = scenarioFile;
  process.env.FAKE_CLAUDE_LOG = logFile;
  const orch = createOrchestrator({
    root, store: b.store, bus: b.bus, token: b.agentToken, port: b.port,
    config: { claudeBin: [process.execPath, FAKE], logger: { log() {}, error() {} }, keepEnv: ['FAKE_CLAUDE_SCENARIO', 'FAKE_CLAUDE_LOG'] },
  });
  const calls = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const ctx = { b, orch, calls, root, async close() { await orch.stop(); await b.stop(); } };
  open.push(ctx);
  return ctx;
}

async function waitFor(fn, ms = 15_000, what = 'điều kiện') {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Hết giờ chờ ${what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
const PASS = { result: { verdict: 'pass', notes: 'đạt' } };
const FAIL = { result: { verdict: 'fail', notes: 'thiếu a.md' } };
const HEX = 'c0ffee'.repeat(10) + 'beef'; // 64 ký tự hex

test('nhật ký: che token 64 hex và đường dẫn data/ ở các dạng thường gặp', () => {
  for (const s of [`Bearer ${HEX}`, `token=${HEX}`, `"${HEX}"`, `${HEX.toUpperCase()}`, `x:${HEX}.`, `COMPANY_TOKEN='${HEX}'`]) {
    assert.ok(!redact(s).toLowerCase().includes(HEX.slice(0, 16)), s);
  }
  for (const s of ['E:\\AI_AGENT\\data\\token', 'cat ./data/token', 'type "E:\\AI_AGENT\\DATA\\token"', '../../data/memory/ceo.md', 'data/guard-seen/x']) {
    assert.ok(!/data[\\/]/i.test(redact(s)), `${s} -> ${redact(s)}`);
  }
  // Không ghi nội dung file của Write/Edit.
  const ev = { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'a.md', content: 'BÍ MẬT' } }] } };
  const [e] = eventToEntries(ev, { agent_id: 'engineering', task_id: 'T-1' });
  assert.ok(!e.text.includes('BÍ MẬT'));
});

test('F-15 (todo): nhật ký lộ một phần token khi lệnh bị cắt 120 ký tự trước khi che, hoặc token dính chữ/gạch dưới', { todo: 'F-15 chưa sửa' }, () => {
  const cmd = `curl -s -X POST http://127.0.0.1:4317/api/approvals/A-20261220-001/decision -H "authorization: Bearer ${HEX}"`;
  const s = toolSummary('Bash', { command: cmd });
  assert.ok(!/[0-9a-f]{16,}/i.test(s), `lộ ${s.match(/[0-9a-f]{16,}/i)?.[0].length} ký tự đầu của token: ${s}`);
  for (const t of [`TOKEN_${HEX}`, `Bearer${HEX}`, `${HEX}_x`, `${HEX}0`]) {
    assert.ok(!redact(t).toLowerCase().includes(HEX.slice(0, 16)), `không che: ${t}`);
  }
});

test('việc trực tiếp (POST /api/tasks): chạy với COMPANY_TASK_ID (guard có phạm vi), vẫn qua QA, QA trượt thì làm lại; nhật ký và ghi nhớ không có token', async () => {
  const s = await setup((b) => ({
    engineering: [
      { result: `Đã viết a.md; token ${b.agentToken}; xem E:\\AI_AGENT\\data\\token`, writeFiles: { 'a.md': 'x' } },
      { result: 'Đã sửa a.md', writeFiles: { 'a.md': 'y' } },
    ],
    qa: [FAIL, PASS],
  }));
  await s.orch.start();
  const r = await raw(s.b, { method: 'POST', path: '/api/tasks', body: { department: 'engineering', title: 'Viết a.md', done_when: 'có a.md', priority: 'high' } });
  assert.equal(r.status, 201, r.text);
  const id = r.json.id;
  await waitFor(() => s.b.store.getTask(id).status === 'done', 30_000, 'việc trực tiếp done');
  const calls = s.calls();
  assert.equal(calls.filter((c) => c.agent === 'ceo').length, 0, 'không gọi CEO');
  const workers = calls.filter((c) => c.agent === 'engineering');
  assert.equal(workers.length, 2, 'QA trượt lần 1 nên làm lại');
  for (const w of workers) {
    assert.equal(w.task_id, id, 'COMPANY_TASK_ID là mã việc: guard giới hạn ghi trong workspace của việc');
    assert.ok(w.company_root, 'có COMPANY_ROOT cho guard');
    assert.ok(!w.args.includes('--dangerously-skip-permissions') && !w.args.includes('--bare'));
  }
  assert.equal(calls.filter((c) => c.agent === 'qa').length, 2, 'QA chấm cả hai lần');
  const t = s.b.store.getTask(id);
  assert.equal(t.qa.verdict, 'pass');
  assert.equal(s.b.store.getGoal(t.goal_id).status, 'done');
  const logs = JSON.stringify(s.b.store.listLogs({ limit: 5000 }));
  assert.ok(logs.length > 2);
  assert.ok(!logs.includes(s.b.agentToken) && !logs.includes(s.b.token), 'nhật ký không có token');
  assert.ok(!/data\\\\token|data\/token/i.test(logs), 'nhật ký không có đường dẫn data/');
  const mem = s.b.store.getMemory('engineering');
  assert.ok(!mem.includes(s.b.agentToken), 'ghi nhớ không có token');
  await s.close();
});

test('ưu tiên high không bỏ qua phụ thuộc; hủy qua Kanban thì việc không chạy', async () => {
  const s = await setup({ engineering: [{ result: 'ok', delayMs: 200 }], qa: [PASS] });
  const { store } = s.b;
  const g = store.updateGoal(store.createGoal('phụ thuộc').id, { status: 'running' });
  const mk = (title, priority, depends_on = []) => store.createTask({ goal_id: g.id, title, brief: 'b', department: 'engineering',
    agent: 'engineering', depends_on, done_when: 'y', source: 'plan', priority });
  const t1 = mk('nền', 'low');
  const t2 = mk('cao nhưng phụ thuộc', 'high', [t1.id]);
  const t3 = mk('bị hủy', 'high');
  const c = await raw(s.b, { method: 'PATCH', path: `/api/tasks/${t3.id}`, body: { status: 'cancelled' } });
  assert.equal(c.status, 200);
  // Không đổi được phụ thuộc qua Kanban.
  assert.equal((await raw(s.b, { method: 'PATCH', path: `/api/tasks/${t2.id}`, body: { depends_on: [] } })).status, 400);
  await s.orch.start();
  await waitFor(() => store.getTask(t2.id).status === 'done', 30_000, 't2 done');
  const order = s.calls().filter((c2) => c2.agent === 'engineering').map((c2) => c2.task_id);
  assert.deepEqual(order, [t1.id, t2.id], 'việc high chờ việc low mà nó phụ thuộc; việc đã hủy không chạy');
  assert.ok(store.getTask(t2.id).started_at >= store.getTask(t1.id).finished_at);
  assert.equal(store.getTask(t3.id).status, 'cancelled');
  await s.close();
});
