// Máy chủ HTTP + SSE chỉ nghe 127.0.0.1. Chủ sở hữu: Backend.
// Route theo contracts/interfaces.md mục 1.3.
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { existsSync, realpathSync, statSync, createReadStream } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { fingerprint } from '../contracts/index.mjs';
import { StoreError } from './store.mjs';
import { createResults } from './results.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary',
};
const MAX_BODY = 1024 * 1024;
const MAX_BODY_CHAIRMAN = 64 * 1024; // route quản lý P4
const AGENT_ID_RE = /^[a-z][a-z0-9-]*$/;
const TASK_ID_RE = /^T-[0-9]{8}-[0-9]{3,}$/;
const MAX_SSE_CLIENTS = 16;
const MAX_SSE_BACKLOG = 1024 * 1024; // byte chưa gửi được: quá ngưỡng thì đóng kết nối chậm
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'";

// Cùng mẫu với quy tắc git-push trong integration/risky-actions.json.
const PUSH_RE = /\bgit\b[^|;&]*\bpush\b/i;
const isShell = (tool) => tool === 'Bash' || tool === 'PowerShell';

// Đích của lệnh push: { remote, refs }. Không ghi remote thì là origin; không ghi ref (refs rỗng) là nhánh hiện tại.
export function pushTarget(command) {
  const seg = String(command ?? '').split(/&&|\|\||[;|&\r\n]/).find((x) => PUSH_RE.test(x));
  if (!seg) return null;
  const words = seg.trim().split(/\s+/).map((w) => w.replace(/^["']|["']$/g, ''));
  const i = words.findIndex((w) => w.toLowerCase() === 'push');
  const args = words.slice(i + 1).filter((w) => w && !w.startsWith('-'));
  const remote = (args[0] ?? 'origin').toLowerCase();
  const refs = args.slice(1).map((r) => {
    const dst = r.replace(/^\+/, '').split(':').pop();
    return dst.replace(/^refs\/(?:heads|tags)\//, '');
  }).filter(Boolean);
  return { remote, refs };
}
// Cùng remote và (một bên không ghi ref, hoặc có ref chung) thì coi là cùng một lần push.
function sameTarget(a, b) {
  if (!a || !b || a.remote !== b.remote) return false;
  if (!a.refs.length || !b.refs.length) return true;
  return a.refs.some((r) => b.refs.includes(r));
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createHttpServer({ backend, officeDir, mapHook, workspaceDir = null }) {
  const { store, bus } = backend;
  const results = workspaceDir ? createResults({ workspaceDir, store }) : null;
  const sseClients = new Set();
  const sockets = new Set();
  const officeReal = existsSync(officeDir) ? realpathSync(officeDir) : null;

  const allowedHosts = () => [`127.0.0.1:${backend.port}`, `localhost:${backend.port}`];

  const same = (given, expected) => {
    if (!expected) return false;
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  };

  // Trả 'chairman' (token Chủ tịch), 'agent' (token agent, chỉ /hook và /api/guard/check) hoặc null.
  function tokenRole(req, url) {
    const h = req.headers.authorization || '';
    const given = h.startsWith('Bearer ') ? h.slice(7).trim() : (url.searchParams.get('token') || '');
    if (same(given, backend.token)) return 'chairman';
    if (same(given, backend.agentToken)) return 'agent';
    return null;
  }
  const AGENT_ROUTES = new Set(['POST /hook', 'POST /api/guard/check']);

  function sendJson(res, status, body) {
    const text = JSON.stringify(body);
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text),
      'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    });
    res.end(text);
  }

  // lenient: thân hỏng hoặc không phải object thì trả null thay vì lỗi (dùng cho /hook, luôn trả 200).
  function readJson(req, { lenient = false, max = MAX_BODY } = {}) {
    return new Promise((ok, fail) => {
      let size = 0;
      const chunks = [];
      let tooBig = false;
      req.on('data', (c) => {
        size += c.length;
        if (size > max) {
          if (!tooBig) { tooBig = true; chunks.length = 0; fail(new HttpError(413, 'Nội dung quá lớn')); } // phần còn lại bị bỏ
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => {
        if (tooBig) return;
        if (!chunks.length) { ok({}); return; }
        try {
          const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (v === null || typeof v !== 'object' || Array.isArray(v)) {
            if (lenient) ok(null); else fail(new HttpError(400, 'Cần một đối tượng JSON'));
            return;
          }
          ok(v);
        } catch { if (lenient) ok(null); else fail(new HttpError(400, 'JSON không hợp lệ')); }
      });
      req.on('error', fail);
    });
  }

  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method không được phép');
    if (!officeReal) throw new HttpError(404, 'Không có thư mục office');
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Đường dẫn sai'); }
    if (rel.includes('\0') || rel.includes('\\') || rel.split('/').includes('..')) throw new HttpError(403, 'Đường dẫn bị chặn');
    if (rel.endsWith('/')) rel += 'index.html';
    const full = resolve(officeDir, `.${rel}`);
    if (full !== officeDir && !full.startsWith(resolve(officeDir) + sep)) throw new HttpError(403, 'Đường dẫn bị chặn');
    if (!existsSync(full)) throw new HttpError(404, 'Không tìm thấy');
    const real = realpathSync(full); // chặn symlink thoát ra ngoài
    if (!real.startsWith(officeReal + sep)) throw new HttpError(403, 'Đường dẫn bị chặn');
    const st = statSync(real);
    if (!st.isFile()) throw new HttpError(404, 'Không tìm thấy');
    res.writeHead(200, {
      'content-type': MIME[extname(real).toLowerCase()] || 'application/octet-stream',
      'content-length': st.size, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': CSP,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(real).pipe(res);
  }

  function openSse(req, res) {
    if (sseClients.size >= MAX_SSE_CLIENTS) throw new HttpError(503, 'Quá nhiều kết nối SSE');
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive', 'x-content-type-options': 'nosniff',
    });
    let off = () => {};
    let beat = null;
    const client = {
      res,
      close() {
        if (beat) clearInterval(beat);
        off();
        sseClients.delete(client);
      },
    };
    sseClients.add(client);
    const write = (text) => {
      if (res.writableLength > MAX_SSE_BACKLOG) { client.close(); res.destroy(); return; }
      res.write(text);
    };
    const send = (type, data) => write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    write(': ok\n\n');
    for (const ev of Object.values(bus.latestStatuses())) send('status', ev);
    off = bus.subscribe(({ type, payload }) => send(type, payload));
    beat = setInterval(() => write(': ping\n\n'), 15000);
    beat.unref();
    req.on('close', client.close);
  }

  // Yêu cầu push còn hiệu lực (đang chờ, hoặc đã duyệt chưa chạy) của cùng việc (không có việc: cùng phiên),
  // khác lệnh nhưng cùng đích (remote + nhánh).
  function openPushApproval(taskId, sessionId, fp, target) {
    return store.listApprovals().find((a) => (a.status === 'pending' || a.status === 'approved')
      && a.action.fingerprint !== fp
      && (taskId ? a.task_id === taskId : a.session_id === sessionId)
      && isShell(a.action.tool_name) && sameTarget(target, pushTarget(a.action.summary))) ?? null;
  }

  async function route(req, res, url) {
    const { pathname } = url;
    const m = req.method;
    if (!pathname.startsWith('/api/') && pathname !== '/hook') return serveStatic(req, res, pathname);
    if (pathname === '/api/health' && m === 'GET') return sendJson(res, 200, { ok: true });
    const role = tokenRole(req, url);
    if (!role) throw new HttpError(401, 'Thiếu hoặc sai token');
    if (role === 'agent' && !AGENT_ROUTES.has(`${m} ${pathname}`)) throw new HttpError(403, 'Token agent không được gọi route này');

    if (pathname === '/api/roster' && m === 'GET') return sendJson(res, 200, store.getRoster());
    if (pathname === '/api/state' && m === 'GET') {
      return sendJson(res, 200, {
        roster: store.getRoster(), agents: bus.latestStatuses(), goals: store.listGoals(),
        tasks: store.listTasks(), approvals: store.listApprovals(), usage: store.getUsage(),
      });
    }
    if (pathname === '/api/goals') {
      if (m === 'GET') return sendJson(res, 200, store.listGoals());
      if (m === 'POST') {
        const body = await readJson(req);
        if (typeof body.text !== 'string' || !body.text.trim()) throw new HttpError(400, 'Thiếu text');
        return sendJson(res, 201, store.createGoal(body.text));
      }
    }
    if (pathname === '/api/tasks' && m === 'POST') {
      return sendJson(res, 201, store.createDirectTask(await readJson(req, { max: MAX_BODY_CHAIRMAN })));
    }
    const tm = pathname.match(/^\/api\/tasks\/([^/]+)$/);
    if (tm && m === 'PATCH') {
      if (!TASK_ID_RE.test(tm[1])) throw new HttpError(400, 'Mã việc không hợp lệ');
      return sendJson(res, 200, store.setTaskByChairman(tm[1], await readJson(req, { max: MAX_BODY_CHAIRMAN })));
    }
    if (pathname === '/api/logs' && m === 'GET') {
      const lim = url.searchParams.get('limit');
      if (lim !== null && !/^[0-9]+$/.test(lim)) throw new HttpError(400, 'limit không hợp lệ');
      return sendJson(res, 200, store.listLogs({
        task_id: url.searchParams.get('task_id') || undefined, agent_id: url.searchParams.get('agent_id') || undefined,
        limit: lim === null ? undefined : Number(lim),
      }));
    }
    // Kết quả (chỉ đọc, chỉ token Chủ tịch: token agent đã bị chặn ở trên). Xem backend/results.mjs.
    if (pathname === '/api/results' && m === 'GET') {
      if (!results) throw new HttpError(404, 'Không có thư mục workspace');
      return sendJson(res, 200, results.list());
    }
    if (pathname === '/api/results/file' && m === 'GET') {
      if (!results) throw new HttpError(404, 'Không có thư mục workspace');
      return sendJson(res, 200, results.read(url.searchParams.get('goal_id'), url.searchParams.get('path')));
    }
    if (pathname === '/api/usage' && m === 'GET') return sendJson(res, 200, store.getUsage());
    if (pathname === '/api/kpi' && m === 'GET') {
      const d = url.searchParams.get('days');
      return sendJson(res, 200, store.kpi(d === null ? {} : { days: /^[0-9]+$/.test(d) ? Number(d) : NaN }));
    }
    const mm = pathname.match(/^\/api\/memory\/([^/]+)$/);
    if (mm && (m === 'GET' || m === 'PUT')) {
      const id = mm[1];
      if (!AGENT_ID_RE.test(id)) throw new HttpError(400, 'agent_id không hợp lệ');
      if (!store.getRoster().agents.some((a) => a.agent_id === id)) throw new HttpError(404, `Không có agent ${id}`);
      if (m === 'GET') return sendJson(res, 200, { agent_id: id, text: store.getMemory(id) });
      const body = await readJson(req, { max: MAX_BODY_CHAIRMAN });
      if (typeof body.text !== 'string') throw new HttpError(400, 'Thiếu text');
      store.setMemory(id, body.text);
      return sendJson(res, 200, { agent_id: id, text: store.getMemory(id) });
    }
    if (pathname === '/api/roster/agents' && m === 'POST') {
      const body = await readJson(req, { max: MAX_BODY_CHAIRMAN });
      if ('enabled' in body || 'role' in body) throw new HttpError(400, 'Thêm nhân viên không nhận enabled hoặc role');
      if (store.getRoster().agents.some((a) => a.agent_id === body.agent_id)) throw new HttpError(409, `agent_id ${body.agent_id} đã tồn tại`);
      return sendJson(res, 201, store.upsertAgent(body));
    }
    const rm = pathname.match(/^\/api\/roster\/agents\/([^/]+)$/);
    if (rm && m === 'PATCH') {
      if (!AGENT_ID_RE.test(rm[1])) throw new HttpError(400, 'agent_id không hợp lệ');
      const body = await readJson(req, { max: MAX_BODY_CHAIRMAN });
      if ('agent_id' in body && body.agent_id !== rm[1]) throw new HttpError(400, 'Không được đổi agent_id');
      if (!store.getRoster().agents.some((a) => a.agent_id === rm[1])) throw new HttpError(404, `Không có agent ${rm[1]}`);
      return sendJson(res, 200, store.upsertAgent({ ...body, agent_id: rm[1] }));
    }
    if (pathname === '/api/tasks' && m === 'GET') {
      return sendJson(res, 200, store.listTasks({ goal_id: url.searchParams.get('goal_id') || undefined, status: url.searchParams.get('status') || undefined }));
    }
    if (pathname === '/api/approvals' && m === 'GET') {
      return sendJson(res, 200, store.listApprovals({ status: url.searchParams.get('status') || undefined }));
    }
    const dm = pathname.match(/^\/api\/approvals\/([A-Za-z0-9-]+)\/decision$/);
    if (dm && m === 'POST') {
      const body = await readJson(req);
      return sendJson(res, 200, store.decideApproval(dm[1], body.decision, 'chu-tich'));
    }
    if (pathname === '/api/guard/check' && m === 'POST') {
      const b = await readJson(req);
      if (typeof b.session_id !== 'string' || !b.session_id.trim() || typeof b.tool_name !== 'string' || !b.tool_name) {
        throw new HttpError(400, 'Thiếu session_id hoặc tool_name');
      }
      const input = b.tool_input && typeof b.tool_input === 'object' ? b.tool_input : {};
      const fp = fingerprint(b.tool_name, input);
      const used = store.consumeApproval({ session_id: b.session_id, fingerprint: fp });
      if (used) return sendJson(res, 200, { decision: 'allow', approval_id: used.id, reason: `Đã được Chủ tịch duyệt (${used.id})` });
      const info = store.lookupSession(b.session_id);
      // L5: mỗi lần push chỉ hỏi duyệt một lần. Việc đã có một yêu cầu push đang chờ hoặc đã duyệt mà chưa chạy
      // thì không tạo yêu cầu push thứ hai; trả lại mã cũ để agent dừng (đang chờ) hoặc chạy đúng lệnh đã duyệt.
      const target = isShell(b.tool_name) ? pushTarget(input.command) : null;
      if (target) {
        const prev = openPushApproval(info?.task_id ?? null, b.session_id, fp, target);
        if (prev) {
          const reason = prev.status === 'pending'
            ? `Đã có yêu cầu push ${prev.id} đang chờ Chủ tịch duyệt; không gửi lệnh push khác, kết thúc lượt và chờ quyết định`
            : `Chủ tịch đã duyệt push ${prev.id} cho đúng lệnh: ${prev.action.summary}. Chạy lại đúng lệnh đó, không đổi lệnh`;
          return sendJson(res, 200, { decision: 'deny', approval_id: prev.id, reason });
        }
      }
      const a = store.createApproval({
        task_id: info?.task_id ?? null, agent_id: info?.agent_id ?? 'ceo', session_id: b.session_id,
        tool_name: b.tool_name, tool_input: input, reason: b.reason ?? '',
      });
      return sendJson(res, 200, { decision: 'deny', approval_id: a.id, reason: `Đang chờ Chủ tịch duyệt (${a.id})` });
    }
    if (pathname === '/api/events' && m === 'GET') return openSse(req, res);
    if (pathname === '/hook' && m === 'POST') {
      const payload = await readJson(req, { lenient: true });
      try {
        if (mapHook && payload) {
          const events = mapHook(payload, { lookupSession: store.lookupSession, getTask: store.getTask });
          for (const ev of events || []) {
            try { bus.publish('status', ev); } catch (e) { console.error('Hook: sự kiện sai schema:', e.message); }
          }
        }
      } catch (e) { console.error('Hook: lỗi mapHook:', e.message); }
      return sendJson(res, 200, {});
    }
    throw new HttpError(404, 'Không có route');
  }

  const server = createServer(async (req, res) => {
    try {
      if (!allowedHosts().includes(String(req.headers.host || '').toLowerCase())) throw new HttpError(403, 'Host không được phép');
      const origin = req.headers.origin;
      if (origin !== undefined && !allowedHosts().map((h) => `http://${h}`).includes(String(origin).toLowerCase())) {
        throw new HttpError(403, 'Origin không được phép');
      }
      const url = new URL(req.url, 'http://127.0.0.1');
      await route(req, res, url);
    } catch (e) {
      if (res.headersSent) { res.end(); return; }
      let status = e.status || 500;
      if (e instanceof StoreError) status = { INVALID: 400, NOT_FOUND: 404, CONFLICT: 409 }[e.code] || 500;
      if (status === 500) console.error('Lỗi máy chủ:', e);
      sendJson(res, status, { error: status === 500 ? 'Lỗi máy chủ' : e.message });
    }
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });

  return {
    server,
    closeAll() {
      for (const c of [...sseClients]) { c.close(); c.res.end(); }
      for (const s of sockets) s.destroy();
    },
  };
}
