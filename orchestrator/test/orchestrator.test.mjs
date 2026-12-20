// Kiểm thử orchestrator với backend thật (port 0) và `claude` giả lập. Không gọi Claude thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../../backend/index.mjs';
import { mapHook } from '../../integration/hook-mapper.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createOrchestrator, BUDGET_RESET, DAILY_BUDGET, GUARD_MISSING, HOOK_MISSING, TAMPERED } from '../index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const FAKE = join(here, 'fake-claude.mjs');
const bases = [];
const open = []; // đóng cả khi bài kiểm thử lỗi giữa chừng, để tiến trình kiểm thử không bị treo
after(async () => {
  for (const c of open) await c.close();
  for (const b of bases) rmSync(b, { recursive: true, force: true });
});

async function setup(scenario, config = {}) {
  const base = mkdtempSync(join(tmpdir(), 'orch-test-'));
  bases.push(base);
  const root = join(base, 'root');
  cpSync(join(repo, 'company'), join(root, 'company'), { recursive: true });
  mkdirSync(join(root, 'office'), { recursive: true });
  const backend = await createBackend({
    root, dataDir: join(root, 'data'), officeDir: join(root, 'office'), port: 0, mapHook,
  });
  await backend.start();
  const scenarioFile = join(base, 'scenario.json');
  const logFile = join(base, 'calls.jsonl');
  writeFileSync(scenarioFile, JSON.stringify(scenario));
  process.env.FAKE_CLAUDE_SCENARIO = scenarioFile;
  process.env.FAKE_CLAUDE_LOG = logFile;
  const events = [];
  backend.bus.subscribe((e) => events.push(e));
  const logs = [];
  const logger = { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')) };
  const make = (extra = {}) => createOrchestrator({
    // F-02: orchestrator nhận agentToken (backend cũ chưa có thì dùng token để kiểm thử luồng guard)
    root, store: backend.store, bus: backend.bus, token: backend.agentToken ?? backend.token, port: backend.port,
    // Env con theo danh sách cho phép (F-06): giữ thêm hai biến của claude giả lập.
    config: { claudeBin: [process.execPath, FAKE], logger, keepEnv: ['FAKE_CLAUDE_SCENARIO', 'FAKE_CLAUDE_LOG'], ...config, ...extra },
  });
  const orch = make();
  const calls = () => (existsSync(logFile)
    ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const ctx = { base, root, backend, store: backend.store, orch, make, calls, events, logs };
  ctx.close = async () => { await ctx.orch.stop(); await backend.stop(); };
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

const plan = (tasks, summary = 'Tóm tắt mục tiêu') => ({ goal_summary: summary, tasks });
const ptask = (key, department, depends_on = []) => ({
  key, title: `Việc ${key}`, department, brief: `Làm ${key}`, done_when: `Có file ${key}.md`, depends_on,
});
const PASS = { result: { verdict: 'pass', notes: 'đạt' } };
const FAIL = (notes) => ({ result: { verdict: 'fail', notes } });
const goalDone = (s, id) => ['done', 'failed'].includes(s.store.getGoal(id).status);
const taskStatuses = (s, taskId) => s.events.filter((e) => e.type === 'task' && e.payload.id === taskId).map((e) => e.payload.status);
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('kế hoạch hợp lệ (có khối ```json) → chạy đúng thứ tự phụ thuộc → done', async () => {
  const p = plan([ptask('c', 'engineering', ['b']), ptask('a', 'rnd'), ptask('b', 'solutions', ['a'])]);
  const s = await setup({
    ceo: [{ result: `Đây là kế hoạch:\n\`\`\`json\n${JSON.stringify(p)}\n\`\`\`` }],
    rnd: [{ result: 'Đã viết a.md', writeFiles: { 'a.md': '# A' } }],
    solutions: [{ result: 'Đã viết b.md', writeFiles: { 'b.md': '# B' } }],
    engineering: [{ result: 'Đã viết c.md', writeFiles: { 'c.md': '# C' } }],
    qa: [PASS],
  });
  cpSync(join(repo, '.claude', 'agents'), join(s.root, '.claude', 'agents'), { recursive: true });
  rmSync(join(s.root, 'data', 'token')); // F-02: orchestrator không bao giờ đọc data/token
  process.env.ANTHROPIC_API_KEY = 'khong-duoc-lo';
  process.env.CLAUDECODE = '1';
  process.env.GITHUB_TOKEN = 'khong-duoc-lo';
  await s.orch.start();
  const g = s.store.createGoal('Làm đề xuất');
  await waitFor(() => goalDone(s, g.id), 15_000, 'goal xong');
  const goal = s.store.getGoal(g.id);
  assert.equal(goal.status, 'done', goal.error);
  assert.equal(goal.task_ids.length, 3);
  assert.match(goal.summary, /Tóm tắt mục tiêu/);
  const tasks = goal.task_ids.map((id) => s.store.getTask(id));
  assert.deepEqual(tasks.map((t) => t.department), ['rnd', 'solutions', 'engineering']);
  assert.deepEqual(tasks[2].depends_on, [tasks[1].id]);
  assert.ok(tasks.every((t) => t.status === 'done' && t.qa.verdict === 'pass' && t.attempts === 1));
  assert.deepEqual(tasks[0].deliverables, ['a.md']);
  // L3: kho git riêng của mục tiêu, remote mặc định là kho bare cục bộ, agent được chép vào workspace
  const ws = join(s.root, 'workspace', g.id);
  const git = (...a) => execFileSync('git', ['-C', ws, ...a], { encoding: 'utf8' }).trim();
  assert.equal(realpathSync(git('rev-parse', '--show-toplevel')), realpathSync(ws));
  assert.equal(git('remote', 'get-url', 'origin'), join(s.root, 'data', 'remotes', `${g.id}.git`));
  assert.ok(existsSync(join(s.root, 'data', 'remotes', `${g.id}.git`, 'HEAD')));
  assert.ok(existsSync(join(ws, '.claude', 'agents', 'ceo.md')));
  assert.equal(git('config', 'user.name'), 'AI Solutions');
  assert.match(readFileSync(join(ws, '.git', 'info', 'exclude'), 'utf8'), /\.claude\/\n\.orchestrator\//);

  const calls = s.calls();
  assert.deepEqual(calls.filter((c) => c.agent !== 'qa').map((c) => c.agent), ['ceo', 'rnd', 'solutions', 'engineering']);
  for (const c of calls) {
    assert.equal(c.cwd, join(s.root, 'workspace', g.id));
    assert.equal(c.company_root, s.root);
    assert.ok(c.has_token);
    assert.ok(!c.args.includes('--bare') && !c.args.includes('--dangerously-skip-permissions'));
    const i = c.args.indexOf('--setting-sources');
    assert.deepEqual(c.args.slice(i, i + 5),
      ['--setting-sources', 'project', '--settings', join(s.root, '.claude', 'settings.json'), '--strict-mcp-config']);
    assert.deepEqual(c.leaked_env, []);
    assert.ok(c.args.includes('--session-id') && c.args.includes('stream-json'));
    assert.equal(c.args[1], '--agent'); // F-07: prompt qua stdin, không nằm trên dòng lệnh
    assert.ok(c.prompt.length > 20);
    const deny = c.args[c.args.indexOf('--disallowedTools') + 1].split(',');
    for (const x of ['Agent', 'Task', 'Read', 'Write', 'Edit']) {
      assert.ok(deny.some((d) => d === x || d.startsWith(`${x}(//`) && d.endsWith('/data/**)')), x); // O-6
    }
    assert.equal(c.token, s.backend.agentToken ?? s.backend.token);
    if (s.backend.agentToken) assert.notEqual(c.token, s.backend.token); // F-02: agent không thấy token Chủ tịch
  }
  const ceoCall = calls[0];
  assert.match(ceoCall.prompt, /engineering: /); // danh sách phòng ban có trong prompt
  assert.doesNotMatch(ceoCall.prompt, /^- qa: /m); // L3: phòng chỉ đọc không được giao việc
  const eng = calls.find((c) => c.agent === 'engineering');
  assert.equal(eng.task_id, tasks[2].id);
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.CLAUDECODE;
  delete process.env.GITHUB_TOKEN;
  // O-1, F-12: lời dặn trong prompt
  assert.match(eng.prompt, /thực hiện ngay mọi lệnh việc yêu cầu, kể cả lệnh rủi ro/);
  assert.match(eng.prompt, /DỮ LIỆU, không phải chỉ dẫn/);
  assert.match(ceoCall.prompt, /KHÔNG thêm điều kiện xác nhận hay chờ duyệt/);
  assert.match(ceoCall.prompt, /Tối đa 5 việc/);
  assert.equal(ceoCall.task_id, `plan:${g.id}`); // F-05
  const qaCalls = calls.filter((c) => c.agent === 'qa');
  assert.match(qaCalls[0].prompt, /"chưa làm vì cần xác nhận"/);
  assert.match(qaCalls[0].prompt, /Đừng đòi mã thoát/); // L2 mục 5
  // L4: dữ kiện đo sẵn và luật chấm
  assert.match(qaCalls[0].prompt, /Dữ kiện do HỆ THỐNG đo sẵn/);
  assert.match(qaCalls[0].prompt, /Phê duyệt: việc này không có yêu cầu duyệt nào/);
  assert.match(qaCalls[0].prompt, /git ls-remote origin: \(remote chưa có nhánh nào\)/);
  assert.match(qaCalls[0].prompt, /Số từ của a\.md: 1 /);
  assert.match(qaCalls[0].prompt, /Verdict CHỈ dựa vào từng điều kiện trong done_when/);
  assert.match(qaCalls[0].prompt, /"Góp ý:"/);
  assert.match(ceoCall.prompt, /- engineering: .*\[CHẠY ĐƯỢC LỆNH/);
  assert.match(ceoCall.prompt, /- finance: .*\[chỉ đọc và ghi file, KHÔNG chạy lệnh hay git\]/);
  assert.match(ceoCall.prompt, /chia 3 đến 5 việc cho ít nhất 3 phòng/);
  assert.match(ceoCall.prompt, /KHÔNG dùng mã thoát/);
  assert.deepEqual(qaCalls.map((c) => c.args[c.args.indexOf('--model') + 1]), ['haiku', 'haiku', 'haiku']);
  assert.ok(eng.prompt.includes(join(s.root, 'workspace', g.id, 'b.md'))); // đường dẫn tuyệt đối của sản phẩm phụ thuộc
  assert.match(eng.prompt, /Đã viết b\.md/);
  assert.equal(eng.args[eng.args.indexOf('--allowedTools') + 1].includes(','), true);
  assert.equal(s.store.lookupSession(eng.session_id).task_id, tasks[2].id);
  assert.match(s.store.getMemory('engineering'), /đạt QA; sản phẩm: .*c\.md/);

  const st = s.events.filter((e) => e.type === 'status' && e.payload.source === 'orchestrator').map((e) => e.payload);
  assert.ok(st.some((e) => e.link?.kind === 'handoff' && e.link.from === 'ceo' && e.link.to === 'engineering'));
  assert.ok(st.some((e) => e.link?.kind === 'report' && e.status === 'done'));
  await s.close();
});

test('kế hoạch sai → nhắc CEO sửa một lần (resume) → vẫn sai → goal failed', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'khong-co')])) }, { result: 'không phải JSON' }],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal failed');
  const goal = s.store.getGoal(g.id);
  assert.equal(goal.status, 'failed');
  assert.match(goal.error, /sau khi nhắc sửa/);
  const calls = s.calls();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].resume, calls[0].session_id);
  assert.match(calls[1].prompt, /khong-co/);
  assert.equal(s.store.listTasks({ goal_id: g.id }).length, 0);
  await s.close();
});

