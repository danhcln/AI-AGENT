// Kho dữ liệu: một tiến trình ghi duy nhất, ghi file nguyên tử (file tạm rồi rename).
// Chủ sở hữu: Backend. Giao diện theo contracts/interfaces.md mục 1.1.
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, unlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { assertValid, check, fingerprint } from '../contracts/index.mjs';

export const MEMORY_MAX_BYTES = 8 * 1024;
export const LOG_MAX_LINES = 5000;
const PRIORITIES = ['low', 'normal', 'high'];
const MODELS = ['haiku', 'sonnet', 'opus'];
const CANCELLABLE = ['queued', 'running', 'qa_review', 'blocked', 'needs_rework', 'rate_limited', 'waiting_approval'];
const RETRYABLE = ['failed', 'cancelled', 'needs_rework'];
const IN_PROGRESS = ['queued', 'blocked', 'running', 'qa_review', 'waiting_approval', 'rate_limited'];
const round1 = (n) => Math.round(n * 10) / 10;
const AGENT_ID_RE = /^[a-z][a-z0-9-]*$/;
const AGENT_ID_MAX = 40;
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;
const NO_DIRECT_DEPARTMENTS = ['qa', 'executive'];

export class StoreError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'INVALID' | 'NOT_FOUND' | 'CONFLICT'
  }
}
const invalid = (m) => new StoreError('INVALID', m);
const notFound = (m) => new StoreError('NOT_FOUND', m);
const conflict = (m) => new StoreError('CONFLICT', m);

const now = () => new Date().toISOString();

function dateKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

export function writeFileAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try {
      renameSync(tmp, file);
      return;
    } catch (e) {
      // Windows: rename có thể tạm thất bại khi phần mềm diệt virus đang giữ file.
      if (i >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
        try { unlinkSync(tmp); } catch { /* bỏ qua */ }
        throw e;
      }
      const t = Date.now() + 20 * (i + 1);
      while (Date.now() < t) { /* chờ ngắn */ }
    }
  }
}

function summarize(toolName, toolInput) {
  const i = toolInput || {};
  let s;
  if (toolName === 'Bash' || toolName === 'PowerShell') s = i.command;
  else if (i.file_path || i.notebook_path) s = `${toolName} ${i.file_path || i.notebook_path}`;
  else if (i.url) s = `${toolName} ${i.url}`;
  else s = `${toolName} ${JSON.stringify(i)}`;
  s = String(s ?? toolName).trim() || toolName;
  return s.length > 500 ? `${s.slice(0, 497)}...` : s;
}

