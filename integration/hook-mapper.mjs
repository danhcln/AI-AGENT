// Ánh xạ payload hook của Claude Code sang AgentStatusEvent (contracts/agent-status-event.schema.json).
// Hàm thuần, không I/O. Ý tưởng ánh xạ tham khảo `onHook` của ai-ceo-framework (office/server.mjs); mã viết lại.
import { basename } from 'node:path';

const ID_RE = /^[a-z][a-z0-9-]*$/;
const MAX_DETAIL = 200;

const cut = (s, n = MAX_DETAIL) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const validId = (s) => typeof s === 'string' && ID_RE.test(s);
const fileName = (p) => basename(String(p ?? '').replace(/\\/g, '/'));

// Mô tả ngắn một lần dùng công cụ: không bao giờ chứa nội dung file hay cả dòng lệnh.
export function describeTool(toolName, input = {}) {
  const name = String(toolName ?? 'công cụ');
  const i = input && typeof input === 'object' ? input : {};
  switch (name) {
    case 'Bash':
    case 'PowerShell': {
      const prog = String(i.command ?? '').trim().split(/\s+/)[0] ?? '';
      return prog ? `Chạy lệnh (${cut(fileName(prog), 40)})` : 'Chạy lệnh';
    }
    case 'Read': return `Đọc ${cut(fileName(i.file_path), 80)}`;
    case 'Write': return `Ghi ${cut(fileName(i.file_path), 80)}`;
    case 'Edit':
    case 'MultiEdit': return `Sửa ${cut(fileName(i.file_path), 80)}`;
    case 'NotebookEdit': return `Sửa ${cut(fileName(i.notebook_path), 80)}`;
    case 'Glob':
    case 'Grep': return 'Tìm kiếm trong dự án';
    case 'WebFetch': {
      try { return `Đọc trang ${new URL(String(i.url)).hostname}`; } catch { return 'Đọc trang web'; }
    }
    case 'WebSearch': return 'Tìm kiếm trên web';
    case 'Agent':
    case 'Task': return `Giao việc cho ${cut(i.subagent_type || 'nhân sự phụ', 60)}`;
    default: return `Dùng ${cut(name, 80)}`;
  }
}

function resolveAgent(payload, lookupSession) {
  const info = typeof lookupSession === 'function' && typeof payload.session_id === 'string'
    ? lookupSession(payload.session_id) : null;
  if (info && validId(info.agent_id)) {
    return { agent_id: info.agent_id, department: validId(info.department) ? info.department : info.agent_id, task_id: info.task_id ?? null };
  }
  if (validId(payload.agent_type)) return { agent_id: payload.agent_type, department: payload.agent_type, task_id: null };
  return { agent_id: 'ceo', department: 'executive', task_id: null };
}

// Task của session đang chờ duyệt thì PreToolUse/PostToolUse/Stop muộn không được ghi đè `waiting_approval` (L1 mục 4).
function waitingApproval(me, getTask) {
  if (typeof getTask !== 'function' || !me.task_id) return false;
  try { return getTask(me.task_id)?.status === 'waiting_approval'; } catch { return false; }
}

export function mapHook(payload, { lookupSession, getTask, now } = {}) {
  if (!payload || typeof payload !== 'object') return [];
  const me = resolveAgent(payload, lookupSession);
  if (['PreToolUse', 'PostToolUse', 'Stop'].includes(payload.hook_event_name) && waitingApproval(me, getTask)) return [];
  const ts = (now ? now() : new Date()).toISOString();
  const input = payload.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  const isDelegation = payload.tool_name === 'Agent' || payload.tool_name === 'Task';
  const make = (extra, who = me) => ({
    v: 1, ts, agent_id: who.agent_id, department: who.department, status: 'working',
    task_id: who.task_id ?? null,
    session_id: typeof payload.session_id === 'string' ? payload.session_id : null,
    source: 'hook', ...extra,
    detail: cut(extra.detail ?? ''),
  });
  const sub = validId(payload.agent_type) && payload.agent_type !== me.agent_id
    ? { agent_id: payload.agent_type, department: me.department, task_id: me.task_id } : null;

  switch (payload.hook_event_name) {
    case 'UserPromptSubmit': {
      const prompt = String(payload.prompt ?? '').trim();
      const notice = /^<[a-z-]+[ >]/i.test(prompt);
      return [make({ status: 'working', detail: notice ? 'Đang xử lý một thông báo' : cut(prompt, 120) })];
    }
    case 'PreToolUse': {
      const ev = make({ status: 'working', detail: describeTool(payload.tool_name, input) });
      if (isDelegation && validId(input.subagent_type)) {
        ev.link = { kind: 'handoff', from: me.agent_id, to: input.subagent_type };
      }
      return [ev];
    }
    case 'PostToolUse':
      return [make({ status: 'working', detail: describeTool(payload.tool_name, input) })];
    case 'PermissionRequest':
      return [make({ status: 'waiting_approval', detail: `Chờ cấp quyền: ${cut(payload.tool_name || 'công cụ', 80)}` })];
    case 'PermissionDenied':
      return [make({ status: 'blocked', detail: `Bị từ chối quyền: ${cut(payload.tool_name || 'công cụ', 80)}` })];
    case 'SubagentStart': {
      const who = sub ?? me;
      return [make({ status: 'working', detail: `${who.agent_id} bắt đầu làm việc` }, who)];
    }
    case 'SubagentStop': {
      const who = sub ?? me;
      const ev = make({ status: 'done', detail: `${who.agent_id} đã xong` }, who);
      if (sub) ev.link = { kind: 'report', from: sub.agent_id, to: me.agent_id };
      return [ev];
    }
    case 'Stop':
      return [make({ status: 'done', detail: 'Đã trả lời xong' })];
    case 'StopFailure': {
      const err = cut(typeof payload.error === 'string' ? payload.error : (payload.error_type ?? ''), 60);
      const limited = /rate.?limit|usage.?limit|quota/i.test(`${err} ${payload.error_type ?? ''}`);
      return [make({ status: limited ? 'rate_limited' : 'error', detail: limited ? 'Hết hạn mức sử dụng' : `Dừng do lỗi${err ? `: ${err}` : ''}` })];
    }
    default:
      return [];
  }
}