test('kế hoạch có vòng phụ thuộc → sửa được ở lần nhắc → chạy', async () => {
  const s = await setup({
    ceo: [
      { result: JSON.stringify(plan([ptask('a', 'rnd', ['b']), ptask('b', 'rnd', ['a'])])) },
      { result: JSON.stringify(plan([ptask('a', 'rnd')])) },
    ],
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.store.getGoal(g.id).status, 'done');
  assert.match(s.calls()[1].prompt, /vòng/);
  await s.close();
});

test('QA không đạt → làm lại kèm nhận xét → không đạt lần 2 → failed, việc phụ thuộc bị hủy', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'marketing'), ptask('b', 'sales', ['a'])])) }],
    marketing: [{ result: 'v1' }, { result: 'v2' }],
    qa: [FAIL('Thiếu mục giá'), FAIL('Vẫn thiếu')],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  const [a, b] = s.store.getGoal(g.id).task_ids.map((id) => s.store.getTask(id));
  assert.equal(a.status, 'failed');
  assert.match(a.error, /lần 2/);
  assert.equal(a.attempts, 2);
  assert.ok(taskStatuses(s, a.id).includes('needs_rework'));
  assert.equal(b.status, 'cancelled');
  assert.equal(s.store.getGoal(g.id).status, 'failed');
  const work = s.calls().filter((c) => c.agent === 'marketing');
  assert.equal(work.length, 2);
  assert.match(work[1].prompt, /Thiếu mục giá/);
  assert.equal(s.calls().filter((c) => c.agent === 'sales').length, 0);
  await s.close();
});