export function createStore({ dataDir, root, bus }) {
  mkdirSync(join(dataDir, 'memory'), { recursive: true });
  const f = (name) => join(dataDir, name);

  function load(name) {
    const p = f(name);
    if (!existsSync(p)) return [];
    const v = JSON.parse(readFileSync(p, 'utf8'));
    if (!Array.isArray(v)) throw new Error(`${name} hỏng: cần một mảng`);
    return v;
  }
  const goals = load('goals.json');
  const tasks = load('tasks.json');
  const approvals = load('approvals.json');
  let sessions = {};
  if (existsSync(f('sessions.json'))) sessions = JSON.parse(readFileSync(f('sessions.json'), 'utf8'));

  // Nhật ký: chỉ giữ LOG_MAX_LINES dòng gần nhất (cắt khi khởi động và khi file phình gấp rưỡi).
  let logs = [];
  let logFileLines = 0;
  if (existsSync(f('logs.jsonl'))) {
    for (const line of readFileSync(f('logs.jsonl'), 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { logs.push(JSON.parse(line)); } catch { /* bỏ dòng hỏng */ }
    }
    if (logs.length > LOG_MAX_LINES) logs = logs.slice(-LOG_MAX_LINES);
    writeFileAtomic(f('logs.jsonl'), logs.map((l) => `${JSON.stringify(l)}\n`).join(''));
  }
  logFileLines = logs.length;
  let usage = null;
  if (existsSync(f('usage.json'))) {
    try { usage = JSON.parse(readFileSync(f('usage.json'), 'utf8')); } catch { usage = null; }
  }

  const save = (name, value) => writeFileAtomic(f(name), `${JSON.stringify(value, null, 2)}\n`);

  function loadRosterOverride() {
    if (!existsSync(f('roster.json'))) return [];
    try {
      const v = JSON.parse(readFileSync(f('roster.json'), 'utf8'));
      return Array.isArray(v?.agents) ? v.agents.filter((a) => a && typeof a.agent_id === 'string') : [];
    } catch { return []; }
  }

  function nextId(prefix, list, pad) {
    const base = `${prefix}-${dateKey()}-`;
    let max = 0;
    for (const x of list) {
      if (x.id.startsWith(base)) max = Math.max(max, Number(x.id.slice(base.length)) || 0);
    }
    return `${base}${String(max + 1).padStart(pad, '0')}`;
  }

  function emit(type, payload) {
    bus.publish(type, payload);
  }

  const copy = (x) => structuredClone(x);
  const find = (list, id, what) => {
    const x = list.find((e) => e.id === id);
    if (!x) throw notFound(`Không có ${what} ${id}`);
    return x;
  };

  function validated(name, obj) {
    const errors = check(name, obj);
    if (errors.length) throw invalid(`Dữ liệu ${name} không hợp lệ: ${errors.join('; ')}`);
  }

  function patchEntity(list, file, schema, type, id, patch, what) {
    const cur = find(list, id, what);
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalid('patch phải là object');
    for (const k of ['id', 'created_at']) {
      if (k in patch && patch[k] !== cur[k]) throw invalid(`Không được đổi ${k}`);
    }
    const next = { ...cur, ...patch, id: cur.id, created_at: cur.created_at, updated_at: now() };
    validated(schema, next);
    Object.assign(cur, next);
    save(file, list);
    emit(type, copy(cur));
    return copy(cur);
  }

  const store = {
    createGoal(text) {
      const t = now();
      const goal = {
        id: nextId('G', goals, 2), text: String(text ?? '').trim(), status: 'new', task_ids: [],
        summary: null, error: null, created_at: t, updated_at: t,
      };
      validated('goal', goal);
      goals.push(goal);
      save('goals.json', goals);
      emit('goal', copy(goal));
      return copy(goal);
    },
    getGoal: (id) => copy(find(goals, id, 'mục tiêu')),
    listGoals: () => copy(goals),
    updateGoal: (id, patch) => patchEntity(goals, 'goals.json', 'goal', 'goal', id, patch, 'mục tiêu'),

    createTask(fields = {}) {
      find(goals, fields.goal_id, 'mục tiêu');
      const t = now();
      const task = {
        brief: '', depends_on: [], status: 'queued', attempts: 0, session_id: null, deliverables: [],
        qa: { verdict: null, notes: null }, approval_ids: [], error: null, resume_at: null,
        ...fields, id: nextId('T', tasks, 3), created_at: t, updated_at: t,
      };
      validated('task', task);
      tasks.push(task);
      save('tasks.json', tasks);
      emit('task', copy(task));
      return copy(task);
    },
    getTask: (id) => copy(find(tasks, id, 'việc')),
    listTasks({ goal_id, status } = {}) {
      return copy(tasks.filter((t) => (!goal_id || t.goal_id === goal_id) && (!status || t.status === status)));
    },
    updateTask: (id, patch) => patchEntity(tasks, 'tasks.json', 'task', 'task', id, patch, 'việc'),

    createApproval({ task_id = null, agent_id, session_id = null, tool_name, tool_input = {}, reason = '' }) {
      if (!tool_name) throw invalid('Thiếu tool_name');
      const fp = fingerprint(tool_name, tool_input);
      const dup = approvals.find((a) => a.status === 'pending' && a.action.fingerprint === fp
        && (a.session_id ?? null) === (session_id ?? null));
      if (dup) return copy(dup);
      const approval = {
        id: nextId('A', approvals, 3), task_id, agent_id, session_id,
        action: { tool_name, summary: summarize(tool_name, tool_input), fingerprint: fp },
        reason: String(reason ?? '').slice(0, 1000), status: 'pending', single_use: true,
        requested_at: now(), decided_at: null, decided_by: null, consumed_at: null,
      };
      validated('approval', approval);
      approvals.push(approval);
      if (task_id) {
        const task = tasks.find((x) => x.id === task_id);
        if (task && !task.approval_ids.includes(approval.id)) {
          task.approval_ids.push(approval.id);
          task.updated_at = now();
          save('tasks.json', tasks);
        }
      }
      save('approvals.json', approvals);
      emit('approval', copy(approval));
      return copy(approval);
    },
    getApproval: (id) => copy(find(approvals, id, 'phê duyệt')),
    listApprovals: ({ status } = {}) => copy(approvals.filter((a) => !status || a.status === status)),
    decideApproval(id, decision, by = 'chu-tich') {
      if (decision !== 'approve' && decision !== 'reject') throw invalid('decision phải là approve hoặc reject');
      const a = find(approvals, id, 'phê duyệt');
      if (a.status !== 'pending') throw conflict(`Phê duyệt ${id} đã ở trạng thái ${a.status}`);
      a.status = decision === 'approve' ? 'approved' : 'rejected';
      a.decided_at = now();
      a.decided_by = String(by);
      save('approvals.json', approvals);
      emit('approval', copy(a));
      return copy(a);
    },
    // pending|approved -> expired. Đã consumed/rejected/expired thì không làm gì (trả bản hiện tại, không phát sự kiện).
    expireApproval(id) {
      const a = find(approvals, id, 'phê duyệt');
      if (a.status !== 'pending' && a.status !== 'approved') return copy(a);
      a.status = 'expired';
      save('approvals.json', approvals);
      emit('approval', copy(a));
      return copy(a);
    },
    // Đồng bộ và chạy trong một tiến trình, nên "tìm rồi đổi trạng thái" là nguyên tử.
    // F-09: chỉ khớp khi hai bên cùng có session_id khác rỗng và bằng nhau.
    consumeApproval({ session_id = null, fingerprint: fp }) {
      if (typeof session_id !== 'string' || !session_id) return null;
      const a = approvals.find((x) => x.status === 'approved' && x.action.fingerprint === fp
        && x.session_id && x.session_id === session_id);
      if (!a) return null;
      a.status = 'consumed';
      a.consumed_at = now();
      save('approvals.json', approvals);
      emit('approval', copy(a));
      return copy(a);
    },

    createDirectTask(fields = {}) {
      if (!fields || typeof fields !== 'object') throw invalid('Dữ liệu việc phải là object');
      const { department, agent_id, title, brief, done_when, priority } = fields;
      if (typeof department !== 'string' || !store.listDepartments().some((d) => d.id === department)) {
        throw invalid('department không có trong danh sách phòng ban');
      }
      if (NO_DIRECT_DEPARTMENTS.includes(department)) throw invalid(`Không giao việc trực tiếp cho phòng ${department}`);
      const roster = store.getRoster();
      let agent = agent_id;
      if (agent === undefined || agent === null || agent === '') {
        const lead = roster.agents.find((a) => a.department === department && (a.role ?? 'lead') === 'lead' && a.enabled !== false);
        if (!lead) throw invalid(`Phòng ${department} chưa có trưởng phòng đang làm việc`);
        agent = lead.agent_id;
      } else {
        const a = roster.agents.find((x) => x.agent_id === agent);
        if (!a || a.department !== department) throw invalid(`${agent} không thuộc phòng ${department}`);
        if (a.enabled === false) throw invalid(`${agent} đã nghỉ, không nhận việc`);
      }
      if (typeof title !== 'string' || !title.trim()) throw invalid('Thiếu title');
      if (typeof done_when !== 'string' || !done_when.trim()) throw invalid('Thiếu done_when');
      if (priority !== undefined && !PRIORITIES.includes(priority)) throw invalid('priority phải là low, normal hoặc high');
      const t = now();
      const task = {
        id: nextId('T', tasks, 3), goal_id: nextId('G', goals, 2), title: title.trim(), department, agent,
        brief: typeof brief === 'string' ? brief : '', depends_on: [], done_when: done_when.trim(), status: 'queued',
        attempts: 0, session_id: null, deliverables: [], qa: { verdict: null, notes: null }, approval_ids: [],
        error: null, resume_at: null, source: 'direct', priority: priority ?? 'normal', started_at: null, finished_at: null,
        created_at: t, updated_at: t,
      };
      const goal = {
        id: task.goal_id, text: task.title, status: 'running', task_ids: [task.id], summary: null, error: null,
        source: 'direct', created_at: t, updated_at: t,
      };
      validated('goal', goal);
      validated('task', task);
      goals.push(goal);
      tasks.push(task);
      save('goals.json', goals);
      save('tasks.json', tasks);
      emit('goal', copy(goal));
      emit('task', copy(task));
      return copy(task);
    },
    setTaskByChairman(id, patch = {}) {
      const cur = find(tasks, id, 'việc');
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalid('patch phải là object');
      for (const k of Object.keys(patch)) if (k !== 'status' && k !== 'priority') throw invalid(`Không được đổi ${k}`);
      if (patch.status === undefined && patch.priority === undefined) throw invalid('Cần status hoặc priority');
      if (patch.priority !== undefined && !PRIORITIES.includes(patch.priority)) throw invalid('priority phải là low, normal hoặc high');
      if (patch.status !== undefined && patch.status !== 'cancelled' && patch.status !== 'queued') {
        throw invalid('status chỉ được đổi sang cancelled hoặc queued');
      }
      const next = { ...cur, updated_at: now() };
      if (patch.priority !== undefined) next.priority = patch.priority;
      if (patch.status === 'cancelled') {
        if (!CANCELLABLE.includes(cur.status)) throw conflict(`Không hủy được việc đang ở trạng thái ${cur.status}`);
        next.status = 'cancelled';
        next.finished_at = next.finished_at ?? now();
      } else if (patch.status === 'queued') {
        if (!RETRYABLE.includes(cur.status)) throw conflict(`Không thử lại được việc đang ở trạng thái ${cur.status}`);
        next.status = 'queued';
        next.error = null;
        next.resume_at = null;
        if (cur.status === 'failed' || cur.status === 'cancelled') next.qa = { verdict: null, notes: null };
      }
      validated('task', next);
      Object.assign(cur, next);
      save('tasks.json', tasks);
      emit('task', copy(cur));
      return copy(cur);
    },

    appendLog(entry) {
      validated('log-entry', entry);
      const line = { ...entry };
      appendFileSync(f('logs.jsonl'), `${JSON.stringify(line)}\n`);
      logs.push(line);
      logFileLines += 1;
      if (logs.length > LOG_MAX_LINES) logs = logs.slice(-LOG_MAX_LINES);
      if (logFileLines > LOG_MAX_LINES * 1.5) {
        writeFileAtomic(f('logs.jsonl'), logs.map((l) => `${JSON.stringify(l)}\n`).join(''));
        logFileLines = logs.length;
      }
      emit('log', copy(line));
      return copy(line);
    },
    listLogs({ task_id, agent_id, limit = 200 } = {}) {
      const n = Math.min(Math.max(Math.trunc(Number(limit)) || 200, 1), LOG_MAX_LINES);
      const rows = logs.filter((l) => (!task_id || l.task_id === task_id) && (!agent_id || l.agent_id === agent_id));
      return copy(rows.slice(-n));
    },

    setUsage(u) {
      validated('usage', u);
      usage = copy(u);
      save('usage.json', usage);
      emit('usage', copy(usage));
      return copy(usage);
    },
    getUsage: () => (usage ? copy(usage) : null),

    setMemory(agent_id, text) {
      if (typeof agent_id !== 'string' || !AGENT_ID_RE.test(agent_id)) throw invalid('agent_id không hợp lệ');
      if (typeof text !== 'string') throw invalid('text phải là chuỗi');
      const p = join(dataDir, 'memory', `${agent_id}.md`);
      if (!text.trim()) {
        if (existsSync(p)) unlinkSync(p);
        return '';
      }
      if (Buffer.byteLength(text, 'utf8') > MEMORY_MAX_BYTES) throw invalid(`Ghi nhớ tối đa ${MEMORY_MAX_BYTES} byte`);
      writeFileAtomic(p, text);
      return text;
    },

    kpi({ days = 7 } = {}) {
      const d = Number(days);
      if (!Number.isInteger(d) || d < 1 || d > 365) throw invalid('days phải là số nguyên từ 1 đến 365');
      const since = new Date(Date.now() - d * 86400000).toISOString();
      const inRange = tasks.filter((t) => t.created_at >= since);
      const minutes = (t) => (t.started_at && t.finished_at
        ? (Date.parse(t.finished_at) - Date.parse(t.started_at)) / 60000 : null);
      const avg = (list) => {
        const m = list.map(minutes).filter((x) => x !== null && x >= 0);
        return m.length ? round1(m.reduce((a, b) => a + b, 0) / m.length) : null;
      };
      const departments = store.listDepartments().map((dep) => {
        const ts = inRange.filter((t) => t.department === dep.id);
        const ids = new Set(ts.map((t) => t.id));
        const done = ts.filter((t) => t.status === 'done');
        const reviewed = ts.filter((t) => t.qa?.verdict);
        return {
          department: dep.id,
          done: done.length,
          failed: ts.filter((t) => t.status === 'failed').length,
          cancelled: ts.filter((t) => t.status === 'cancelled').length,
          in_progress: ts.filter((t) => IN_PROGRESS.includes(t.status)).length,
          rework: ts.filter((t) => t.status === 'needs_rework').length,
          qa_pass_rate: reviewed.length ? Math.round(done.filter((t) => t.qa.verdict === 'pass').length / reviewed.length * 1000) / 1000 : null,
          avg_minutes: avg(done),
          approvals: approvals.filter((a) => a.task_id && ids.has(a.task_id)).length,
        };
      });
      const agents = store.getRoster().agents.map((a) => {
        const ts = inRange.filter((t) => t.agent === a.agent_id);
        const done = ts.filter((t) => t.status === 'done');
        return {
          agent_id: a.agent_id, done: done.length, failed: ts.filter((t) => t.status === 'failed').length, avg_minutes: avg(done),
        };
      });
      return { since, departments, agents };
    },

    registerSession(session_id, info) {
      sessions[session_id] = {
        agent_id: info.agent_id, department: info.department, task_id: info.task_id ?? null,
      };
      save('sessions.json', sessions);
    },
    lookupSession: (session_id) => (Object.hasOwn(sessions, session_id) ? { ...sessions[session_id] } : null),

    getMemory(agent_id) {
      if (!AGENT_ID_RE.test(agent_id)) throw invalid('agent_id không hợp lệ');
      const p = join(dataDir, 'memory', `${agent_id}.md`);
      return existsSync(p) ? readFileSync(p, 'utf8') : '';
    },
    appendMemory(agent_id, note) {
      if (!AGENT_ID_RE.test(agent_id)) throw invalid('agent_id không hợp lệ');
      const p = join(dataDir, 'memory', `${agent_id}.md`);
      const prev = existsSync(p) ? readFileSync(p, 'utf8') : '';
      let buf = Buffer.from(`${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}${String(note).trim()}\n`, 'utf8');
      if (buf.length > MEMORY_MAX_BYTES) {
        buf = buf.subarray(buf.length - MEMORY_MAX_BYTES);
        const nl = buf.indexOf(10); // bỏ dòng bị cắt dở ở đầu
        if (nl >= 0 && nl < buf.length - 1) buf = buf.subarray(nl + 1);
      }
      writeFileAtomic(p, buf.toString('utf8').replace(/^\uFFFD+/, ''));
    },

    getRoster() {
      const p = join(root, 'company', 'roster.json');
      const base = existsSync(p)
        ? assertValid('roster', JSON.parse(readFileSync(p, 'utf8')))
        : {
          company: 'AI Solutions',
          agents: [{ agent_id: 'ceo', department: 'executive', display_name: 'CEO', title: 'Giám đốc điều hành', desk: 0 }],
        };
      const over = loadRosterOverride();
      if (!over.length) return base;
      const agents = base.agents.map((a) => {
        const o = over.find((x) => x.agent_id === a.agent_id);
        return o ? { ...a, ...o } : a;
      });
      for (const o of over) if (!agents.some((a) => a.agent_id === o.agent_id)) agents.push({ ...o });
      return assertValid('roster', { ...base, agents });
    },
    upsertAgent(fields) {
      if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw invalid('Dữ liệu nhân viên phải là object');
      const ALLOWED = ['agent_id', 'department', 'display_name', 'title', 'color', 'desk', 'model', 'enabled'];
      for (const k of Object.keys(fields)) if (!ALLOWED.includes(k)) throw invalid(`Không có trường ${k}`);
      const id = fields.agent_id;
      if (typeof id !== 'string' || !AGENT_ID_RE.test(id)) throw invalid('agent_id không hợp lệ');
      if (id.length > AGENT_ID_MAX) throw invalid(`agent_id tối đa ${AGENT_ID_MAX} ký tự`);
      if (RESERVED_NAMES.test(id)) throw invalid(`agent_id ${id} là tên thiết bị Windows, không dùng được`);
      const roster = store.getRoster();
      const cur = roster.agents.find((a) => a.agent_id === id);
      const over = loadRosterOverride();
      let rec;
      if (cur) {
        if ('department' in fields && fields.department !== cur.department) throw invalid('Không được đổi department');
        rec = {};
        for (const k of ['display_name', 'title', 'color', 'desk', 'model', 'enabled']) if (k in fields) rec[k] = fields[k];
        if (!Object.keys(rec).length) throw invalid('Không có gì để sửa');
        const resulting = { ...cur, ...rec };
        if (resulting.enabled !== false) {
          const clash = roster.agents.find((a) => a.agent_id !== id && a.desk === resulting.desk && a.enabled !== false);
          if (clash) throw conflict(`Bàn ${resulting.desk} đã có ${clash.agent_id}, đổi bàn rồi thử lại`);
        }
        const prev = over.find((o) => o.agent_id === id);
        rec = { ...(prev ?? {}), ...rec, agent_id: id };
      } else {
        if (typeof fields.department !== 'string' || !store.listDepartments().some((d) => d.id === fields.department)) {
          throw invalid('department không có trong danh sách phòng ban');
        }
        if (typeof fields.display_name !== 'string' || !fields.display_name.trim()) throw invalid('Thiếu display_name');
        let desk = fields.desk;
        if (desk === undefined) {
          const used = new Set(roster.agents.filter((a) => a.enabled !== false).map((a) => a.desk));
          desk = 0;
          while (used.has(desk)) desk += 1;
        } else if (roster.agents.some((a) => a.desk === desk && a.enabled !== false)) {
          throw conflict(`Bàn ${desk} đã có người`);
        }
        rec = { agent_id: id, department: fields.department, display_name: fields.display_name.trim(), desk, role: 'staff', enabled: true };
        for (const k of ['title', 'color', 'model']) if (k in fields) rec[k] = fields[k];
        if ('enabled' in fields) rec.enabled = fields.enabled;
      }
      if ('model' in rec && !MODELS.includes(rec.model)) throw invalid('model phải là haiku, sonnet hoặc opus');
      if ('enabled' in rec && typeof rec.enabled !== 'boolean') throw invalid('enabled phải là true hoặc false');
      const next = over.filter((o) => o.agent_id !== id);
      next.push(rec);
      // Kiểm trên roster hiệu lực trước khi ghi.
      const merged = roster.agents.filter((a) => a.agent_id !== id);
      merged.push({ ...(cur ?? {}), ...rec });
      const errors = check('roster', { company: roster.company, agents: merged });
      if (errors.length) throw invalid(`Nhân viên không hợp lệ: ${errors.join('; ')}`);
      writeFileAtomic(f('roster.json'), `${JSON.stringify({ agents: next }, null, 2)}\n`);
      const result = store.getRoster();
      emit('roster', copy(result));
      return result;
    },
    getDepartment(id) {
      if (!AGENT_ID_RE.test(id)) throw invalid('id phòng ban không hợp lệ');
      const p = join(root, 'company', 'departments', `${id}.json`);
      if (!existsSync(p)) throw notFound(`Không có phòng ban ${id}`);
      return assertValid('department', JSON.parse(readFileSync(p, 'utf8')));
    },
    listDepartments() {
      const dir = join(root, 'company', 'departments');
      if (!existsSync(dir)) return [];
      return readdirSync(dir).filter((n) => n.endsWith('.json')).sort()
        .map((n) => assertValid('department', JSON.parse(readFileSync(join(dir, n), 'utf8'))));
    },
  };

  const appendEvent = (ev) => appendFileSync(f('events.jsonl'), `${JSON.stringify(ev)}\n`);
  return { store, appendEvent };
}
