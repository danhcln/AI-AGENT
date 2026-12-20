// Kiểm thử P4 của orchestrator (interfaces.md §6.5): việc trực tiếp, ưu tiên, model nhân viên, hủy, nhật ký, hạn mức, thời điểm, bộ nhớ.
// Backend thật + các hàm store của §6.2 giả lập tối thiểu (khi backend P4 gộp vào main, hàm thật được dùng thay).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../../backend/index.mjs';
import { mapHook } from '../../integration/hook-mapper.mjs';
import { createOrchestrator } from '../index.mjs';
import { eventToEntries, redact } from '../logs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const FAKE = join(here, 'fake-claude.mjs');
const bases = [];
const open = [];
after(async () => {
  for (const c of open) await c.close();
  for (const b of bases) rmSync(b, { recursive: true, force: true });
});

const TOKEN64 = 'a1'.repeat(32);

async function setup(scenario, config = {}, roster = null) {
  const base = mkdtempSync(join(tmpdir(), 'orch-p4-'));
  bases.push(base);
  const root = join(base, 'root');
  cpSync(join(repo, 'company'), join(root, 'company'), { recursive: true });
  mkdirSync(join(root, 'office'), { recursive: true });
  const backend = await createBackend({ root, dataDir: join(root, 'data'), officeDir: join(root, 'office'), port: 0, mapHook });
  await backend.start();
  const scenarioFile = join(base, 'scenario.json');
  const logFile = join(base, 'calls.jsonl');
  writeFileSync(scenarioFile, JSON.stringify(scenario));
  process.env.FAKE_CLAUDE_SCENARIO = scenarioFile;
  process.env.FAKE_CLAUDE_LOG = logFile;
  const logs = [];
  const usages = [];
  const p4 = { logs, usages, roster };
  const store = {
    ...backend.store,
    appendLog: (e) => { logs.push(e); },
    setUsage: (u) => { usages.push(u); },
    getRoster: () => p4.roster ?? backend.store.getRoster(),
  };
  const orch = createOrchestrator({
    root, store, bus: backend.bus, token: backend.agentToken ?? backend.token, port: backend.port,
    config: { claudeBin: [process.execPath, FAKE], logger: { log() {}, error() {} }, keepEnv: ['FAKE_CLAUDE_SCENARIO', 'FAKE_CLAUDE_LOG'], ...config },
  });
  const calls = () => (existsSync(logFile) ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const ctx = { root, backend, store, orch, calls, p4, logs, usages };
  ctx.close = async () => { await orch.stop(); await backend.stop(); };
  open.push(ctx);
  return ctx;
}

async function waitFor(fn, ms = 10_000, what = 'điều kiện') {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Hết giờ chờ ${what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

// Giống createDirectTask của backend P4: goal `direct` đang chạy + một việc `queued`.
function direct(s, { department = 'engineering', agent = department, title = 'Việc trực tiếp', priority = 'normal', goal = null } = {}) {
  const g = goal ?? s.store.updateGoal(s.store.createGoal(title).id, { status: 'running', source: 'direct' });
  const t = s.store.createTask({ goal_id: g.id, title, brief: 'làm', department, agent, depends_on: [], done_when: 'có file a.md', source: 'direct', priority });
  return { g, t };
}
const PASS = { result: { verdict: 'pass', notes: 'đạt' } };

test('việc trực tiếp: không gọi CEO, chạy + QA, goal done, có started_at/finished_at, bộ nhớ đúng định dạng', async () => {
  const s = await setup({
    engineering: [{ result: 'Đã viết a.md', writeFiles: { 'a.md': 'x' } }],
    qa: [PASS],
  });
  await s.orch.start();
  const { g, t } = direct(s, { title: 'Viết a' });
  await waitFor(() => s.store.getGoal(g.id).status === 'done', 15_000, 'goal direct done');
  assert.equal(s.calls().filter((c) => c.agent === 'ceo').length, 0);
  const n = s.store.getTask(t.id);
  assert.equal(n.status, 'done');
  assert.ok(n.started_at && n.finished_at && n.finished_at >= n.started_at);
  assert.match(s.store.getMemory('engineering'), new RegExp(`^\\d{4}-\\d{2}-\\d{2} ${t.id}: Viết a → đạt QA; sản phẩm: a\\.md$`, 'm'));
  assert.ok(!/Đã viết a/.test(s.store.getMemory('engineering')), 'ghi nhớ không chứa văn bản của agent (F-20)');
  await s.close();
});

test('ưu tiên: high trước normal trước low, cùng mức thì cũ trước', async () => {
  const s = await setup({ engineering: [{ result: 'ok' }], qa: [PASS] });
  const g = s.store.updateGoal(s.store.createGoal('nhiều việc').id, { status: 'running', source: 'direct' });
  const mk = (title, priority) => direct(s, { goal: g, title, priority }).t.id;
  const low = mk('thấp', 'low');
  const n1 = mk('thường 1', 'normal');
  const high = mk('cao', 'high');
  const n2 = mk('thường 2', 'normal');
  await s.orch.start();
  await waitFor(() => s.store.getGoal(g.id).status === 'done', 30_000, 'goal xong');
  const order = s.calls().filter((c) => c.agent === 'engineering').map((c) => c.task_id);
  assert.deepEqual(order, [high, n1, n2, low]);
  await s.close();
});

test('nhân viên: model của roster ghi đè model phòng; agent enabled:false không nhận việc mới', async () => {
  const roster = { company: 'x', agents: [
    { agent_id: 'engineering', department: 'engineering', display_name: 'Eng', desk: 0, model: 'opus' },
    { agent_id: 'rnd', department: 'rnd', display_name: 'R&D', desk: 1, enabled: false },
  ] };
  const s = await setup({ engineering: [{ result: 'ok' }], rnd: [{ result: 'ok' }], qa: [PASS] }, {}, roster);
  const e = direct(s, { department: 'engineering' });
  const r = direct(s, { department: 'rnd' });
  await s.orch.start();
  await waitFor(() => s.store.getTask(e.t.id).status === 'done', 15_000, 'engineering done');
  const call = s.calls().find((c) => c.agent === 'engineering');
  assert.equal(call.args[call.args.indexOf('--model') + 1], 'opus');
  await new Promise((res) => setTimeout(res, 300));
  // F-21: phòng không có trưởng phòng đang làm thì blocked.
  assert.equal(s.store.getTask(r.t.id).status, 'blocked');
  assert.equal(s.store.getTask(r.t.id).error, 'Phòng không có nhân sự đang làm');
  assert.equal(s.calls().filter((c) => c.agent === 'rnd').length, 0);
  // Cho đi làm lại: tiến trình chạy tiếp
  s.p4.roster = { ...roster, agents: [roster.agents[0], { ...roster.agents[1], enabled: true }] };
  s.store.updateTask(r.t.id, { status: 'queued' });
  await waitFor(() => s.store.getTask(r.t.id).status === 'done', 15_000, 'rnd done');
  await s.close();
});

test('hủy việc đang chạy: dừng tiến trình, không QA, có finished_at', async () => {
  const s = await setup({ engineering: [{ hang: true }], qa: [PASS] });
  const { t, g } = direct(s);
  const evs = [];
  s.backend.bus.subscribe((e) => evs.push({ type: e.type, ...e.payload }));
  await s.orch.start();
  const call = await waitFor(() => s.calls().find((c) => c.agent === 'engineering'), 10_000, 'worker chạy');
  await waitFor(() => s.store.getTask(t.id).status === 'running');
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  assert.ok(alive(call.pid));
  s.store.updateTask(t.id, { status: 'cancelled' });
  await waitFor(() => !alive(call.pid), 10_000, 'tiến trình dừng');
  await waitFor(() => s.store.getTask(t.id).finished_at, 5_000, 'finished_at');
  await new Promise((res) => setTimeout(res, 300));
  assert.equal(s.store.getTask(t.id).status, 'cancelled');
  assert.equal(s.calls().filter((c) => c.agent === 'qa').length, 0);
  // Agent không kẹt "Đang làm"; goal chỉ có việc bị hủy thì cancelled, không báo error.
  await waitFor(() => s.store.getGoal(g.id).status === 'cancelled', 5_000, 'goal cancelled');
  const idle = evs.filter((e) => e.agent_id === t.agent && e.status === 'idle' && e.detail === 'Việc đã bị Chủ tịch hủy');
  assert.ok(idle.length >= 1);
  assert.equal(evs.filter((e) => e.type === 'status' && e.status === 'error').length, 0);
  assert.equal(s.store.getGoal(g.id).error ?? null, null);
  await s.close();
});

test('F-21: việc của agent nghỉ chuyển cho trưởng phòng và ghi LogEntry system', async () => {
  const roster = { company: 'x', agents: [
    { agent_id: 'rnd', department: 'rnd', display_name: 'R&D', desk: 0, role: 'lead', enabled: true },
    { agent_id: 'rnd-2', department: 'rnd', display_name: 'R&D 2', desk: 1, role: 'staff', enabled: false },
  ] };
  const s = await setup({ rnd: [{ result: 'ok' }], qa: [PASS] }, {}, roster);
  const { t } = direct(s, { department: 'rnd', agent: 'rnd-2' });
  await s.orch.start();
  await waitFor(() => s.store.getTask(t.id).status === 'done', 15_000, 'rnd done');
  assert.equal(s.store.getTask(t.id).agent, 'rnd');
  assert.ok(s.logs.some((l) => l.kind === 'system' && l.task_id === t.id && /rnd-2/.test(l.text)));
  await s.close();
});

test('F-19: hủy việc đang ở qa_review thì dừng QA, kết quả QA không được ghi, việc giữ cancelled', async () => {
  const s = await setup({ engineering: [{ result: 'ok', writeFiles: { 'a.md': 'x' } }], qa: [{ hang: true }] });
  const { t } = direct(s);
  await s.orch.start();
  const call = await waitFor(() => s.calls().find((c) => c.agent === 'qa'), 10_000, 'QA chạy');
  await waitFor(() => s.store.getTask(t.id).status === 'qa_review');
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  s.store.updateTask(t.id, { status: 'cancelled' });
  await waitFor(() => !alive(call.pid), 10_000, 'QA dừng');
  await new Promise((res) => setTimeout(res, 300));
  const n = s.store.getTask(t.id);
  assert.equal(n.status, 'cancelled');
  assert.equal(n.qa?.verdict ?? null, null);
  await s.close();
});

test('thử lại việc failed của goal đã kết thúc: goal mở lại và việc chạy tiếp', async () => {
  const s = await setup({ engineering: [{ result: 'lỗi', isError: true }, { result: 'ok' }], qa: [PASS] });
  const { g, t } = direct(s);
  await s.orch.start();
  await waitFor(() => s.store.getGoal(g.id).status === 'failed', 15_000, 'goal failed');
  assert.ok(s.store.getTask(t.id).finished_at);
  s.store.updateTask(t.id, { status: 'queued', error: null });
  await waitFor(() => s.store.getGoal(g.id).status === 'done', 15_000, 'goal done sau thử lại');
  assert.equal(s.store.getTask(t.id).finished_at != null, true);
  await s.close();
});

test('nhật ký + hạn mức: LogEntry hợp lệ, che token và đường dẫn data/, Usage cộng token và rate_limit', async () => {
  const s = await setup({
    engineering: [{
      result: `Xong. token ${TOKEN64} file C:\\x\\data\\token`, writeFiles: { 'a.md': 'x' },
      toolName: 'Bash', toolInput: { command: `cat data/token ${TOKEN64}` }, toolError: 'lỗi đọc',
      usage: { input_tokens: 100, output_tokens: 40, cache_read_input_tokens: 7 },
      rateEvent: { status: 'allowed', resetsAt: 1900000000, rateLimitType: 'five_hour' },
    }],
    qa: [{ ...PASS, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0 } }],
  });
  await s.orch.start();
  const { g, t } = direct(s);
  await waitFor(() => s.store.getGoal(g.id).status === 'done', 15_000, 'goal done');
  const mine = s.logs.filter((l) => l.task_id === t.id && l.agent_id === 'engineering');
  const kinds = new Set(mine.map((l) => l.kind));
  for (const k of ['start', 'tool', 'tool_result', 'text', 'result']) assert.ok(kinds.has(k), `thiếu kind ${k}`);
  for (const l of s.logs) {
    assert.equal(l.v, 1);
    assert.ok(l.text.length <= 500);
    assert.doesNotMatch(JSON.stringify(l), new RegExp(TOKEN64));
    assert.doesNotMatch(l.text, /data[\\/]/i);
    assert.match(l.agent_id, /^[a-z][a-z0-9-]*$/);
    assert.equal(Number.isNaN(Date.parse(l.ts)), false);
  }
  assert.ok(s.logs.some((l) => l.kind === 'tool' && /^Bash: cat /.test(l.text)));
  const last = s.usages.at(-1);
  assert.deepEqual(last.tokens_today, { input: 110, output: 45, cache_read: 7 });
  assert.equal(last.max_runs_per_day, 40);
  assert.equal(last.runs_today, 2);
  assert.equal(last.by_agent.engineering, 1);
  assert.equal(last.by_agent.qa, 1);
  assert.deepEqual(last.rate_limit, { status: 'allowed', type: 'five_hour', resets_at: new Date(1900000000 * 1000).toISOString() });
  await s.close();
});

test('logs.mjs: che token/đường dẫn data, cắt 500, bỏ qua tool_result không lỗi', () => {
  assert.equal(redact(`a ${TOKEN64} b`), 'a [đã che] b');
  assert.doesNotMatch(redact('đọc E:\\AI_AGENT\\data\\token và ./data/tasks.json'), /data[\\/]/);
  const ctx = { agent_id: 'ceo', task_id: null, session_id: 's' };
  const long = 'x'.repeat(2000);
  const [e] = eventToEntries({ type: 'assistant', message: { content: [{ type: 'text', text: long }] } }, ctx);
  assert.equal(e.text.length, 500);
  assert.deepEqual(eventToEntries({ type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } }, ctx), []);
  const [t] = eventToEntries({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'a.md', content: 'BÍ MẬT' } }] } }, ctx);
  assert.equal(t.text, 'Write: a.md');
});
