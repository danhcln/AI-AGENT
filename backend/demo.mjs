// Chế độ demo: phát AgentStatusEvent giả theo roster để xem văn phòng, không cần orchestrator.
// Chủ sở hữu: Backend.
const CYCLE = ['working', 'working', 'qa_review', 'waiting_approval', 'idle', 'blocked', 'done', 'rate_limited', 'error', 'idle'];
const DETAIL = {
  working: 'Đang làm việc (demo)', qa_review: 'Đang kiểm tra chất lượng (demo)', waiting_approval: 'Chờ Chủ tịch duyệt (demo)',
  idle: 'Rảnh (demo)', blocked: 'Bị chặn (demo)', done: 'Xong việc (demo)', rate_limited: 'Chạm giới hạn hạn mức (demo)',
  error: 'Có lỗi (demo)',
};

export function startDemo({ store, bus, intervalMs = 2500 }) {
  const agents = store.getRoster().agents;
  const emit = (a, status, link) => bus.publish('status', {
    v: 1, ts: new Date().toISOString(), agent_id: a.agent_id, department: a.department, status,
    task_id: null, session_id: null, detail: DETAIL[status] || 'Demo', source: 'demo', ...(link ? { link } : {}),
  });
  agents.forEach((a) => emit(a, 'idle'));
  let tick = 0;
  const timer = setInterval(() => {
    tick += 1;
    const i = tick % agents.length;
    const a = agents[i];
    const status = CYCLE[(tick + i) % CYCLE.length];
    const next = agents[(i + 1) % agents.length];
    // Mỗi lần chuyển sang working thì có phong bì giao việc tới bàn kế tiếp.
    const link = status === 'working' && next !== a ? { kind: 'handoff', from: a.agent_id, to: next.agent_id } : undefined;
    emit(a, status, link);
  }, intervalMs);
  return () => clearInterval(timer);
}
