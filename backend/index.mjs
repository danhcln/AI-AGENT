// Backend của công ty AI: kho dữ liệu, bus, HTTP + SSE. Chủ sở hữu: Backend.
// Giao diện: contracts/interfaces.md mục 1.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createBus } from './bus.mjs';
import { createStore } from './store.mjs';
import { createHttpServer } from './server.mjs';
import { startDemo } from './demo.mjs';

function loadToken(dataDir) {
  const p = join(dataDir, 'token');
  if (existsSync(p)) {
    const t = readFileSync(p, 'utf8').trim();
    if (/^[0-9a-f]{64}$/.test(t)) return t;
  }
  const t = randomBytes(32).toString('hex');
  writeFileSync(p, `${t}\n`, { mode: 0o600 });
  return t;
}

// Sau khi khởi động lại bus trống: agent có Approval đang pending hiện waiting_approval, agent khác idle.
function seedStatuses({ store, bus }) {
  const pending = new Set(store.listApprovals({ status: 'pending' }).map((a) => a.agent_id));
  for (const a of store.getRoster().agents) {
    if (bus.latestStatuses()[a.agent_id]) continue;
    const waiting = pending.has(a.agent_id);
    bus.publish('status', {
      v: 1, ts: new Date().toISOString(), agent_id: a.agent_id, department: a.department,
      status: waiting ? 'waiting_approval' : 'idle', task_id: null, session_id: null,
      detail: waiting ? 'Đang chờ Chủ tịch duyệt' : 'Sẵn sàng', source: 'orchestrator',
    });
  }
}

export async function createBackend({
  root, dataDir, officeDir, workspaceDir = root ? join(root, 'workspace') : null, host = '127.0.0.1', port = 4317, demo = false, mapHook = null, demoIntervalMs = 2500,
}) {
  if (host !== '127.0.0.1') throw new Error('Backend chỉ được nghe 127.0.0.1');
  mkdirSync(dataDir, { recursive: true });
  const bus = createBus();
  const { store, appendEvent } = createStore({ dataDir, root, bus });
  bus.subscribe((ev) => appendEvent(ev));
  const token = loadToken(dataDir);

  // Token agent (F-02): mỗi lần khởi động một giá trị mới, chỉ trong bộ nhớ, không ghi đĩa.
  const agentToken = randomBytes(32).toString('hex');
  const backend = { store, bus, token, agentToken, port, start: null, stop: null };
  const http = createHttpServer({ backend, officeDir, mapHook, workspaceDir });
  let stopDemo = null;

  backend.start = () => new Promise((ok, fail) => {
    http.server.once('error', fail);
    http.server.listen(port, host, () => {
      http.server.off('error', fail);
      backend.port = http.server.address().port;
      if (!demo) seedStatuses({ store, bus });
      if (demo) stopDemo = startDemo({ store, bus, intervalMs: demoIntervalMs });
      ok();
    });
  });
  backend.stop = () => new Promise((ok) => {
    stopDemo?.();
    stopDemo = null;
    if (!http.server.listening) { ok(); return; }
    http.server.close(() => ok());
    http.closeAll();
  });
  return backend;
}
