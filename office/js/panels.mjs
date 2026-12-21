// Hàm thuần cho các bảng điều khiển (giao việc, Kanban, nhật ký, nhân sự, KPI, bộ nhớ, hạn mức).
// Không dùng DOM: chạy được trong node:test. Giao diện ở panels.js.
// Luồng và bố cục tham khảo Agent Office (MIT): NewTask, ExecutionInspector, Team; viết lại bằng JS thuần.
import { DEPARTMENT_ROOMS } from './engine/layout.js';

export const MEMORY_MAX_BYTES = 8 * 1024;
export const LOG_MAX_LINES = 500;
export const NO_DIRECT_DEPARTMENTS = ['qa', 'executive']; // F-16: QA không tự chấm việc; CEO chỉ lập kế hoạch
export const PRIORITIES = [['low', 'Thấp'], ['normal', 'Thường'], ['high', 'Cao']];
export const PRIORITY_LABELS = Object.fromEntries(PRIORITIES);
export const MODELS = ['haiku', 'sonnet', 'opus'];

// Tên phòng ban đúng như `name` trong company/departments/*.json (kiểm thử giữ hai nơi khớp nhau).
// Không tự đổi hoa thường từ nhãn phòng 3D (trước đây ra "Qa & bảo mật", "Phòng ceo").
export const DEPARTMENT_NAMES = {
  executive: 'Ban điều hành',
  engineering: 'Kỹ thuật',
  qa: 'QA và Bảo mật',
  solutions: 'Giải pháp AI',
  sales: 'Kinh doanh',
  marketing: 'Marketing',
  'customer-success': 'Chăm sóc khách hàng',
  rnd: 'Nghiên cứu và phát triển',
  finance: 'Tài chính',
  hr: 'Nhân sự',
};
const DEPT_LABELS = Object.fromEntries(DEPARTMENT_ROOMS.map((d) => [d.id, DEPARTMENT_NAMES[d.id] ?? d.label]));
export function departmentLabel(id) { return DEPT_LABELS[id] ?? id; }

// --- Giao việc ---
export function agentsOf(roster) { return (roster?.agents ?? []).filter((a) => a && a.agent_id); }

export function assignableDepartments(roster) {
  const seen = [];
  for (const a of agentsOf(roster)) if (!seen.includes(a.department) && !NO_DIRECT_DEPARTMENTS.includes(a.department)) seen.push(a.department);
  return seen.map((id) => ({ id, label: departmentLabel(id) }));
}

export function assignableAgents(roster, department) {
  return agentsOf(roster).filter((a) => a.department === department && a.enabled !== false);
}

// -> { body } hoặc { errors: [chuỗi tiếng Việt] }. Máy chủ vẫn kiểm lại và trả 400.
export function buildTaskBody(form, roster) {
  const f = form ?? {};
  const errors = [];
  const title = String(f.title ?? '').trim(), done_when = String(f.done_when ?? '').trim(), brief = String(f.brief ?? '').trim();
  if (!f.department) errors.push('Chọn phòng ban.');
  else if (NO_DIRECT_DEPARTMENTS.includes(f.department)) errors.push('Phòng này không nhận việc giao trực tiếp.');
  if (!title) errors.push('Nhập tiêu đề.');
  if (!done_when) errors.push('Nhập điều kiện hoàn thành.');
  if (f.agent_id && !assignableAgents(roster, f.department).some((a) => a.agent_id === f.agent_id)) errors.push('Nhân viên không đi làm hoặc không thuộc phòng này.');
  if (errors.length) return { errors };
  const body = { department: f.department, title, done_when, priority: f.priority || 'normal' };
  if (f.agent_id) body.agent_id = f.agent_id;
  if (brief) body.brief = brief;
  return { body };
}

// --- Kanban ---
export const KANBAN_COLUMNS = [
  { status: 'queued', label: 'Chờ' },
  { status: 'blocked', label: 'Bị chặn' },
  { status: 'running', label: 'Đang làm' },
  { status: 'qa_review', label: 'Kiểm tra' },
  { status: 'needs_rework', label: 'Cần làm lại' },
  { status: 'waiting_approval', label: 'Chờ duyệt' },
  { status: 'rate_limited', label: 'Hết lượt' },
  { status: 'done', label: 'Xong' },
  { status: 'failed', label: 'Lỗi' },
  { status: 'cancelled', label: 'Đã hủy' },
];
const PRIO_RANK = { high: 0, normal: 1, low: 2 };