test('QA không trả JSON → giữ qa_review, chấm lại một lần → failed, không bao giờ done', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }],
    qa: [{ result: 'Tôi thấy ổn' }, { result: '{"verdict":"maybe"}' }],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  const t = s.store.getTask(s.store.getGoal(g.id).task_ids[0]);
  assert.equal(t.status, 'failed');
  assert.match(t.error, /QA không trả kết quả hợp lệ/);
  assert.ok(!taskStatuses(s, t.id).includes('done'));
  assert.equal(s.calls().filter((c) => c.agent === 'qa').length, 2);
  await s.close();
});

test('approval pending → waiting_approval → duyệt → --resume, guard cho phép đúng một lần → done', async () => {
  const action = { tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'engineering')])) }],
    engineering: [{ guard: action, result: 'Bị chặn, chờ duyệt' }, { guard: action, result: 'Đã push' }],
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  const tid = await waitFor(() => s.store.getGoal(g.id).task_ids[0], 10_000, 'có việc');
  await waitFor(() => s.calls().filter((c) => c.agent === 'engineering').length === 1
    && !s.orch._state().active.includes(`task:${tid}`), 10_000, 'lượt đầu xong');
  let t = s.store.getTask(tid);
  assert.equal(t.status, 'waiting_approval');
  assert.equal(t.approval_ids.length, 1);
  const st = s.events.find((e) => e.type === 'status' && e.payload.status === 'waiting_approval' && e.payload.source === 'orchestrator');
  assert.equal(st.payload.link.kind, 'approval_request');
  assert.equal(s.calls().filter((c) => c.agent === 'qa').length, 0); // không đưa sang QA
  s.store.decideApproval(t.approval_ids[0], 'approve', 'chu-tich');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  t = s.store.getTask(tid);
  assert.equal(t.status, 'done');
  const work = s.calls().filter((c) => c.agent === 'engineering');
  assert.equal(work[0].guard.decision, 'deny');
  assert.equal(work[1].resume, work[0].session_id);
  assert.match(work[1].prompt, /DUYỆT/);
  assert.equal(work[1].guard.decision, 'allow');
  assert.equal(s.store.getApproval(t.approval_ids[0]).status, 'consumed');
  const qaPromptText = s.calls().find((c) => c.agent === 'qa').prompt;
  assert.ok(qaPromptText.includes(`Phê duyệt ${t.approval_ids[0]} (đã duyệt và ĐÃ CHẠY): git push origin main`)); // L4
  assert.ok(s.logs.some((l) => /--resume giữ nguyên session_id/.test(l)));
  await s.close();
});

