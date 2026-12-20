// Xử lý trạng thái văn phòng bằng hàm thuần: snapshot từ /api/state và sự kiện SSE.
export function createState() {
  return { roster: null, agents: {}, goals: {}, tasks: {}, approvals: {}, usage: null };
}

const byId = (list) => Object.fromEntries((list ?? []).map((x) => [x.id, x]));

export function loadSnapshot(_state, snap) {
  return {
    roster: snap.roster ?? null,
    agents: { ...(snap.agents ?? {}) },
    goals: byId(snap.goals),
    tasks: byId(snap.tasks),
    approvals: byId(snap.approvals),
    usage: snap.usage ?? null,
  };
}

// Trả về { state, effects }. effects: [{ kind: 'envelope', from, to, linkKind }]
export function applyEvent(state, evt) {
  const { type, payload } = evt ?? {};
  if (!payload || typeof payload !== 'object') return { state, effects: [] };
  switch (type) {
    case 'status': {
      if (!payload.agent_id) return { state, effects: [] };
      const effects = [];
      if (payload.link?.from && payload.link?.to) {
        effects.push({ kind: 'envelope', from: payload.link.from, to: payload.link.to, linkKind: payload.link.kind });
      }
      return { state: { ...state, agents: { ...state.agents, [payload.agent_id]: payload } }, effects };
    }
    case 'goal':
      return { state: { ...state, goals: { ...state.goals, [payload.id]: payload } }, effects: [] };
    case 'task':
      return { state: { ...state, tasks: { ...state.tasks, [payload.id]: payload } }, effects: [] };
    case 'approval':
      return { state: { ...state, approvals: { ...state.approvals, [payload.id]: payload } }, effects: [] };
    case 'usage':
      return { state: { ...state, usage: payload }, effects: [] };
    case 'roster':
      return Array.isArray(payload.agents) ? { state: { ...state, roster: payload }, effects: [] } : { state, effects: [] };
    default:
      return { state, effects: [] };
  }
}

export function pendingApprovals(state) {
  return Object.values(state.approvals)
    .filter((a) => a.status === 'pending')
    .sort((a, b) => String(a.requested_at).localeCompare(String(b.requested_at)));
}

export function sortedGoals(state) {
  return Object.values(state.goals).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export function tasksByGoal(state, goalId) {
  return Object.values(state.tasks)
    .filter((t) => t.goal_id === goalId)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id));
}

// Agent có Approval `pending` luôn hiện `waiting_approval`, cho đến khi Chủ tịch quyết định;
// sự kiện `working` đến muộn của cùng agent không được ghi đè.
export function hasPendingApproval(state, agentId) {
  return Object.values(state.approvals).some((a) => a.agent_id === agentId && a.status === 'pending');
}

// Trạng thái hiện tại của một agent. Chưa có sự kiện: agent trong roster đang bật (`enabled` khác false)
// là rảnh; chỉ ngoại tuyến khi máy chủ báo `offline` hoặc agent không có / đã tắt trong roster.
export function agentStatus(state, agentId) {
  if (hasPendingApproval(state, agentId)) return 'waiting_approval';
  const ev = state.agents[agentId]?.status;
  if (ev) return ev;
  const a = (state.roster?.agents ?? []).find((x) => x && x.agent_id === agentId);
  return a && a.enabled !== false ? 'idle' : 'offline';
}

export function statusCounts(state) {
  const counts = {};
  for (const a of state.roster?.agents ?? []) {
    const s = agentStatus(state, a.agent_id);
    counts[s] = (counts[s] ?? 0) + 1;
  }
  return counts;
}

// Thông báo cấp hệ thống hiện trên đầu trang (L5: chạm trần lượt chạy trong ngày khó nhận ra).
// Chuỗi khớp DAILY_BUDGET trong orchestrator/index.mjs (văn phòng không nhập mã orchestrator).
export const DAILY_BUDGET_PREFIX = 'Đạt ngân sách lượt chạy trong ngày';

// -> [{ kind: 'budget' | 'rate_limited', agent_id, text }], thông báo trần ngày đứng đầu.
export function systemNotices(state) {
  const out = [];
  for (const [id, ev] of Object.entries(state.agents ?? {})) {
    if (ev?.status !== 'rate_limited' || ev.source !== 'orchestrator') continue;
    const detail = String(ev.detail ?? '');
    if (detail.startsWith(DAILY_BUDGET_PREFIX)) {
      out.unshift({ kind: 'budget', agent_id: id, text: `Đã chạm trần lượt chạy hôm nay ${detail.slice(DAILY_BUDGET_PREFIX.length).trim() || '.'}`.trim() });
    } else {
      out.push({ kind: 'rate_limited', agent_id: id, text: `Hết hạn mức Claude (${id}). ${detail}`.trim() });
    }
  }
  return out;
}
