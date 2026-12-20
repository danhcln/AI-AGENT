// Xử lý trạng thái văn phòng bằng hàm thuần: snapshot từ /api/state và sự kiện SSE.
export function createState() {
  return { roster: null, agents: {}, goals: {}, tasks: {}, approvals: {} };
}

const byId = (list) => Object.fromEntries((list ?? []).map((x) => [x.id, x]));

export function loadSnapshot(_state, snap) {
  return {
    roster: snap.roster ?? null,
    agents: { ...(snap.agents ?? {}) },
    goals: byId(snap.goals),
    tasks: byId(snap.tasks),
    approvals: byId(snap.approvals),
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

// Trạng thái hiện tại của một agent trong roster (chưa có sự kiện thì ngoại tuyến).
export function agentStatus(state, agentId) {
  if (hasPendingApproval(state, agentId)) return 'waiting_approval';
  return state.agents[agentId]?.status ?? 'offline';
}

export function statusCounts(state) {
  const counts = {};
  for (const a of state.roster?.agents ?? []) {
    const s = agentStatus(state, a.agent_id);
    counts[s] = (counts[s] ?? 0) + 1;
  }
  return counts;
}