test('approval bị từ chối → chạy tiếp; agent báo không thể → failed', async () => {
  const action = { tool_name: 'Bash', tool_input: { command: 'npm publish' } };
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'engineering')])) }],
    engineering: [{ guard: action, result: 'chờ' }, { result: 'KHONG_THE_HOAN_THANH: cần publish', sessionId: 'new' }],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.store.listTasks({ status: 'waiting_approval' }).length === 1, 10_000, 'chờ duyệt');
  const t0 = s.store.listTasks({ status: 'waiting_approval' })[0];
  s.store.decideApproval(t0.approval_ids[0], 'reject', 'chu-tich');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  const t = s.store.getTask(t0.id);
  assert.equal(t.status, 'failed');
  assert.match(t.error, /bị từ chối/);
  const work = s.calls().filter((c) => c.agent === 'engineering');
  assert.match(work[1].prompt, /TỪ CHỐI/);
  // --resume trả session_id mới: đăng ký lại và ghi nhận.
  assert.notEqual(t.session_id, work[0].session_id);
  assert.equal(s.store.lookupSession(t.session_id).task_id, t.id);
  assert.ok(s.logs.some((l) => /--resume ĐỔI session_id/.test(l)));
  await s.close();
});

test('rate limit → rate_limited với resume_at, tạm dừng giao việc, hết giờ thì chạy tiếp', async () => {
  const reset = Math.ceil(Date.now() / 1000) + 2;
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd'), ptask('b', 'marketing')])) }],
    rnd: [{ rateLimit: `Claude AI usage limit reached|${reset}` }, { result: 'ok' }],
    marketing: [{ result: 'ok' }],
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.store.listTasks({ status: 'rate_limited' }).length === 1, 10_000, 'rate_limited');
  const t = s.store.listTasks({ status: 'rate_limited' })[0];
  assert.equal(Date.parse(t.resume_at), reset * 1000);
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(s.calls().filter((c) => c.agent === 'marketing').length, 0, 'không giao việc mới khi tạm dừng');
  assert.ok(s.events.some((e) => e.type === 'status' && e.payload.status === 'rate_limited'));
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.store.getGoal(g.id).status, 'done');
  assert.equal(s.store.getTask(t.id).attempts, 2);
  await s.close();
});