export function groupKanban(tasks, { department = null } = {}) {
  const cols = Object.fromEntries(KANBAN_COLUMNS.map((c) => [c.status, []]));
  for (const t of Object.values(tasks ?? {})) {
    if (!t || !cols[t.status]) continue;
    if (department && t.department !== department) continue;
    cols[t.status].push(t);
  }
  for (const list of Object.values(cols)) {
    list.sort((a, b) => (PRIO_RANK[a.priority ?? 'normal'] - PRIO_RANK[b.priority ?? 'normal']) || String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
  }
  return cols;
}

const CANCELLABLE = ['queued', 'blocked', 'needs_rework', 'rate_limited', 'waiting_approval', 'running', 'qa_review'];
const RETRYABLE = ['failed', 'cancelled', 'needs_rework'];
// Quy tắc nút theo interfaces §6.2 (setTaskByChairman). Việc `done` không đổi được.
export function taskActions(task) {
  const s = task?.status;
  return {
    cancel: CANCELLABLE.includes(s),
    retry: RETRYABLE.includes(s),
    priority: s && s !== 'done' ? PRIORITIES.map(([v]) => v).filter((v) => v !== (task.priority ?? 'normal')) : [],
  };
}

export function patchError(status, serverMessage) {
  if (status === 409) return `Không đổi được: ${serverMessage || 'trạng thái việc không cho phép.'}`;
  return serverMessage || `Lỗi ${status}`;
}

// --- Nhật ký ---
export const LOG_KIND_LABELS = { start: 'Bắt đầu', text: 'Nói', tool: 'Công cụ', tool_result: 'Kết quả', approval: 'Phê duyệt', result: 'Xong lượt', error: 'Lỗi', system: 'Hệ thống' };

export function matchesLog(entry, { task_id = '', agent_id = '' } = {}) {
  return (!task_id || entry.task_id === task_id) && (!agent_id || entry.agent_id === agent_id);
}
export function filterLogs(list, filter) { return (list ?? []).filter((e) => matchesLog(e, filter)); }

// Thêm một dòng, giữ tối đa `max` dòng mới nhất (mới nhất ở cuối).
export function appendLog(list, entry, max = LOG_MAX_LINES) {
  const next = [...(list ?? []), entry];
  return next.length > max ? next.slice(next.length - max) : next;
}

export function formatClock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// --- Nhân sự ---
export function groupRoster(roster) {
  const out = new Map();
  for (const a of agentsOf(roster)) {
    if (!out.has(a.department)) out.set(a.department, []);
    out.get(a.department).push(a);
  }
  return [...out].map(([department, agents]) => ({ department, label: departmentLabel(department), agents }));
}

export function allDepartments(roster) {
  const ids = [...DEPARTMENT_ROOMS.map((d) => d.id)];
  for (const a of agentsOf(roster)) if (!ids.includes(a.department)) ids.push(a.department);
  return ids.map((id) => ({ id, label: departmentLabel(id) }));
}

// Chỉ gửi các trường đã đổi khi sửa (PATCH).
export function agentPatch(agent, form) {
  const out = {};
  for (const k of ['display_name', 'title', 'color', 'model']) {
    const v = form[k];
    if (v !== undefined && v !== '' && v !== agent[k]) out[k] = v;
  }
  return out;
}

export function newAgentBody(form) {
  const body = { agent_id: String(form.agent_id ?? '').trim(), department: form.department, display_name: String(form.display_name ?? '').trim() };
  for (const k of ['title', 'color', 'model']) if (form[k]) body[k] = form[k];
  return body;
}

export function agentIdError(id) {
  return /^[a-z][a-z0-9-]*$/.test(String(id ?? '')) ? null : 'agent_id chỉ gồm chữ thường, số, dấu gạch ngang và bắt đầu bằng chữ.';
}

// --- KPI ---
export function pct(v) { return v == null ? '—' : `${Math.round(v * 100)}%`; }
export function minutes(v) { return v == null ? '—' : `${Math.round(v * 10) / 10} phút`; }
// Chiều rộng thanh (0..100) theo giá trị lớn nhất của cột.
export function barWidths(rows, key) {
  const max = Math.max(0, ...rows.map((r) => Number(r[key]) || 0));
  return rows.map((r) => (max ? Math.round(((Number(r[key]) || 0) / max) * 100) : 0));
}

// --- Bộ nhớ ---
export function memoryInfo(text) {
  const bytes = new TextEncoder().encode(String(text ?? '')).length;
  return { bytes, max: MEMORY_MAX_BYTES, over: bytes > MEMORY_MAX_BYTES, label: `${(bytes / 1024).toFixed(1)} / ${MEMORY_MAX_BYTES / 1024} KB` };
}

// --- Hạn mức Claude ---
export function fmtTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return String(v);
}

