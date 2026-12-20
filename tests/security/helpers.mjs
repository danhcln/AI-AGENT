// Tiện ích dùng chung cho bài kiểm thử bảo mật. Chủ sở hữu: QA & Security.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createBackend } from '../../backend/index.mjs';

export function tempRoot() {
  const base = mkdtempSync(join(tmpdir(), 'qa-sec-'));
  const root = join(base, 'root');
  const officeDir = join(root, 'office');
  mkdirSync(officeDir, { recursive: true });
  writeFileSync(join(officeDir, 'index.html'), '<h1>office</h1>');
  writeFileSync(join(root, 'secret.txt'), 'secret');
  return { base, root, officeDir, dataDir: join(root, 'data') };
}

export async function startBackend(extra = {}) {
  const s = tempRoot();
  const b = await createBackend({ root: s.root, dataDir: s.dataDir, officeDir: s.officeDir, port: 0, ...extra });
  await b.start();
  return { b, s };
}

// Gửi yêu cầu thô (đường dẫn không bị chuẩn hóa), có thể đặt Host/Origin tùy ý.
export function raw(b, { method = 'GET', path = '/', headers = {}, body, token = true, host } = {}) {
  return new Promise((ok, fail) => {
    const h = { host: host ?? `127.0.0.1:${b.port}`, ...headers };
    if (token === true) h.authorization = `Bearer ${b.token}`;
    else if (typeof token === 'string') h.authorization = `Bearer ${token}`;
    let data;
    if (body !== undefined) { data = typeof body === 'string' ? body : JSON.stringify(body); h['content-type'] = 'application/json'; }
    const req = request({ host: '127.0.0.1', port: b.port, method, path, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* không phải JSON */ }
        ok({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', fail);
    req.end(data);
  });
}