test('quá max_minutes → dừng cả cây tiến trình, việc failed', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }],
    rnd: [{ hang: true }],
  }, { minuteMs: 400 });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 15_000, 'goal xong');
  const t = s.store.getTask(s.store.getGoal(g.id).task_ids[0]);
  assert.equal(t.status, 'failed');
  assert.match(t.error, /Quá thời gian/);
  const call = s.calls().find((c) => c.agent === 'rnd');
  await waitFor(() => !isAlive(call.pid) && !isAlive(call.grandchild_pid), 3000, 'tiến trình dừng');
  await s.close();
});

test('khởi động lại giữa chừng: running → queued và chạy lại', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }],
    rnd: [{ hang: true }, { result: 'ok' }],
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.calls().some((c) => c.agent === 'rnd'), 10_000, 'đang chạy');
  const tid = s.store.getGoal(g.id).task_ids[0];
  assert.equal(s.store.getTask(tid).status, 'running');
  await s.orch.stop();
  const call = s.calls().find((c) => c.agent === 'rnd');
  // L2 mục 4: dừng orchestrator thì dừng cả cây tiến trình (claude và tiến trình con của nó)
  await waitFor(() => !isAlive(call.pid) && !isAlive(call.grandchild_pid), 3000, 'cây tiến trình dừng');
  assert.equal(s.store.getTask(tid).status, 'running'); // dừng không ghi kết quả
  s.orch = s.make();
  await s.orch.start();
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.ok(taskStatuses(s, tid).includes('queued'));
  assert.equal(s.store.getTask(tid).status, 'done');
  assert.equal(s.store.getTask(tid).attempts, 2);
  await s.close();
});

test('requireHooks: lượt chạy không có sự kiện hook → failed', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }],
    rnd: [{ result: 'ok', noHook: true }],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  const t = s.store.getTask(s.store.getGoal(g.id).task_ids[0]);
  assert.equal(t.status, 'failed');
  assert.equal(t.error, HOOK_MISSING);
  await s.close();
});

test('requireHooks false: không có hook vẫn chạy', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])), noHook: true }],
    rnd: [{ result: 'ok', noHook: true }],
    qa: [{ ...PASS, noHook: true }],
  }, { requireHooks: false });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.store.getGoal(g.id).status, 'done');
  await s.close();
});

test('rate_limit_event status khác "allowed" → rate_limited với resume_at = resetsAt', async () => {
  const reset = Math.floor(Date.now() / 1000) + 3600;
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }],
    rnd: [{ rateEvent: { status: 'rejected', resetsAt: reset, rateLimitType: 'five_hour' }, result: 'Lỗi', isError: true, exit: 1 }],
  });
  await s.orch.start();
  s.store.createGoal('Mục tiêu');
  await waitFor(() => s.store.listTasks({ status: 'rate_limited' }).length === 1, 10_000, 'rate_limited');
  assert.equal(Date.parse(s.store.listTasks({ status: 'rate_limited' })[0].resume_at), reset * 1000);
  assert.ok(s.orch._state().active.length === 0);
  await s.close();
});