// `now` (ms) để kiểm thử; giờ mở lại theo giờ máy.
// Tên hiển thị của agent theo roster; không còn trong roster thì trả về mã.
export function agentName(roster, id) {
  const a = agentsOf(roster).find((x) => x.agent_id === id);
  return a?.display_name || id;
}

export function formatUsage(usage, now = Date.now(), roster = null) {
  if (!usage) return { known: false, short: 'Hạn mức: chưa có số liệu', level: 'unknown', ratio: 0 };
  const ratio = Math.min(1, usage.runs_today / usage.max_runs_per_day);
  const rl = usage.rate_limit;
  let level = ratio >= 1 ? 'full' : ratio >= 0.8 ? 'warn' : 'ok';
  let rateText = 'Bình thường';
  let resetText = null;
  if (rl) {
    const limited = rl.status !== 'allowed' && rl.status !== 'allowed_warning';
    if (rl.status === 'allowed_warning') { level = level === 'ok' ? 'warn' : level; rateText = 'Sắp chạm giới hạn'; }
    if (limited) { level = 'full'; rateText = 'Đang bị giới hạn'; }
    if (rl.resets_at) {
      const t = new Date(rl.resets_at);
      if (!Number.isNaN(t.getTime()) && (limited || t.getTime() > now)) {
        const p = (n) => String(n).padStart(2, '0');
        resetText = `${p(t.getHours())}:${p(t.getMinutes())}`;
        if (new Date(now).toDateString() !== t.toDateString()) resetText += ` ${p(t.getDate())}/${p(t.getMonth() + 1)}`;
      }
    }
  }
  const short = `Lượt ${usage.runs_today}/${usage.max_runs_per_day}` + (level === 'full' && rl && rl.status !== 'allowed' && rl.status !== 'allowed_warning' ? ' · giới hạn' : '') + (resetText ? ` · mở lại ${resetText}` : '');
  const t = usage.tokens_today ?? { input: 0, output: 0, cache_read: 0 };
  return {
    known: true, short, level, ratio, rateText, resetText,
    runs: `${usage.runs_today}/${usage.max_runs_per_day}`,
    tokens: [['Đầu vào', fmtTokens(t.input)], ['Đầu ra', fmtTokens(t.output)], ['Đọc cache', fmtTokens(t.cache_read)]],
    running: usage.running, queued: usage.queued,
    byAgent: Object.entries(usage.by_agent ?? {}).sort((a, b) => b[1] - a[1]).map(([id, n]) => [id, n, agentName(roster, id)]),
  };
}

// Mở bảng giao việc từ 3D: phòng (id phòng = id phòng ban) hoặc agent.
export function prefillFromRoom(roomId, roster) {
  return assignableDepartments(roster).some((d) => d.id === roomId) ? { department: roomId, agent_id: '' } : null;
}
export function prefillFromAgent(agentId, roster) {
  const a = agentsOf(roster).find((x) => x.agent_id === agentId);
  if (!a || NO_DIRECT_DEPARTMENTS.includes(a.department)) return null;
  return { department: a.department, agent_id: a.enabled === false ? '' : a.agent_id };
}

// --- Kết quả: xem file đầu ra ---
export const GOAL_STATUS_LABELS = { new: 'Mới', planning: 'Đang lập kế hoạch', running: 'Đang chạy', done: 'Xong', failed: 'Lỗi', cancelled: 'Đã hủy' };

