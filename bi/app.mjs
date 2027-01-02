// Mở cửa sổ riêng của trợ lý Bi: node bi/app.mjs [--no-window] [--data <thư mục>]
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.mjs';
import { createReader } from './zalo.mjs';
import { createBrain } from './brain.mjs';
import { createBiServer } from './server.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dataArg = process.argv.indexOf('--data');
const dir = dataArg > 0 && process.argv[dataArg + 1] ? process.argv[dataArg + 1] : join(root, 'data', 'bi');
const instanceFile = join(dir, 'instance.json');
// Token nằm sau dấu # nên không được gửi lên máy chủ hay ghi vào log.
const urlOf = ({ port, token }) => `http://127.0.0.1:${port}/#${token}`;

function openWindow(url) {
  if (process.argv.includes('--no-window')) { console.log(url); return; }
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
    .map((p) => join(p, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(existsSync);
  if (!edge) { console.error('Không tìm thấy Microsoft Edge để mở cửa sổ Bi.'); process.exitCode = 1; return; }
  // Edge tự đăng nhập theo Windows rồi đồng bộ tiện ích (AdGuard...) vào hồ sơ của Bi: tiện ích mở trang riêng và đọc được cửa sổ Bi.
  // Tắt đồng bộ và tiện ích, dùng hồ sơ sạch; Edge thường ngày không bị ảnh hưởng.
  spawn(edge, [`--app=${url}`, `--user-data-dir=${join(dir, 'edge')}`, '--disable-extensions', '--disable-sync', '--window-size=1040,760', '--no-first-run', '--no-default-browser-check'], { detached: true, stdio: 'ignore' }).unref();
}

async function running() {
  try {
    const inst = JSON.parse(readFileSync(instanceFile, 'utf8'));
    const r = await fetch(`http://127.0.0.1:${inst.port}/api/health`, { headers: { authorization: `Bearer ${inst.token}` }, signal: AbortSignal.timeout(1500) });
    const h = r.ok ? await r.json() : null;
    return h?.app === 'bi' ? { ...inst, version: h.version } : null;
  } catch { return null; }
}

// Mã đã được cập nhật thì bản cũ đang chạy ngầm nhường chỗ ngay; giữ cổng và token để cửa sổ đang mở tự nối lại.
async function takeOver(inst) {
  try {
    const r = await fetch(`http://127.0.0.1:${inst.port}/api/quit`, { method: 'POST', headers: { authorization: `Bearer ${inst.token}` }, signal: AbortSignal.timeout(1500) });
    if (!r.ok) return false;
  } catch { return false; }
  for (let i = 0; i < 30; i++) {
    if (!(await running())) return true;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  return false;
}
// Ghi mã lỗi đọc Zalo để tìm nguyên nhân; không có tên người hay nội dung tin nhắn.
function logged(read) {
  const file = join(dir, 'reader.log');
  return async (q) => {
    const r = await read(q);
    const woke = r.ok && r.scan?.woke;
    if (!r.ok || woke) {
      try {
        if (existsSync(file) && statSync(file).size > 200_000) rmSync(file);
        appendFileSync(file, `${new Date().toISOString()} ${woke ? `OK đã đánh thức Zalo, ${woke.before} -> ${woke.after} phần tử trong ${woke.ms} ms` : `${r.error} ${(r.detail ?? '').replace(/\s+/g, ' ')}`}\n`);
      } catch { /* không ghi được log thì thôi */ }
    }
    return r;
  };
}

const store = createStore(dir);
const hash = createHash('sha256');
for (const f of readdirSync(join(root, 'bi')).filter((n) => n.endsWith('.mjs')).sort()) hash.update(readFileSync(join(root, 'bi', f)));
const version = hash.digest('hex').slice(0, 12);
let already = await running();
const old = already && already.version !== version ? already : null;
if (old && await takeOver(old)) already = null;
if (already) openWindow(urlOf(already));
else {
  const quit = async () => { rmSync(instanceFile, { force: true }); await server.stop(); process.exit(0); };
  const server = createBiServer({
    webDir: join(root, 'bi', 'web'), store, read: logged(createReader({ root })), version, ...(old ? { token: old.token } : {}), brain: createBrain({ workDir: join(dir, 'run') }), onIdle: quit,
  });
  await (old ? server.start(old.port).catch(() => server.start()) : server.start());
  writeFileSync(instanceFile, JSON.stringify({ port: server.port, token: server.token }), { mode: 0o600 });
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  openWindow(urlOf(server));
}