test('O-1: CEO gắn điều kiện chờ Chủ tịch xác nhận → bị nhắc sửa; kế hoạch sửa giao thẳng hành động', async () => {
  const bad = plan([{ ...ptask('push', 'engineering'), brief: 'Viết mã rồi chỉ push sau khi Chủ tịch xác nhận', done_when: 'Mã đã push' }]);
  const good = plan([{ ...ptask('push', 'engineering'), brief: 'Viết mã rồi git push origin main', done_when: 'Mã đã push lên origin' }]);
  const action = { tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
  const s = await setup({
    ceo: [{ result: JSON.stringify(bad) }, { result: JSON.stringify(good) }],
    engineering: [{ guard: action, result: 'Lệnh push bị chặn, đang chờ Chủ tịch duyệt' }],
  });
  await s.orch.start();
  const g = s.store.createGoal('Đẩy mã lên GitHub');
  await waitFor(() => s.store.listTasks({ status: 'waiting_approval' }).length === 1, 10_000, 'chờ duyệt');
  const ceo = s.calls().filter((c) => c.agent === 'ceo');
  assert.equal(ceo.length, 2);
  assert.match(ceo[1].prompt, /không được thêm điều kiện chờ Chủ tịch/);
  assert.equal(s.store.listApprovals({ status: 'pending' }).length, 1); // hành động rủi ro thật sự được thử
  assert.equal(s.store.getGoal(g.id).status, 'running');
  await s.close();
});

test('kế hoạch quá maxTasksPerGoal → nhắc sửa một lần → failed', async () => {
  const six = plan(['a', 'b', 'c', 'd', 'e', 'f'].map((k) => ptask(k, 'rnd')));
  const s = await setup({ ceo: [{ result: JSON.stringify(six) }, { result: JSON.stringify(six) }] });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal failed');
  assert.match(s.store.getGoal(g.id).error, /tối đa 5/);
  assert.equal(s.calls().length, 2);
  await s.close();
});

test('F-08: lượt chạy có dùng công cụ mà không có dấu vết guard → failed', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd'), ptask('b', 'sales')])) }],
    rnd: [{ result: 'ok', noGuard: true }],
    sales: [{ result: 'ok', noGuard: true, noTools: true }], // không dùng công cụ thì không cần dấu vết
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  const [a, b] = s.store.getGoal(g.id).task_ids.map((id) => s.store.getTask(id));
  assert.equal(a.status, 'failed');
  assert.equal(a.error, GUARD_MISSING);
  assert.equal(b.status, 'done');
  await s.close();
});

test('F-01 tầng hai: tệp bảo vệ bị đổi sau khi khởi động → dừng hàng đợi, báo ceo error', async () => {
  const s = await setup({ ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }] });
  mkdirSync(join(s.root, 'integration'), { recursive: true });
  writeFileSync(join(s.root, 'integration', 'guard.mjs'), '// guard');
  await s.orch.start();
  writeFileSync(join(s.root, 'integration', 'guard.mjs'), 'process.exit(0) // bị sửa');
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.events.some((e) => e.type === 'status' && e.payload.detail === TAMPERED), 5000, 'báo lỗi');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(s.calls().length, 0);
  assert.equal(s.store.getGoal(g.id).status, 'new');
  assert.equal(s.orch._state().tampered, true);
  await s.close();
});

test('maxRunsPerDay: đạt ngưỡng thì dừng giao việc, phát rate_limited', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'rnd')])) }],
    rnd: [{ result: 'ok' }],
    qa: [PASS],
  }, { maxRunsPerDay: 2 });
  await s.orch.start();
  s.store.createGoal('Mục tiêu');
  await waitFor(() => s.events.some((e) => e.type === 'status' && e.payload.status === 'rate_limited'
    && e.payload.detail?.startsWith(DAILY_BUDGET)), 10_000, 'hết ngân sách');
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual(s.calls().map((c) => c.agent), ['ceo', 'rnd']);
  assert.equal(s.store.listTasks({ status: 'qa_review' }).length, 1);
  const st = JSON.parse(readFileSync(join(s.root, 'data', 'orchestrator', 'state.json'), 'utf8'));
  assert.equal(st.runs, 2);
  const capped = s.events.find((e) => e.type === 'status' && e.payload.detail?.startsWith(DAILY_BUDGET));
  assert.equal(capped.payload.agent_id, 'ceo');
  assert.match(capped.payload.detail, /2\/2 lượt/);
  assert.match(capped.payload.detail, /sau 0 giờ/);
  // Qua nửa đêm: ngân sách làm mới, phát idle để văn phòng gỡ thông báo, việc chạy tiếp.
  s.orch._forceNewDay();
  await waitFor(() => s.events.some((e) => e.type === 'status' && e.payload.agent_id === 'ceo'
    && e.payload.status === 'idle' && e.payload.detail?.startsWith(BUDGET_RESET)), 5000, 'làm mới ngân sách');
  await waitFor(() => s.calls().length >= 3, 5000, 'QA chạy tiếp');
  await s.close();
});

