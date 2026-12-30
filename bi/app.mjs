// Mở cửa sổ riêng của trợ lý Bi: node bi/app.mjs [--no-window] [--data <thư mục>]
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
    return r.ok && (await r.json()).app === 'bi' ? inst : null;
  } catch { return null; }
}

const store = createStore(dir);
const already = await running();
if (already) openWindow(urlOf(already));
else {
  const quit = async () => { rmSync(instanceFile, { force: true }); await server.stop(); process.exit(0); };
  const server = createBiServer({
    webDir: join(root, 'bi', 'web'), store, read: createReader({ root }), brain: createBrain({ workDir: join(dir, 'run') }), onIdle: quit,
  });
  await server.start();
  writeFileSync(instanceFile, JSON.stringify({ port: server.port, token: server.token }), { mode: 0o600 });
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
  openWindow(urlOf(server));
}
