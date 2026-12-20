// Orchestrator: CEO lập kế hoạch, dispatcher giao việc theo phụ thuộc, runner chạy `claude -p`,
// xử lý phê duyệt, QA, hạn mức và khởi động lại. Chủ sở hữu: Orchestrator.
// Giao diện: contracts/interfaces.md mục 2. Mọi thay đổi trạng thái đi qua `store` (backend ghi file).
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { buildArgs, childEnv, cmdlineLength, killTree, MAX_CMDLINE, resolveCommand, runClaude } from './runner.mjs';
import { cannotFinish, parseQa, validatePlan } from './plan.mjs';
import { prepareWorkspace } from './workspace.mjs';
import { measureFacts } from './facts.mjs';
import { clip, eventToEntries, redact } from './logs.mjs';
import { ceoFixPrompt, ceoPrompt, qaPrompt, resumePrompt, workerPrompt } from './prompts.mjs';

export { isRateLimit, parseResetAt, detectRateLimit } from './rate-limit.mjs';

export const HOOK_MISSING = 'hook không chạy, dừng để an toàn';
export const GUARD_MISSING = 'guard không chạy';
export const TAMPERED = 'Tệp bảo vệ bị thay đổi, cần Chủ tịch kiểm tra';
export const DAILY_BUDGET = 'Đạt ngân sách lượt chạy trong ngày';
export const BUDGET_RESET = 'Ngân sách lượt chạy đã làm mới cho ngày mới';
// F-01 tầng hai: các tệp bảo vệ, so sha256 trước mỗi lượt chạy.
export const PROTECTED_FILES = [['integration', 'guard.mjs'], ['integration', 'risky-actions.json'], ['.claude', 'settings.json']];
const ORPHAN_MAX_AGE_MS = 3 * 60 * 60 * 1000; // pid cũ hơn thì không dừng (tránh dừng nhầm tiến trình khác dùng lại pid)
const TERMINAL = new Set(['done', 'failed', 'cancelled']);
const RL_QA = 'Chạm giới hạn hạn mức khi chấm QA; sẽ chấm lại';
const CHAIRMAN = 'chu-tich';
const SKIP_DIRS = new Set(['.orchestrator', '.claude', '.git', 'node_modules']);
const MAX_TIMER = 2 ** 31 - 1;
const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const redactLine = (s) => redact(s);
const emptyTokens = () => ({ input: 0, output: 0, cache_read: 0 });

const cut = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

export function defaultConfig() {
  return {
    maxParallel: 1,
    claudeBin: process.env.CLAUDE_BIN || 'claude',
    ceoAgent: 'ceo',
    qaAgent: 'qa',
    keepEnv: [], // tên biến môi trường giữ thêm cho tiến trình con, ngoài danh sách cho phép (F-06)
    promptVia: 'stdin', // F-07: 'stdin' (mặc định) hoặc 'arg' (dòng lệnh quá 30 000 ký tự thì tự chuyển sang stdin)
    requireGuardMarker: true, // F-08: lượt chạy có dùng công cụ phải có data/guard-seen/<session_id>
    // Hạn mức gói Pro
    qaModelFor: { default: 'haiku' }, // gói Pro: QA dùng Haiku cho mọi phòng; thêm { <phòng>: 'sonnet' } nếu cần
    maxReResumes: 2, // số lần chạy tiếp thêm khi còn phê duyệt đã duyệt mà chưa dùng
    maxTasksPerGoal: 5,
    maxRunsPerDay: 40,
    dataDir: null, // mặc định <root>/data
    // L3: remote `origin` của kho git riêng mỗi mục tiêu. null: kho bare cục bộ <dataDir>/remotes/<goal_id>.git
    // (không gì rời khỏi máy). Chuỗi (được dùng {goal_id}) hoặc hàm (goalId) => URL khi Chủ tịch muốn kho thật.
    goalRemote: null,
    gitIdentity: { name: 'AI Solutions', email: 'agents@ai-solutions.local' },
    requireHooks: true, // lượt chạy không có sự kiện hook nào của session đó thì coi là thất bại
    minuteMs: 60_000, // độ dài một "phút" của max_minutes; kiểm thử đặt nhỏ
    platform: process.platform,
    logger: console,
  };
}

export function listFiles(dir, since = 0) {
  const out = [];
  const walk = (d, rel) => {
    let names;
    try { names = readdirSync(d); } catch { return; }
    for (const n of names.sort()) {
      if (SKIP_DIRS.has(n)) continue;
      const p = join(d, n);
      let st;
      try { st = statSync(p); } catch { continue; }
      const r = rel ? `${rel}/${n}` : n;
      if (st.isDirectory()) walk(p, r);
      else if (st.mtimeMs >= since) out.push(r);
      if (out.length >= 500) return;
    }
  };
  walk(dir, '');
  return out;
}

