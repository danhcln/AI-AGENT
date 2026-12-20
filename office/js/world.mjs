// Nối dữ liệu thật của công ty (roster, AgentStatusEvent, Goal, Task) vào máy dựng Hermes.
// Hàm thuần, không dùng DOM hay three.js: chạy được trong node:test.
import { assignDesks, DESKS, DEPARTMENT_IDS } from './engine/layout.js';
import { agentStatus } from './state.mjs';

export const MAX_AGENTS = 30;

// Trạng thái AgentStatusEvent -> trạng thái máy dựng Hermes (quyết định agent ngồi bàn hay đi nghỉ)
// và biểu tượng trên đầu. Hermes: 'working'/'blocked' ngồi bàn, 'idle' đi nghỉ.
export const STATUS_TO_ENGINE = {
  working: { engine: 'working', icon: null },
  waiting_approval: { engine: 'blocked', icon: { text: '✋ Chờ duyệt', kind: 'approval' } },
  qa_review: { engine: 'blocked', icon: { text: '🔍 Chờ QA', kind: 'qa' } },
  blocked: { engine: 'blocked', icon: { text: '⏸ Bị chặn', kind: 'blocked' } },
  rate_limited: { engine: 'blocked', icon: { text: '⏳ Hết hạn mức', kind: 'rate' } },
  error: { engine: 'blocked', icon: { text: '⚠ Lỗi', kind: 'error' } },
  done: { engine: 'idle', icon: null },
  idle: { engine: 'idle', icon: null },
  offline: { engine: 'idle', icon: null },
};

export function engineStatus(status) {
  return STATUS_TO_ENGINE[status] ?? STATUS_TO_ENGINE.offline;
}

// Agent đang làm việc trong văn phòng: `enabled` khác false, tối đa 30, theo thứ tự roster.
export function activeAgents(roster) {
  return (roster?.agents ?? []).filter((a) => a && a.agent_id && a.enabled !== false).slice(0, MAX_AGENTS);
}

// Trưởng phòng: `role: lead`; phòng không có ai `role: lead` thì người đầu tiên của phòng trong roster.
export function leadsByDepartment(agents) {
  const out = new Map();
  for (const a of agents) if (a.role === 'lead' && !out.has(a.department)) out.set(a.department, a.agent_id);
  for (const a of agents) if (!out.has(a.department)) out.set(a.department, a.agent_id);
  return out;
}

export function ceoOf(agents) {
  const leads = leadsByDepartment(agents);
  return leads.get('executive') ?? agents.find((a) => a.agent_id === 'ceo')?.agent_id ?? null;
}

// Bàn: Map agent_id -> chỉ số bàn trong DESKS (null khi hết bàn).
export function deskMap(agents) {
  const leads = new Set(leadsByDepartment(agents).values());
  return assignDesks(agents.map((a, i) => ({ name: a.agent_id, division: a.department, lead: leads.has(a.agent_id), order: Number.isInteger(a.desk) ? a.desk : 100 + i })));
}

// Toàn bộ dữ liệu cho cảnh 3D từ trạng thái văn phòng (state.mjs).
// -> { agents: [dữ liệu agent Hermes], icons: { id: {text,kind}|null }, meeting, work, desks: Map }
export function worldFromState(state) {
  const agents = activeAgents(state.roster);
  const desks = deskMap(agents);
  const leads = leadsByDepartment(agents);
  const leadSet = new Set(leads.values());
  const ceo = ceoOf(agents);
  const statusOf = new Map(agents.map((a) => [a.agent_id, agentStatus(state, a.agent_id)]));

  const out = agents.map((a) => {
    const st = statusOf.get(a.agent_id);
    const ev = state.agents?.[a.agent_id];
    return {
      name: a.agent_id,
      displayName: a.display_name ?? a.agent_id,
      role: a.agent_id === ceo ? 'ceo' : leadSet.has(a.agent_id) ? 'manager' : 'staff',
      division: a.department,
      color: a.color ?? null,
      soulExists: true,
      deskIndex: desks.get(a.agent_id) ?? null,
      status: engineStatus(st).engine,
      officeStatus: st,
      currentTaskId: ev?.task_id ?? null,
    };
  });
  const icons = Object.fromEntries(out.map((a) => [a.name, engineStatus(a.officeStatus).icon]));

  // Họp: có mục tiêu đang lập kế hoạch -> CEO và các trưởng phòng đang rảnh vào phòng họp
  // (ai đang ngồi bàn: làm việc, chờ duyệt, chờ QA, bị chặn, lỗi, hết hạn mức thì ở lại bàn).
  const planning = Object.values(state.goals ?? {}).some((g) => g.status === 'planning');
  let meeting = null;
  if (planning && ceo) {
    const participants = [ceo, ...[...leadSet].filter((id) => id !== ceo && engineStatus(statusOf.get(id)).engine === 'idle')];
    meeting = { state: 'running', participants, currentSpeaker: ceo };
  }

  return { agents: out, icons, meeting, work: { chatLive: [], cron: false, a2a: qaVisits(state, out) }, desks };
}

// Giữ cảnh họp: goal sang `running` quá nhanh (lập kế hoạch ~9 giây) thì cả đội chưa kịp tới ghế.
// Giữ tối thiểu `minMs` kể từ lúc bắt đầu họp, và tới khi mọi người đã tới ghế (lấy cái sau).
// hold = { meeting, since } | null. -> { hold, meeting }. Hàm thuần.
export const MEETING_MIN_MS = 25000;
export function holdMeeting(hold, meeting, now, arrived = () => true, minMs = MEETING_MIN_MS) {
  if (meeting) return { hold: { meeting, since: hold?.since ?? now }, meeting };
  if (hold && (now - hold.since < minMs || !arrived(hold.meeting.participants))) return { hold, meeting: hold.meeting };
  return { hold: null, meeting: null };
}

// QA đi tới bàn người làm: agent phòng `qa` đang `working` trên việc của người khác đang `qa_review`.
export function qaVisits(state, agents) {
  const byId = new Map(agents.map((a) => [a.name, a]));
  const reviewed = agents.filter((a) => a.officeStatus === 'qa_review' && a.division !== 'qa');
  const out = [];
  const taken = new Set();
  for (const qa of agents.filter((a) => a.division === 'qa' && a.officeStatus === 'working')) {
    const taskId = qa.currentTaskId;
    const task = taskId ? state.tasks?.[taskId] : null;
    let peer = null;
    if (task?.agent && task.agent !== qa.name && byId.has(task.agent)) peer = byId.get(task.agent);
    if (!peer && taskId) peer = reviewed.find((a) => a.currentTaskId === taskId) ?? null;
    if (!peer) peer = reviewed.find((a) => !taken.has(a.name)) ?? null;
    if (!peer || peer.deskIndex == null) continue;
    taken.add(peer.name);
    out.push({ agent: qa.name, peer: peer.name, peerDesk: peer.deskIndex });
  }
  return out;
}

// Phòng ban có phòng trong văn phòng 3D.
export function departmentsWithRoom() {
  return [...new Set(DESKS.map((d) => d.division))].filter((d) => DEPARTMENT_IDS.includes(d));
}
