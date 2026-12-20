// Bus sự kiện trong tiến trình. Sự kiện 'status' được kiểm schema trước khi phát.
// Chủ sở hữu: Backend. Giao diện theo contracts/interfaces.md mục 1.2.
import { assertValid } from '../contracts/index.mjs';

export const EVENT_TYPES = ['goal', 'task', 'approval', 'status', 'log', 'usage', 'roster'];

export function createBus() {
  const subs = new Set();
  const latestStatus = new Map(); // agent_id -> AgentStatusEvent mới nhất
  return {
    publish(type, payload) {
      if (!EVENT_TYPES.includes(type)) throw new Error(`Loại sự kiện không hợp lệ: ${type}`);
      if (type === 'status') {
        assertValid('agent-status-event', payload);
        latestStatus.set(payload.agent_id, payload);
      }
      const ev = { type, payload, ts: new Date().toISOString() };
      for (const fn of [...subs]) {
        try { fn(ev); } catch (e) { console.error('Bus: bộ nghe lỗi:', e.message); }
      }
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    latestStatuses: () => Object.fromEntries(latestStatus),
  };
}
