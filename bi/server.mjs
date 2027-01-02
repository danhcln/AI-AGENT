// Máy chủ của cửa sổ Bi: chỉ nghe 127.0.0.1, API cần token, xử lý từng câu hỏi một.
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LABELS, defaultDay, describeRead, parseIntent } from './intent.mjs';
import { emptyMessage, readerMessage, withLastFrom } from './zalo.mjs';
import { asTheme } from './store.mjs';

const FILES = {
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/format.mjs': ['format.mjs', 'text/javascript'],
  '/style.css': ['style.css', 'text/css'], '/bi.svg': ['bi.svg', 'image/svg+xml'],
};
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const KEEP_READ_MS = 30 * 60 * 1000; // dữ liệu Zalo vừa đọc chỉ giữ trong RAM để trả lời câu hỏi nối tiếp

export function createBiServer({ webDir, store, read, brain, token = randomBytes(24).toString('hex'), now = () => Date.now(), onIdle = null, idleMs = 180_000, version = '' }) {
  let port = 0;
  let busy = false;
  let last = null; // { reads, at }
  const windows = new Set();
  let idleTimer = null;
  let asked = null;
  const checkIdle = () => {
    clearTimeout(idleTimer);
    if (!onIdle || windows.size || busy) return;
    const due = now() + idleMs;
    idleTimer = setTimeout(() => {
      if (windows.size || busy) return;
      // Hẹn giờ reo trễ nhiều nghĩa là máy vừa ngủ dậy: chờ thêm một lượt để cửa sổ kịp nối lại.
      if (now() - due > idleMs / 2) checkIdle(); else onIdle();
    }, idleMs);
    idleTimer.unref?.();
  };

  const authorized = (req) => {
    const a = Buffer.from(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
    const b = Buffer.from(token);
    return a.length === b.length && timingSafeEqual(a, b);
  };
  const json = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(body));
  };
  const body = async (req) => {
    let size = 0;
    const chunks = [];
    for await (const c of req) {
      size += c.length;
      if (size > 32 * 1024) throw Object.assign(new Error('Câu hỏi quá dài'), { status: 413 });
      chunks.push(c);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(new Error('JSON không hợp lệ'), { status: 400 }); }
  };

  async function answer(question, send) {
    const history = store.recent(12).slice();
    send({ type: 'question', message: store.add('user', question) });
    const intent = parseIntent(question);
    const finish = (text, extra) => send({ type: 'done', message: store.add('bi', text, extra) });
    if (intent.needsLabel) {
      asked = intent;
      return finish(`Bạn muốn Bi đọc nhãn nào? Bi chỉ đọc nhãn bạn gọi tên: ${LABELS.join(', ')}.`);
    }
    // Trả lời câu "nhãn nào" thì giữ ngày và kiểu hỏi (tóm tắt hay nhắc việc) của câu trước.
    if (asked && intent.needsZalo) {
      if (asked.mode === 'todo') intent.mode = 'todo';
      if (!intent.dayGiven) intent.day = asked.dayGiven ? asked.day : defaultDay(intent.mode);
    }
    asked = null;
    let reads = [];
    if (intent.needsZalo) {
      send({ type: 'status', text: `Bi đang đọc ${describeRead(intent)} ở nền. Bạn cứ làm việc khác nhé.` });
      for (const label of intent.labels.length ? intent.labels : ['']) {
        const r = await read({ label, day: intent.day, person: intent.person });
        if (!r.ok) return finish(readerMessage(r.error), { error: r.error });
        reads.push(withLastFrom(r));
      }
      const empty = emptyMessage(reads, describeRead(intent));
      if (empty) return finish(empty.text, empty.error ? { error: empty.error } : { source: describeRead(intent) });
      last = { reads, at: now() };
    } else if (last && now() - last.at < KEEP_READ_MS) reads = last.reads;
    send({ type: 'status', text: intent.mode === 'todo' ? 'Bi đang lọc việc cần làm' : intent.needsZalo ? 'Bi đang tóm tắt' : 'Bi đang suy nghĩ' });
    const r = await brain({ question: intent.text, mode: intent.mode, history, reads, onDelta: (text) => send({ type: 'delta', text }) });
    return finish(r.text, r.ok ? { source: intent.needsZalo ? describeRead(intent) : undefined } : { error: 'CLAUDE' });
  }

  const server = createServer(async (req, res) => {
    try {
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return json(res, 403, { error: 'Host không được phép' });
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return json(res, 403, { error: 'Origin không được phép' });
      const { pathname } = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && Object.hasOwn(FILES, pathname)) {
        const [name, type] = FILES[pathname];
        res.writeHead(200, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
        const file = readFileSync(join(webDir, name));
        // Gắn sẵn chế độ đã chọn để cửa sổ không nháy màu khi mở.
        return res.end(pathname === '/' && store.theme ? file.toString('utf8').replace('<html ', `<html data-theme="${store.theme}" `) : file);
      }
      if (!authorized(req)) return json(res, 401, { error: 'Thiếu hoặc sai token' });
      if (req.method === 'GET' && pathname === '/api/health') return json(res, 200, { ok: true, app: 'bi', version });
      // Bản mới vừa được mở: nhường chỗ, trừ khi đang trả lời dở.
      if (req.method === 'POST' && pathname === '/api/quit') {
        if (busy || !onIdle) return json(res, 409, { error: 'Bi đang trả lời dở' });
        res.on('finish', () => setImmediate(onIdle));
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && pathname === '/api/history') return json(res, 200, { messages: store.all(), busy });
      if (req.method === 'GET' && pathname === '/api/alive') {
        // Cửa sổ giữ kết nối này; đóng hết cửa sổ một lúc thì chương trình tự thoát.
        res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
        res.write('.');
        const beat = setInterval(() => res.write('.'), 20_000);
        windows.add(res);
        clearTimeout(idleTimer);
        req.on('close', () => { clearInterval(beat); windows.delete(res); checkIdle(); });
        return undefined;
      }
      if (req.method === 'PUT' && pathname === '/api/theme') {
        const { theme } = await body(req);
        if (!asTheme(theme)) return json(res, 400, { error: 'Chế độ không hợp lệ' });
        store.setTheme(theme);
        return json(res, 200, { theme });
      }
      if (req.method === 'POST' && pathname === '/api/ask') {
        const { question } = await body(req);
        if (typeof question !== 'string' || !question.trim()) return json(res, 400, { error: 'Bạn chưa nhập câu hỏi' });
        if (question.length > 4000) return json(res, 413, { error: 'Câu hỏi quá dài' });
        if (busy) return json(res, 409, { error: 'Bi đang trả lời câu trước, chờ Bi một chút nhé' });
        busy = true;
        res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
        const send = (ev) => { if (!res.destroyed) res.write(`${JSON.stringify(ev)}\n`); };
        try { await answer(question.trim(), send); } catch (e) {
          console.error('Bi: lỗi khi trả lời:', e.message);
          send({ type: 'done', message: store.add('bi', 'Bi gặp lỗi ngoài dự kiến. Bạn hỏi lại giúp Bi nhé.', { error: 'INTERNAL' }) });
        } finally { busy = false; checkIdle(); }
        return res.end();
      }
      return json(res, 404, { error: 'Không có route' });
    } catch (e) {
      if (!res.headersSent) return json(res, e.status ?? 500, { error: e.status ? e.message : 'Lỗi máy chủ' });
      return res.end();
    }
  });

  return {
    token,
    get port() { return port; },
    start: (wanted = 0) => new Promise((ok, fail) => {
      server.once('error', fail);
      server.listen(wanted, '127.0.0.1', () => { port = server.address().port; checkIdle(); ok(port); });
    }),
    stop: () => new Promise((ok) => { clearTimeout(idleTimer); server.close(ok); server.closeAllConnections(); }),
  };
}