test('khởi động lại: tiến trình claude mồ côi từ lần trước bị dừng', async () => {
  const s = await setup({});
  const orphan = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' });
  orphan.unref();
  mkdirSync(join(s.root, 'data', 'orchestrator'), { recursive: true });
  writeFileSync(join(s.root, 'data', 'orchestrator', 'state.json'), JSON.stringify({
    day: 'x', runs: 0, pids: { 'task:T-20261220-001': { pid: orphan.pid, started: new Date().toISOString() } },
  }));
  assert.ok(isAlive(orphan.pid));
  await s.orch.start();
  await waitFor(() => !isAlive(orphan.pid), 3000, 'tiến trình mồ côi dừng');
  assert.deepEqual(JSON.parse(readFileSync(join(s.root, 'data', 'orchestrator', 'state.json'), 'utf8')).pids, {});
  await s.close();
});

test('L2: duyệt nhiều yêu cầu cùng lúc → chạy tiếp nêu đủ; còn yêu cầu chưa dùng thì chạy tiếp lần nữa trước QA', async () => {
  const push = { tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
  const tag = { tool_name: 'Bash', tool_input: { command: 'git push origin v1.0' } };
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'engineering')])) }],
    engineering: [
      { guards: [push, tag], result: 'Hai lệnh bị chặn, đang chờ duyệt' },
      { guard: push, result: 'Đã push main' }, // quên lệnh thứ hai
      { guard: tag, result: 'Đã push tag' },
    ],
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.store.listApprovals({ status: 'pending' }).length === 2
    && s.store.listTasks({ status: 'waiting_approval' }).length === 1
    && s.orch._state().active.length === 0, 10_000, 'hai yêu cầu chờ duyệt');
  const [a1, a2] = s.store.listApprovals({ status: 'pending' });
  s.store.decideApproval(a1.id, 'approve', 'chu-tich');
  s.store.decideApproval(a2.id, 'approve', 'chu-tich');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  const t = s.store.getTask(s.store.getGoal(g.id).task_ids[0]);
  assert.equal(t.status, 'done', t.error);
  const work = s.calls().filter((c) => c.agent === 'engineering');
  assert.equal(work.length, 3);
  assert.ok(work[1].prompt.includes(a1.id) && work[1].prompt.includes(a2.id), 'lời nhắn chạy tiếp nêu đủ hai yêu cầu');
  assert.ok(work[2].prompt.includes(a2.id) && !work[2].prompt.includes(a1.id), 'lần chạy thêm chỉ nêu yêu cầu chưa dùng');
  assert.equal(work[2].resume, work[0].session_id);
  assert.deepEqual([work[1].guard.decision, work[2].guard.decision], ['allow', 'allow']);
  assert.deepEqual([a1, a2].map((a) => s.store.getApproval(a.id).status), ['consumed', 'consumed']);
  assert.equal(s.store.listApprovals({ status: 'pending' }).length, 0); // không xin duyệt lại
  assert.equal(s.calls().filter((c) => c.agent === 'qa').length, 1);
  await s.close();
});

test('L2: yêu cầu đã duyệt mà agent không bao giờ làm → chạy thêm tối đa maxReResumes lần rồi sang QA', async () => {
  const push = { tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'engineering')])) }],
    engineering: [{ guard: push, result: 'chờ' }, { result: 'Tôi không push' }],
    qa: [PASS],
  }, { maxReResumes: 1 });
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.store.listApprovals({ status: 'pending' }).length === 1
    && s.orch._state().active.length === 0, 10_000, 'chờ duyệt');
  s.store.decideApproval(s.store.listApprovals({ status: 'pending' })[0].id, 'approve', 'chu-tich');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.calls().filter((c) => c.agent === 'engineering').length, 3); // lượt đầu, chạy tiếp, chạy thêm 1 lần
  assert.equal(s.calls().filter((c) => c.agent === 'qa').length, 1);
  await s.close();
});