// Mục tiêu xong đứng trước, rồi mới nhất trước. filter: 'done' | 'all'.
export function sortResultGoals(goals, filter = 'done') {
  const list = (goals ?? []).filter((g) => filter === 'all' || g.status === 'done' || (g.files ?? []).length);
  return list.sort((a, b) => (a.status === 'done' ? 0 : 1) - (b.status === 'done' ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)));
}

// File nên mở sẵn: file .md có tên giống báo cáo, nếu không thì .md đầu tiên, rồi file xem được đầu tiên.
export function defaultResultFile(goal) {
  const v = (goal?.files ?? []).filter((f) => f.viewable);
  const md = v.filter((f) => /\.(md|markdown)$/i.test(f.path));
  return (md.find((f) => /bao-cao|report|tong-ket|ket-qua/i.test(f.path)) ?? md[0] ?? v[0])?.path ?? null;
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const isMarkdownPath = (p) => /\.(md|markdown)$/i.test(String(p ?? ''));

// Phần trong dòng: **đậm**, *nghiêng*/_nghiêng_, `mã`, [chữ](https://...). Trả mảng đoạn để vẽ bằng textContent.
export function parseInline(text) {
  const out = [];
  const re = /(`+)([^`]+?)\1|\*\*([^*]+?)\*\*|__([^_]+?)__|\*([^*\s][^*]*?)\*|(?<![\w])_([^_\s][^_]*?)_(?![\w])|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  const push = (t, text, extra) => { if (text) out.push({ t, text, ...extra }); };
  while ((m = re.exec(text))) {
    push('text', text.slice(last, m.index));
    if (m[2] !== undefined) push('code', m[2]);
    else if (m[3] !== undefined || m[4] !== undefined) push('b', m[3] ?? m[4]);
    else if (m[5] !== undefined || m[6] !== undefined) push('i', m[5] ?? m[6]);
    else if (/^https?:\/\//i.test(m[8])) push('link', m[7], { href: m[8] });
    else push('text', `${m[7]} (${m[8]})`); // chỉ http(s) mới thành liên kết
    last = re.lastIndex;
  }
  push('text', text.slice(last));
  return out;
}

// Markdown tối giản → khối: h, p, ul, ol, code, quote, hr, table. Không sinh HTML.
export function parseMarkdown(src) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  const cells = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => parseInline(c.trim()));
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    let m;
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(/^\s*(```|~~~)/))) {
      const fence = m[1];
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
      i++;
      blocks.push({ t: 'code', text: body.join('\n') });
      continue;
    }
    if ((m = l.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) { blocks.push({ t: 'h', level: m[1].length, inl: parseInline(m[2]) }); i++; continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { blocks.push({ t: 'hr' }); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < lines.length && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const head = cells(l);
      const rows = [];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      blocks.push({ t: 'table', head, rows });
      continue;
    }
    if (/^\s*>/.test(l)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push({ t: 'quote', inl: parseInline(body.join(' ')) });
      continue;
    }
    const li = (s) => s.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if ((m = li(l))) {
      const ordered = /\d/.test(m[2]);
      const items = [];
      while (i < lines.length && (m = li(lines[i])) && /\d/.test(m[2]) === ordered) {
        let text = m[3];
        const depth = Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
        i++;
        while (i < lines.length && lines[i].trim() && !li(lines[i]) && /^\s+/.test(lines[i])) text += ' ' + lines[i++].trim();
        const box = text.match(/^\[([ xX])\]\s+(.*)$/);
        items.push({ depth, check: box ? box[1] !== ' ' : null, inl: parseInline(box ? box[2] : text) });
      }
      blocks.push({ t: ordered ? 'ol' : 'ul', items });
      continue;
    }
    const body = [];
    while (i < lines.length && lines[i].trim() && !/^\s{0,3}(#{1,6}\s|```|~~~|>)/.test(lines[i]) && !li(lines[i]) && !/^\s*\|.*\|\s*$/.test(lines[i])) body.push(lines[i++].trim());
    if (!body.length) { body.push(l.trim()); i++; }
    blocks.push({ t: 'p', inl: parseInline(body.join(' ')) });
  }
  return blocks;
}