export function createOrchestrator({ root, store, bus, token, port, config = {} }) {
  root = resolve(root); // đường dẫn tuyệt đối cho --settings và COMPANY_ROOT
  const cfg = { ...defaultConfig(), ...config };
  cfg.maxParallel = Math.max(1, Math.floor(Number(cfg.maxParallel) || 1));
  const dataDir = resolve(cfg.dataDir ?? join(root, 'data'));
  const stateFile = join(dataDir, 'orchestrator', 'state.json');
  const log = (...a) => cfg.logger?.log?.('[orchestrator]', ...a);
  const warn = (...a) => (cfg.logger?.error ?? cfg.logger?.log)?.call(cfg.logger, '[orchestrator]', ...a);

  const active = new Map(); // 'goal:<id>' | 'task:<id>' -> { kind, run }
  const handledApprovals = new Set();
  const reResume = new Set(); // task cần chạy tiếp lần nữa vì còn phê duyệt `approved` chưa được dùng
  const reResumeCount = new Map();
  const reResumedIds = new Set(); // phê duyệt đã được nêu trong một lần chạy thêm
  const expiredApprovals = new Set(); // phê duyệt thừa khi việc kết thúc (khi store chưa có expireApproval)

  // L3: việc kết thúc mà còn phê duyệt `approved` chưa dùng thì cho hết hiệu lực, để không bắt làm lại về sau.
  function expireLeftovers(t) {
    for (const a of approvalsOf(t)) {
      if (a.status !== 'approved' && a.status !== 'pending') continue;
      if (typeof store.expireApproval === 'function') {
        try { store.expireApproval(a.id); } catch (e) { warn(`Không cho hết hiệu lực được ${a.id}:`, e.message); }
      }
      expiredApprovals.add(a.id);
      log(`${t.id}: ${a.id} (${a.status}) hết hiệu lực khi việc kết thúc`);
    }
  }
  const hookSessions = new Set(); // session_id đã có sự kiện hook (status, source 'hook')
  const hooksRan = (...ids) => !cfg.requireHooks || ids.some((id) => id && hookSessions.has(id));
  const qaRetries = new Map();
  let planPauseUntil = 0;
  let stopped = true;
  let unsubscribe = null;
  let timer = null;
  let scheduled = false;
  let command = null;
  let protectedHashes = null; // sha256 lúc khởi động
  let tampered = false;
  let budgetNotifiedDay = null;
  // Tiến trình Node thoát (kể cả lỗi không bắt được) thì dừng cả cây tiến trình claude đang chạy, không để mồ côi.
  const killAllOnExit = () => { for (const e of active.values()) e.run.kill(); };

  // ---------- trạng thái riêng của orchestrator: data/orchestrator/state.json ----------
  // { day: 'YYYY-MM-DD', runs: <số lượt trong ngày>, pids: { <key>: { pid, started } } }
  const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function loadState() {
    try {
      const v = JSON.parse(readFileSync(stateFile, 'utf8'));
      return {
        day: v.day ?? localDay(), runs: Number(v.runs) || 0, pids: v.pids && typeof v.pids === 'object' ? v.pids : {},
        tokens: { ...emptyTokens(), ...(v.tokens ?? {}) }, by_agent: v.by_agent && typeof v.by_agent === 'object' ? v.by_agent : {},
        rate_limit: v.rate_limit ?? null,
      };
    } catch { return { day: localDay(), runs: 0, pids: {}, tokens: emptyTokens(), by_agent: {}, rate_limit: null }; }
  }
  let state = loadState();
  function saveState() {
    try {
      mkdirSync(dirname(stateFile), { recursive: true });
      const tmp = `${stateFile}.${process.pid}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
      renameSync(tmp, stateFile);
    } catch (e) { warn('Không ghi được trạng thái orchestrator:', e.message); }
  }
  function runsToday() {
    if (state.day !== localDay()) { state.day = localDay(); state.runs = 0; state.tokens = emptyTokens(); state.by_agent = {}; saveState(); }
    return state.runs;
  }

  // ---------- P4: nhật ký, hạn mức, roster ----------
  // Store cũ chưa có appendLog/setUsage thì bỏ qua; mọi lỗi ghi nhật ký không được làm hỏng lượt chạy.
  function pushLog(entry) {
    if (typeof store.appendLog !== 'function') return;
    try { store.appendLog(entry); } catch (e) { warn('Không ghi được nhật ký:', e.message); }
  }
  const logNow = (ctx, kind, text) => pushLog({ v: 1, ts: new Date().toISOString(), agent_id: ctx.agent_id, task_id: ctx.task_id ?? null,
    session_id: ctx.session_id ?? null, kind, text: clip(text) });
  function publishUsage() {
    if (typeof store.setUsage !== 'function') return;
    try {
      runsToday();
      const rl = state.rate_limit;
      store.setUsage({
        ts: new Date().toISOString(), day: state.day, runs_today: state.runs, max_runs_per_day: cfg.maxRunsPerDay,
        running: active.size, queued: store.listTasks({ status: 'queued' }).length,
        tokens_today: { ...state.tokens }, by_agent: { ...state.by_agent },
        rate_limit: rl ? { status: rl.status, type: rl.type ?? null, resets_at: rl.resets_at ?? null } : null,
      });
    } catch (e) { warn('Không ghi được hạn mức:', e.message); }
  }
  function noteRateEvent(info) {
    if (!info || typeof info !== 'object') return;
    const r = Number(info.resetsAt ?? info.resets_at);
    state.rate_limit = {
      status: String(info.status ?? 'unknown'), type: info.rateLimitType ?? info.type ?? null,
      resets_at: Number.isFinite(r) && r > 0 ? new Date(r < 1e12 ? r * 1000 : r).toISOString() : null,
    };
    saveState();
    publishUsage();
  }
  function noteUsage(agentId, usage) {
    runsToday();
    state.by_agent[agentId] = (state.by_agent[agentId] ?? 0) + 1;
    const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
    if (usage && typeof usage === 'object') {
      state.tokens.input += n(usage.input_tokens);
      state.tokens.output += n(usage.output_tokens);
      state.tokens.cache_read += n(usage.cache_read_input_tokens);
    }
    saveState();
    publishUsage();
  }
  function rosterAgent(agentId) {
    try { return store.getRoster().agents.find((a) => a.agent_id === agentId) ?? null; } catch { return null; }
  }
  const fin = () => ({ finished_at: new Date().toISOString() });

  // ---------- tệp bảo vệ (F-01 tầng hai) ----------
  function hashProtected() {
    return PROTECTED_FILES.map((parts) => {
      try { return createHash('sha256').update(readFileSync(join(root, ...parts))).digest('hex'); } catch { return 'missing'; }
    }).join(',');
  }
  function protectedOk() {
    if (tampered) return false;
    if (protectedHashes === null || hashProtected() === protectedHashes) return true;
    tampered = true;
    warn(TAMPERED);
    emit({ ...ceoInfo(), status: 'error', detail: TAMPERED });
    return false;
  }
  const markerExists = (...ids) => ids.some((id) => id && existsSync(join(dataDir, 'guard-seen', id)));
  const guardRan = (res, ...ids) => !cfg.requireGuardMarker || !(res.toolUses > 0) || markerExists(...ids);

  // ---------- tiện ích ----------
  const departments = () => store.listDepartments();
  const deptByAgent = (agent) => departments().find((d) => d.agent === agent) ?? null;
  const workspace = (goalId) => {
    const p = join(root, 'workspace', goalId);
    mkdirSync(p, { recursive: true });
    return p;
  };
  const warnedGit = new Set();
  function prepare(goalId) {
    const r = prepareWorkspace({
      root, dir: workspace(goalId), goalId, dataDir, goalRemote: cfg.goalRemote, gitIdentity: cfg.gitIdentity,
    });
    if (r.error && !warnedGit.has(goalId)) { warnedGit.add(goalId); warn(`Không chuẩn bị được kho git cho ${goalId}: ${r.error}`); }
    return r;
  }
  // Phòng được giao việc: bỏ phòng chỉ đọc (QA) vì không ghi được sản phẩm (L3).
  const assignable = () => departments().filter((x) => !x.read_only);
  // Phòng chạy được lệnh (Bash/PowerShell); phòng khác chỉ đọc và ghi file (L4).
  const canRunCommands = (d) => (d.tools ?? []).some((x) => /^(Bash|PowerShell)\b/.test(x));
  const resultFile = (task) => join(workspace(task.goal_id), '.orchestrator', `${task.id}.md`);
  const readResult = (task) => {
    try { return readFileSync(resultFile(task), 'utf8'); } catch { return ''; }
  };

  function emit({ agent_id, department, status, task_id = null, session_id = null, detail, link }) {
    const ev = {
      v: 1, ts: new Date().toISOString(), agent_id, department, status, task_id, session_id, source: 'orchestrator',
    };
    if (detail) ev.detail = cut(detail, 200);
    if (link) ev.link = link;
    try { bus.publish('status', ev); } catch (e) { warn('Sự kiện status sai schema:', e.message); }
  }
  const ceoInfo = () => {
    const d = deptByAgent(cfg.ceoAgent);
    return { agent_id: cfg.ceoAgent, department: d?.id ?? 'executive' };
  };
  const emitTask = (t, status, detail, link) => emit({
    agent_id: t.agent, department: t.department, status, task_id: t.id, session_id: t.session_id, detail, link,
  });

  function describe(res, dept) {
    if (res.timedOut) return `Quá thời gian ${dept?.max_minutes ?? '?'} phút, đã dừng tiến trình`;
    if (res.killed) return 'Lượt chạy bị dừng';
    const tail = cut(res.resultText || res.stderr || '', 600);
    if (res.exitCode !== 0) return `claude thoát mã ${res.exitCode ?? res.signal}${tail ? `: ${tail}` : ''}`;
    if (res.isError) return `claude báo lỗi${tail ? `: ${tail}` : ''}`;
    return `Không có kết quả từ claude${tail ? `: ${tail}` : ''}`;
  }

  function startRun({ key, kind, dept, prompt, sessionId, resume, cwd, taskId, goalId, onDone, agentId = dept.agent, logTaskId = null }) {
    const logCtx = { agent_id: agentId, task_id: logTaskId, session_id: resume || sessionId };
    let run;
    try {
      if (goalId) prepare(goalId); // kho git riêng + .claude/agents, skills: mỗi lượt chạy
      command ??= resolveCommand(cfg.claudeBin, cfg.platform);
      const base = { prompt, dept, sessionId, resume, settingsFile: join(root, '.claude', 'settings.json'), root };
      let promptVia = cfg.promptVia === 'arg' ? 'arg' : 'stdin';
      let args = buildArgs({ ...base, promptVia });
      if (promptVia === 'arg' && cmdlineLength([...command, ...args]) > MAX_CMDLINE) {
        log(`Dòng lệnh quá ${MAX_CMDLINE} ký tự, chuyển prompt sang stdin (${key})`);
        promptVia = 'stdin';
        args = buildArgs({ ...base, promptVia });
      }
      run = runClaude({
        command,
        args,
        input: promptVia === 'stdin' ? prompt : null,
        cwd,
        env: childEnv(process.env, {
          COMPANY_TOKEN: token, COMPANY_PORT: String(port), COMPANY_TASK_ID: taskId ?? '', COMPANY_ROOT: root,
        }, cfg.keepEnv),
        timeoutMs: dept.max_minutes * cfg.minuteMs,
        platform: cfg.platform,
        onEvent: (ev) => {
          for (const en of eventToEntries(ev, { ...logCtx, session_id: ev.session_id ?? logCtx.session_id })) pushLog(en);
          if (ev?.type === 'rate_limit_event' || ev?.rate_limit_info) noteRateEvent(ev.rate_limit_info ?? ev);
        },
      });
    } catch (e) {
      run = Promise.resolve({ ok: false, exitCode: null, stderr: e.message, resultText: '', rateLimit: null });
      run.kill = () => {};
    }
    const entry = { kind, run };
    active.set(key, entry);
    runsToday();
    state.runs++;
    if (run.child?.pid) state.pids[key] = { pid: run.child.pid, started: new Date().toISOString() };
    saveState();
    publishUsage();
    run.then((res) => {
      if (active.get(key) === entry) active.delete(key);
      noteUsage(agentId, res.usage);
      if (!res.ok && !res.killed) logNow(logCtx, 'error', describe(res, dept));
      if (state.pids[key]?.pid === run.child?.pid) { delete state.pids[key]; saveState(); }
      if (stopped) return;
      try { onDone(res); } catch (e) { warn(`Lỗi xử lý kết quả ${key}:`, e.stack || e.message); }
      schedule();
    });
  }

  // ---------- lập kế hoạch ----------
  function failGoal(goalId, msg) {
    store.updateGoal(goalId, { status: 'failed', error: cut(msg, 2000) });
    emit({ ...ceoInfo(), status: 'error', detail: `${goalId}: ${msg}` });
  }

  function startPlanning(goal) {
    const d = deptByAgent(cfg.ceoAgent);
    if (!d) { failGoal(goal.id, `Không có phòng ban nào dùng agent ${cfg.ceoAgent}`); return; }
    if (goal.status !== 'planning') store.updateGoal(goal.id, { status: 'planning', error: null });
    const sessionId = randomUUID();
    store.registerSession(sessionId, { agent_id: d.agent, department: d.id, task_id: null });
    emit({ agent_id: d.agent, department: d.id, status: 'working', session_id: sessionId, detail: `Lập kế hoạch ${goal.id}` });
    startRun({
      key: `goal:${goal.id}`, kind: 'plan', dept: d, prompt: ceoPrompt(goal, assignable().map((x) => ({ ...x, runs_commands: canRunCommands(x) })), { maxTasks: cfg.maxTasksPerGoal }),
      sessionId, cwd: workspace(goal.id), goalId: goal.id, taskId: `plan:${goal.id}`, // F-05: guard biết đây là lượt của công ty
      onDone: (res) => onPlanDone(goal.id, d, res, sessionId, 0),
    });
  }

  function onPlanDone(goalId, d, res, sessionId, round) {
    const sid = res.sessionId || sessionId;
    if (res.sessionId && res.sessionId !== sessionId) {
      log(`CEO: session_id đổi ${sessionId} -> ${res.sessionId}`);
      store.registerSession(res.sessionId, { agent_id: d.agent, department: d.id, task_id: null });
    }
    if (res.rateLimit) {
      planPauseUntil = Math.max(planPauseUntil, res.rateLimit.resetAt.getTime());
      emit({ agent_id: d.agent, department: d.id, status: 'rate_limited', session_id: sid,
        detail: `Hạn mức: lập kế hoạch ${goalId} lại lúc ${res.rateLimit.resetAt.toISOString()}` });
      return; // goal vẫn `planning`, tick sẽ chạy lại sau khi hết tạm dừng
    }
    if (!res.timedOut && !hooksRan(sessionId, res.sessionId)) { failGoal(goalId, `CEO: ${HOOK_MISSING}`); return; }
    if (!guardRan(res, sessionId, res.sessionId)) { failGoal(goalId, `CEO: ${GUARD_MISSING}`); return; }
    if (!res.ok) { failGoal(goalId, `CEO lỗi: ${describe(res, d)}`); return; }
    const v = validatePlan(res.resultText, assignable().map((x) => x.id), {
      maxTasks: cfg.maxTasksPerGoal, readOnly: departments().filter((x) => x.read_only).map((x) => x.id),
      noShell: assignable().filter((x) => !canRunCommands(x)).map((x) => x.id),
    });
    if (v.errors) {
      if (round >= 1) { failGoal(goalId, `Kế hoạch vẫn sai sau khi nhắc sửa: ${v.errors.join('; ')}`); return; }
      if (!protectedOk()) return; // goal giữ `planning`, chạy lại sau khi Chủ tịch kiểm tra và khởi động lại
      log(`Kế hoạch ${goalId} sai, nhắc CEO sửa một lần:`, v.errors.join('; '));
      emit({ agent_id: d.agent, department: d.id, status: 'working', session_id: sid, detail: `Sửa kế hoạch ${goalId}` });
      startRun({
        key: `goal:${goalId}`, kind: 'plan', dept: d, prompt: ceoFixPrompt(v.errors), resume: sid,
        cwd: workspace(goalId), goalId, taskId: `plan:${goalId}`, onDone: (r2) => onPlanDone(goalId, d, r2, sid, 1),
      });
      return;
    }
    try {
      const keyToId = new Map();
      const ids = [];
      for (const key of v.order) {
        const p = v.plan.tasks.find((t) => t.key === key);
        const dept = store.getDepartment(p.department);
        const task = store.createTask({
          goal_id: goalId, title: p.title, brief: p.brief, department: dept.id, agent: dept.agent,
          depends_on: p.depends_on.map((k) => keyToId.get(k)), done_when: p.done_when,
        });
        keyToId.set(key, task.id);
        ids.push(task.id);
      }
      store.updateGoal(goalId, { status: 'running', task_ids: ids, summary: v.plan.goal_summary, error: null });
      emit({ agent_id: d.agent, department: d.id, status: 'idle', session_id: sid,
        detail: `Đã lập kế hoạch ${goalId}: ${ids.length} việc` });
    } catch (e) {
      failGoal(goalId, `Không tạo được việc từ kế hoạch: ${e.message}`);
    }
  }

  // ---------- người làm ----------
  // resumeApprovals: các Approval đã quyết (duyệt/từ chối) cần nêu trong lời nhắn chạy tiếp.
  function startWorker(task, resumeApprovals = null) {
    const d = store.getDepartment(task.department);
    const cwd = workspace(task.goal_id);
    let prompt;
    let sessionId = null;
    let resume = null;
    if (resumeApprovals?.length && task.session_id) {
      resume = task.session_id;
      prompt = resumePrompt(resumeApprovals);
      for (const a of resumeApprovals) handledApprovals.add(a.id);
    } else {
      sessionId = randomUUID();
      const deps = task.depends_on.map((id) => {
        const dt = store.getTask(id);
        return { task: dt, excerpt: readResult(dt) };
      });
      prompt = workerPrompt({ task, dept: d, deps, memory: store.getMemory(task.agent), cwd });
    }
    const sid = resume || sessionId;
    store.registerSession(sid, { agent_id: task.agent, department: d.id, task_id: task.id });
    const patch = { status: 'running', error: null, resume_at: null };
    if (!task.started_at) patch.started_at = new Date().toISOString();
    if (task.finished_at) patch.finished_at = null;
    if (!resume) Object.assign(patch, { session_id: sessionId, attempts: task.attempts + 1 });
    const t = store.updateTask(task.id, patch);
    const ceo = ceoInfo();
    emitTask(t, 'working',
      resume ? `Tiếp tục ${t.id} sau quyết định ${resumeApprovals.map((a) => a.id).join(', ')}` : `${t.status === 'running' && task.status === 'needs_rework' ? 'Làm lại' : 'Nhận việc'} ${t.id}: ${t.title}`,
      resume ? undefined : { kind: 'handoff', from: ceo.agent_id, to: t.agent });
    const startedAt = Date.now() - 1000;
    // P4: model của nhân viên (roster) ghi đè model của phòng; hồ sơ --agent vẫn là của phòng.
    const runDept = { ...d, ...(rosterAgent(t.agent)?.model ? { model: rosterAgent(t.agent).model } : {}) };
    startRun({
      key: `task:${t.id}`, kind: 'worker', dept: runDept, prompt, sessionId, resume, cwd, taskId: t.id, goalId: t.goal_id,
      agentId: t.agent, logTaskId: t.id,
      onDone: (res) => onWorkerDone(t.id, d, res, { startedAt, resume, resumeApprovals, cwd, sid }),
    });
  }

  function onWorkerDone(id, d, res, { startedAt, resume, resumeApprovals, cwd, sid }) {
    let t = store.getTask(id);
    if (t.status === 'cancelled') return; // Chủ tịch đã hủy: không QA, không ghi kết quả
    if (resume) {
      // Ghi lại hành vi thật của --resume để L1 xác minh (guard so khớp approval theo session_id).
      if (res.sessionId && res.sessionId !== resume) log(`--resume ĐỔI session_id: ${resume} -> ${res.sessionId} (${id})`);
      else log(`--resume giữ nguyên session_id ${resume} (${id})`);
    }
    if (res.sessionId && res.sessionId !== t.session_id) {
      store.registerSession(res.sessionId, { agent_id: t.agent, department: d.id, task_id: t.id });
      t = store.updateTask(id, { session_id: res.sessionId });
    }
    if (res.resultText) {
      try {
        mkdirSync(join(cwd, '.orchestrator'), { recursive: true });
        writeFileSync(resultFile(t), String(res.resultText).slice(0, 20_000));
      } catch (e) { warn('Không ghi được kết quả:', e.message); }
    }
    const deliverables = [...new Set([...t.deliverables, ...listFiles(cwd, startedAt)])].sort();
    if (t.status === 'waiting_approval') {
      store.updateTask(id, { deliverables });
      return; // chờ Chủ tịch; không đưa sang QA
    }
    if (t.status !== 'running') return; // đã bị đổi trạng thái ở nơi khác
    if (res.rateLimit) { rateLimited(t, res.rateLimit, false); return; }
    if (!res.timedOut && !hooksRan(sid, res.sessionId)) {
      failTask(t, HOOK_MISSING, { deliverables });
      return;
    }
    if (!guardRan(res, sid, res.sessionId)) { failTask(t, GUARD_MISSING, { deliverables }); return; }
    if (!res.ok) { failTask(t, describe(res, d), { deliverables }); return; }
    if (resumeApprovals?.some((a) => a.status === 'rejected') && cannotFinish(res.resultText)) {
      failTask(t, `Không thể hoàn thành khi hành động bị từ chối: ${cut(res.resultText, 500)}`, { deliverables });
      return;
    }
    // L2: còn phê duyệt đã duyệt mà chưa dùng (agent chưa làm lại hành động) thì chạy tiếp lần nữa trước khi QA.
    // Mỗi phê duyệt chỉ được nêu lại một lần; vẫn chưa dùng thì coi là đã bị thay thế (agent làm bằng lệnh khác).
    const unused = approvalsOf(t).filter((a) => a.status === 'approved' && !reResumedIds.has(a.id));
    const n = reResumeCount.get(id) ?? 0;
    if (unused.length && t.session_id && n < cfg.maxReResumes) {
      reResumeCount.set(id, n + 1);
      reResume.add(id);
      for (const a of unused) reResumedIds.add(a.id);
      t = store.updateTask(id, { status: 'waiting_approval', deliverables });
      log(`${id}: còn ${unused.map((a) => a.id).join(', ')} đã duyệt mà chưa dùng, chạy tiếp lần nữa`);
      emitTask(t, 'working', `Còn hành động đã duyệt chưa làm: ${unused.map((a) => a.id).join(', ')}`);
      return;
    }
    reResumeCount.delete(id);
    expireLeftovers(t);
    t = store.updateTask(id, { status: 'qa_review', deliverables, error: null });
    emitTask(t, 'qa_review', `Xong ${t.id}, chờ QA`);
  }

  function failTask(t, msg, extra = {}) {
    expireLeftovers(t);
    const n = store.updateTask(t.id, { ...extra, ...fin(), status: 'failed', error: cut(msg, 2000) });
    emitTask(n, 'error', `${n.id} thất bại: ${msg}`);
  }

  function rateLimited(t, rl, duringQa) {
    const n = store.updateTask(t.id, {
      status: 'rate_limited', resume_at: rl.resetAt.toISOString(),
      error: duringQa ? RL_QA : cut(`Chạm giới hạn hạn mức: ${rl.text}`, 2000),
    });
    emit({ agent_id: duringQa ? cfg.qaAgent : n.agent, department: duringQa ? (deptByAgent(cfg.qaAgent)?.id ?? 'qa') : n.department,
      status: 'rate_limited', task_id: n.id, detail: `Hạn mức: tạm dừng đến ${n.resume_at}` });
    publishUsage();
  }

  // ---------- QA ----------
  function startQa(task) {
    const qd = deptByAgent(cfg.qaAgent);
    if (!qd) { failTask(task, `Không có phòng ban nào dùng agent ${cfg.qaAgent}`); return; }
    const wd = store.getDepartment(task.department);
    const cwd = workspace(task.goal_id);
    if (task.error === RL_QA) store.updateTask(task.id, { error: null });
    const sessionId = randomUUID();
    const model = cfg.qaModelFor?.[task.department] ?? cfg.qaModelFor?.default ?? qd.model;
    const qdRun = { ...qd, model };
    store.registerSession(sessionId, { agent_id: qd.agent, department: qd.id, task_id: task.id });
    emit({ agent_id: qd.agent, department: qd.id, status: 'working', task_id: task.id, session_id: sessionId,
      detail: `Chấm ${task.id}: ${task.title}`, link: { kind: 'report', from: task.agent, to: qd.agent } });
    startRun({
      key: `task:${task.id}`, kind: 'qa', dept: qdRun, sessionId, cwd, taskId: task.id, goalId: task.goal_id,
      agentId: qd.agent, logTaskId: task.id,
      prompt: (() => {
        const files = listFiles(cwd);
        // L4: dữ kiện đo sẵn để QA không phải đi tìm (phê duyệt, remote, số từ)
        prepare(task.goal_id);
        const facts = measureFacts({ cwd, approvals: approvalsOf(store.getTask(task.id)), files });
        return qaPrompt({ task, dept: wd, files, cwd, facts });
      })(),
      onDone: (res) => onQaDone(task.id, qd, res, sessionId),
    });
  }

  function onQaDone(id, qd, res, sessionId) {
    const t = store.getTask(id);
    if (t.status !== 'qa_review') return;
    if (res.rateLimit) { rateLimited(t, res.rateLimit, true); return; }
    if (!res.timedOut && !hooksRan(sessionId, res.sessionId)) { failTask(t, `QA: ${HOOK_MISSING}`); return; }
    if (!guardRan(res, sessionId, res.sessionId)) { failTask(t, `QA: ${GUARD_MISSING}`); return; }
    const parsed = res.ok ? parseQa(res.resultText) : { error: describe(res, qd) };
    if (parsed.error) {
      const n = (qaRetries.get(id) ?? 0) + 1;
      qaRetries.set(id, n);
      if (n >= 2) {
        qaRetries.delete(id);
        failTask(t, `QA không trả kết quả hợp lệ sau 2 lần (không tính là đạt): ${parsed.error}`);
      } else {
        store.updateTask(id, { error: cut(`QA không trả kết quả hợp lệ (${parsed.error}); chấm lại`, 2000) });
        emit({ agent_id: qd.agent, department: qd.id, status: 'error', task_id: id, detail: `QA ${id} không trả JSON hợp lệ, chấm lại` });
      }
      return; // vẫn ở qa_review
    }
    qaRetries.delete(id);
    const qa = { verdict: parsed.verdict, notes: parsed.notes };
    emit({ agent_id: qd.agent, department: qd.id, status: 'idle', task_id: id, detail: `QA ${id}: ${parsed.verdict}` });
    if (parsed.verdict === 'pass') {
      const n = store.updateTask(id, { ...fin(), status: 'done', qa, error: null });
      try {
        // F-20: chỉ dữ kiện hệ thống (ngày, mã, tiêu đề, đạt QA, deliverables); không văn bản của agent.
        const files = (n.deliverables ?? []).slice(0, 5).map((f) => redactLine(f)).join(', ');
        store.appendMemory(n.agent, `${new Date().toISOString().slice(0, 10)} ${n.id}: ${cut(redactLine(n.title), 100)} → đạt QA${files ? `; sản phẩm: ${files}` : ''}`);
      } catch (e) { warn('Không ghi được bộ nhớ:', e.message); }
      const ceo = ceoInfo();
      emitTask(n, 'done', `${n.id} đạt QA`, { kind: 'report', from: n.agent, to: ceo.agent_id });
    } else if (t.qa.verdict === 'fail') {
      failTask(t, `QA không đạt lần 2: ${cut(parsed.notes, 500)}`, { qa });
    } else {
      const n = store.updateTask(id, { status: 'needs_rework', qa });
      emitTask(n, 'blocked', `QA không đạt ${n.id}, làm lại: ${parsed.notes}`);
    }
  }

  // ---------- phê duyệt ----------
  function onApproval(a) {
    if (a.status === 'pending' && a.task_id) {
      let t;
      try { t = store.getTask(a.task_id); } catch { return; }
      if (t.status !== 'running' || active.get(`task:${t.id}`)?.kind !== 'worker') return;
      const n = store.updateTask(t.id, { status: 'waiting_approval' });
      logNow({ agent_id: n.agent, task_id: n.id, session_id: n.session_id }, 'approval', `Chờ duyệt ${a.id}: ${a.action.summary}`);
      emitTask(n, 'waiting_approval', `Chờ duyệt ${a.id}: ${a.action.summary}`,
        { kind: 'approval_request', from: n.agent, to: CHAIRMAN });
    } else if (a.status === 'approved' || a.status === 'rejected') {
      logNow({ agent_id: a.agent_id, task_id: a.task_id ?? null, session_id: a.session_id ?? null }, 'approval',
        `${a.status === 'approved' ? 'Đã duyệt' : 'Đã từ chối'} ${a.id}: ${a.action.summary}`);
      schedule();
    }
  }

  const approvalsOf = (t) => t.approval_ids
    .map((id) => { try { return store.getApproval(id); } catch { return null; } }).filter(Boolean);

  // 'wait' | Approval[] (mọi quyết định cần nêu khi chạy tiếp) | 'qa' | null (không còn gì để chờ)
  function pickDecision(t) {
    const list = approvalsOf(t);
    if (list.some((a) => a.status === 'pending' && !expiredApprovals.has(a.id))) return 'wait';
    // Nêu TẤT CẢ: mọi phê duyệt đã duyệt mà chưa dùng (kể cả đã nêu lần trước nhưng agent chưa làm),
    // và mọi từ chối chưa báo cho agent.
    const again = reResume.has(t.id);
    const decided = list.filter((a) => !expiredApprovals.has(a.id)).filter((a) => (a.status === 'approved' && (again || !handledApprovals.has(a.id)))
      || (a.status === 'rejected' && !handledApprovals.has(a.id)));
    reResume.delete(t.id);
    if (decided.length) return decided;
    return again ? 'qa' : null; // chạy tiếp thêm mà mọi phê duyệt đã được dùng: sang QA
  }

  // ---------- việc đổi trạng thái từ bên ngoài (Chủ tịch hủy / thử lại / giao trực tiếp) ----------
  function onTaskEvent(t) {
    if (!t || typeof t !== 'object') return;
    if (t.status === 'cancelled') {
      const e = active.get(`task:${t.id}`);
      if (e) {
        log(`${t.id}: bị hủy, dừng tiến trình`); e.run.kill();
        emitTask(t, 'idle', 'Việc đã bị Chủ tịch hủy'); // agent không còn kẹt "Đang làm"
      }
      if (!t.finished_at) {
        try { store.updateTask(t.id, fin()); } catch (err) { warn(`Không đặt finished_at cho ${t.id}:`, err.message); }
      }
      try { expireLeftovers(store.getTask(t.id)); } catch { /* việc đã biến mất */ }
      publishUsage();
      schedule();
    } else if (t.status === 'queued') {
      // Thử lại việc của mục tiêu đã kết thúc: mở lại mục tiêu để dispatcher thấy việc.
      try {
        const g = store.getGoal(t.goal_id);
        if (TERMINAL.has(g.status)) store.updateGoal(g.id, { status: 'running', error: null });
      } catch { /* không có mục tiêu */ }
      publishUsage();
      schedule();
    }
  }

  // ---------- dispatcher ----------
  function schedule() {
    if (scheduled || stopped) return;
    scheduled = true;
    setImmediate(() => {
      scheduled = false;
      if (stopped) return;
      try { tick(); } catch (e) { warn('Lỗi dispatcher:', e.stack || e.message); }
    });
  }

  function armTimer(ms) {
    clearTimeout(timer);
    timer = setTimeout(schedule, Math.min(Math.max(ms, 0) + 20, MAX_TIMER));
    timer.unref?.();
  }

  function propagateCancel(goalId) {
    for (let changed = true; changed;) {
      changed = false;
      const tasks = store.listTasks({ goal_id: goalId });
      const byId = new Map(tasks.map((t) => [t.id, t]));
      for (const t of tasks) {
        if (t.status !== 'queued' && t.status !== 'blocked') continue;
        const bad = t.depends_on.map((id) => byId.get(id)).find((x) => x && (x.status === 'failed' || x.status === 'cancelled'));
        if (bad) {
          const n = store.updateTask(t.id, { ...fin(), status: 'cancelled', error: `Việc phụ thuộc ${bad.id} ${bad.status === 'failed' ? 'thất bại' : 'bị hủy'}` });
          emitTask(n, 'idle', `Hủy ${n.id}: ${n.error}`);
          changed = true;
        }
      }
    }
  }

  function maybeFinishGoal(goal) {
    const tasks = store.listTasks({ goal_id: goal.id });
    if (!tasks.length || !tasks.every((t) => TERMINAL.has(t.status))) return;
    const ok = tasks.every((t) => t.status === 'done');
    // Chỉ có việc bị hủy (không việc nào thất bại): mục tiêu bị hủy, không phải thất bại.
    const cancelledOnly = !ok && tasks.every((t) => t.status === 'done' || t.status === 'cancelled');
    const head = (goal.summary ?? '').split('\n')[0];
    const label = { done: 'xong', failed: 'thất bại', cancelled: 'bị hủy' };
    const lines = tasks.map((t) => `- ${t.id} [${label[t.status]}] ${cut(t.title, 120)}`);
    const summary = `${head}\nKết quả: ${tasks.filter((t) => t.status === 'done').length}/${tasks.length} việc đạt.\n${lines.join('\n')}`.slice(0, 4000);
    const patch = { status: ok ? 'done' : cancelledOnly ? 'cancelled' : 'failed', summary };
    if (cancelledOnly) patch.error = null;
    else if (!ok) patch.error = cut(`Có việc không hoàn thành: ${tasks.filter((t) => t.status !== 'done').map((t) => t.id).join(', ')}`, 2000);
    store.updateGoal(goal.id, patch);
    if (cancelledOnly) emit({ ...ceoInfo(), status: 'idle', detail: `${goal.id} đã bị hủy` });
    else emit({ ...ceoInfo(), status: ok ? 'done' : 'error', detail: `${goal.id} ${ok ? 'hoàn thành' : 'thất bại'}` });
  }

  function depsDone(t, byId) {
    return t.depends_on.every((id) => byId.get(id)?.status === 'done');
  }

  function tick() {
    const now = Date.now();
    // 1. Hết giờ tạm dừng do hạn mức: đưa việc trở lại hàng đợi.
    let pauseUntil = planPauseUntil;
    for (const t of store.listTasks({ status: 'rate_limited' })) {
      const at = Date.parse(t.resume_at ?? '') || 0;
      if (at <= now) {
        const qa = t.error === RL_QA;
        const n = store.updateTask(t.id, qa ? { status: 'qa_review', resume_at: null } : { status: 'queued', resume_at: null, error: null });
        emitTask(n, 'idle', `Hết tạm dừng hạn mức, ${qa ? 'chấm QA lại' : 'xếp lại hàng đợi'} ${n.id}`);
      } else {
        pauseUntil = Math.max(pauseUntil, at);
      }
    }
    if (pauseUntil > now) { armTimer(pauseUntil - now); return; } // không giao việc mới khi đang tạm dừng
    planPauseUntil = 0;
    if (!protectedOk()) return; // tệp bảo vệ bị đổi: dừng hàng đợi
    if (runsToday() >= cfg.maxRunsPerDay) {
      if (budgetNotifiedDay !== state.day) {
        budgetNotifiedDay = state.day;
        warn(`${DAILY_BUDGET} (${cfg.maxRunsPerDay})`);
        // Văn phòng hiện thông báo theo sự kiện này (L5: trước đây chỉ bàn Ban điều hành báo, khó nhận ra).
        emit({ ...ceoInfo(), status: 'rate_limited',
          detail: `${DAILY_BUDGET} (${state.runs}/${cfg.maxRunsPerDay} lượt). Việc mới chờ trong hàng đợi, tự chạy tiếp sau 0 giờ nếu máy chủ còn mở.` });
      }
      const midnight = new Date();
      midnight.setHours(24, 0, 5, 0);
      armTimer(midnight.getTime() - now);
      return;
    }
    if (budgetNotifiedDay !== null) {
      // Sang ngày mới: báo hết trạng thái chạm trần để văn phòng gỡ thông báo.
      budgetNotifiedDay = null;
      emit({ ...ceoInfo(), status: 'idle', detail: `${BUDGET_RESET} (0/${cfg.maxRunsPerDay} lượt)` });
    }

    // 2. Hủy việc có phụ thuộc thất bại, kết thúc mục tiêu đã xong.
    const goals = store.listGoals();
    for (const g of goals.filter((x) => x.status === 'running')) {
      propagateCancel(g.id);
      maybeFinishGoal(store.getGoal(g.id));
    }

    const free = () => active.size < cfg.maxParallel;
    // 3. Lập kế hoạch cho mục tiêu mới (hoặc đang planning mà chưa có lượt chạy, ví dụ sau khởi động lại).
    for (const g of store.listGoals()) {
      if (!free()) return;
      if ((g.status === 'new' || g.status === 'planning') && !active.has(`goal:${g.id}`)) startPlanning(g);
    }

    // 4. Giao việc: ưu tiên việc đang dở (QA, phê duyệt, làm lại), rồi đến việc mới đủ phụ thuộc.
    const running = new Set(store.listGoals().filter((g) => g.status === 'running').map((g) => g.id));
    // P4: ưu tiên high > normal > low, cùng mức thì cũ trước (sort ổn định theo created_at).
    const rank = (t) => PRIORITY_RANK[t.priority ?? 'normal'] ?? 1;
    const tasks = store.listTasks().filter((t) => running.has(t.goal_id))
      .sort((a, b) => rank(a) - rank(b) || String(a.created_at).localeCompare(String(b.created_at)));
    const disabled = new Set((() => { try { return store.getRoster().agents.filter((a) => a.enabled === false).map((a) => a.agent_id); } catch { return []; } })());
    const byId = new Map(store.listTasks().map((t) => [t.id, t]));
    // F-21: việc của agent nghỉ chuyển cho trưởng phòng; không có thì blocked.
    if (disabled.size) {
      for (const t of tasks) {
        if (active.has(`task:${t.id}`)) continue;
        const cur = store.getTask(t.id);
        if (!['queued', 'needs_rework', 'waiting_approval'].includes(cur.status) || !disabled.has(cur.agent)) continue;
        const lead = (() => { try { return store.getRoster().agents.find((a) => a.department === cur.department && a.role === 'lead' && a.enabled !== false); } catch { return null; } })();
        if (lead) {
          const n = store.updateTask(cur.id, { agent: lead.agent_id });
          logNow({ agent_id: lead.agent_id, task_id: n.id }, 'system', `${n.id} chuyển từ ${cur.agent} (đã nghỉ) sang trưởng phòng ${lead.agent_id}`);
        } else if (cur.status !== 'blocked') {
          const n = store.updateTask(cur.id, { status: 'blocked', error: 'Phòng không có nhân sự đang làm' });
          emitTask(n, 'blocked', `${n.id}: Phòng không có nhân sự đang làm`);
        }
      }
    }
    for (const pass of [1, 2]) {
      for (const t of tasks) {
        if (!free()) return;
        if (active.has(`task:${t.id}`)) continue;
        const cur = store.getTask(t.id);
        if (pass === 1) {
          if (cur.status === 'qa_review') startQa(cur);
          else if (cur.status === 'needs_rework') startWorker(cur);
          else if (cur.status === 'waiting_approval') {
            const a = pickDecision(cur);
            if (a === 'wait') continue;
            if (a === 'qa') {
              const n = store.updateTask(cur.id, { status: 'qa_review', error: null });
              emitTask(n, 'qa_review', `Xong ${n.id}, chờ QA`);
            } else if (a) startWorker(cur, a);
            else store.updateTask(cur.id, { status: 'queued' }); // không còn phê duyệt nào để chờ
          }
        } else if (cur.status === 'queued' && depsDone(cur, byId) && !disabled.has(cur.agent)) {
          startWorker(cur);
        }
      }
    }
  }

  return {
    async start() {
      if (!stopped) return;
      stopped = false;
      protectedHashes = hashProtected();
      tampered = false;
      // Tiến trình claude mồ côi từ lần chạy trước (máy chủ bị tắt khi đang chạy): dừng trước khi xếp lại hàng đợi.
      state = loadState();
      for (const [key, rec] of Object.entries(state.pids)) {
        const age = Date.now() - (Date.parse(rec?.started ?? '') || 0);
        if (rec?.pid && age < ORPHAN_MAX_AGE_MS) {
          log(`Khởi động lại: dừng tiến trình mồ côi ${rec.pid} (${key})`);
          killTree({ pid: rec.pid }, cfg.platform);
        }
      }
      state.pids = {};
      saveState();
      // Khởi động lại: việc đang chạy dở (không còn tiến trình) đưa về hàng đợi; rate_limited giữ nguyên.
      for (const t of store.listTasks({ status: 'running' })) {
        const n = store.updateTask(t.id, { status: 'queued' });
        log(`Khởi động lại: ${n.id} running -> queued`);
      }
      process.on('exit', killAllOnExit);
      unsubscribe = bus.subscribe(({ type, payload }) => {
        if (stopped) return;
        if (type === 'status' && payload?.source === 'hook' && payload.session_id) hookSessions.add(payload.session_id);
        else if (type === 'goal' && payload?.status === 'new') schedule();
        else if (type === 'approval') onApproval(payload);
        else if (type === 'task') onTaskEvent(payload);
      });
      schedule();
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      unsubscribe?.();
      unsubscribe = null;
      process.off('exit', killAllOnExit);
      clearTimeout(timer);
      const runs = [...active.values()].map((e) => { e.run.kill(); return e.run; });
      active.clear();
      await Promise.allSettled(runs);
    },
    // Cho kiểm thử và chẩn đoán.
    _state: () => ({ active: [...active.keys()], planPauseUntil, tampered, runs: state.runs }),
    _forceNewDay: () => { state.day = ''; schedule(); }, // giả lập qua nửa đêm
  };
}