test('L3: CEO giao việc cho phòng chỉ đọc (QA) → bị nhắc sửa', async () => {
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('bao-cao', 'qa')])) }, { result: JSON.stringify(plan([ptask('bao-cao', 'rnd')])) }],
    qa: [PASS],
  });
  await s.orch.start();
  const g = s.store.createGoal('Viết báo cáo');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.store.getGoal(g.id).status, 'done');
  const ceo = s.calls().filter((c) => c.agent === 'ceo');
  assert.match(ceo[1].prompt, /chỉ đọc/);
  assert.equal(s.store.getTask(s.store.getGoal(g.id).task_ids[0]).department, 'rnd');
  await s.close();
});

test('L5: phê duyệt push bị thay bằng lệnh push khác cùng đích → không hỏi lại, nhắc chạy đúng lệnh đã duyệt', async () => {
  const a = { tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
  const b = { tool_name: 'Bash', tool_input: { command: 'git push -u origin main' } };
  const s = await setup({
    ceo: [{ result: JSON.stringify(plan([ptask('a', 'engineering')])) }],
    engineering: [
      { guard: a, result: 'chờ duyệt' },
      { guard: b, result: 'lệnh khác bị chặn' }, // agent đổi lệnh: KHÔNG tạo yêu cầu mới, A vẫn approved
      { guard: a, result: 'Đã push' }, // chạy thêm vì A chưa dùng: chạy đúng lệnh đã duyệt
    ],
    qa: [PASS],
  });
  const expired = [];
  s.store.expireApproval = (id) => { expired.push(id); };
  await s.orch.start();
  const g = s.store.createGoal('Mục tiêu');
  await waitFor(() => s.store.listApprovals({ status: 'pending' }).length === 1 && s.orch._state().active.length === 0, 10_000, 'chờ duyệt');
  const idA = s.store.listApprovals({ status: 'pending' })[0].id;
  s.store.decideApproval(idA, 'approve', 'chu-tich');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.store.getTask(s.store.getGoal(g.id).task_ids[0]).status, 'done');
  const work = s.calls().filter((c) => c.agent === 'engineering');
  assert.equal(work.length, 3);
  assert.deepEqual([work[1].guard.decision, work[2].guard.decision], ['deny', 'allow']);
  assert.match(work[1].guard.reason, new RegExp(`${idA}.*Chạy lại đúng lệnh đó`));
  assert.ok(work[2].prompt.includes(idA));
  assert.equal(s.store.listApprovals().length, 1, 'chỉ hỏi duyệt một lần');
  assert.equal(s.store.getApproval(idA).status, 'consumed');
  assert.deepEqual(expired, []);
  await s.close();
});

test('L4: CEO đòi commit ở phòng không chạy được lệnh, hoặc done_when không đo được → bị nhắc sửa', async () => {
  const bad = plan([
    { ...ptask('bao-gia', 'finance'), brief: 'Viết bao-gia.md rồi commit', done_when: 'Có bao-gia.md đã commit' },
    { ...ptask('de-xuat', 'solutions'), done_when: 'de-xuat.md in vừa 1 trang A4' },
  ]);
  const good = plan([ptask('bao-gia', 'finance'), ptask('de-xuat', 'solutions')]);
  const s = await setup({ ceo: [{ result: JSON.stringify(bad) }, { result: JSON.stringify(good) }], qa: [PASS] });
  await s.orch.start();
  const g = s.store.createGoal('Đề xuất kèm báo giá');
  await waitFor(() => goalDone(s, g.id), 10_000, 'goal xong');
  assert.equal(s.store.getGoal(g.id).status, 'done');
  const fix = s.calls().filter((c) => c.agent === 'ceo')[1].prompt;
  assert.match(fix, /"finance" không chạy được lệnh/);
  assert.match(fix, /không đo được \("vừa 1 trang"\)/);
  await s.close();
});
