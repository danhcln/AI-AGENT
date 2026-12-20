// Kho dữ liệu: một tiến trình ghi duy nhất, ghi file nguyên tử (file tạm rồi rename).
// Chủ sở hữu: Backend. Giao diện theo contracts/interfaces.md mục 1.1.
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, unlinkSync,
} from 'node:fs';
import { join } from 'node:path';
import { assertValid, check, fingerprint } from '../contracts/index.mjs';

export const MEMORY_MAX_BYTES = 8 * 1024;
const AGENT_ID_RE = /^[a-z][a-z0-9-]*$/;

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

  const save = (name, value) => writeFileAtomic(f(name), `${JSON.stringify(value, null, 2)}\n`);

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
      if (!existsSync(p)) {
        return {
          company: 'AI Solutions',
          agents: [{ agent_id: 'ceo', department: 'executive', display_name: 'CEO', title: 'Giám đốc điều hành', desk: 0 }],
        };
      }
      return assertValid('roster', JSON.parse(readFileSync(p, 'utf8')));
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
