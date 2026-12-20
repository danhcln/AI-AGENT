// Điểm khởi động duy nhất: một tiến trình Node chạy backend, orchestrator và phục vụ office/.
// Chủ sở hữu: Architect. Các module được nối theo contracts/interfaces.md.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const demo = process.argv.includes('--demo');

async function load(rel) {
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  return import(pathToFileURL(p).href);
}

const backendMod = await load('backend/index.mjs');
if (!backendMod) {
  console.error('Chưa có backend/index.mjs (phase P1). Chưa thể khởi động.');
  process.exit(1);
}
const integrationMod = await load('integration/hook-mapper.mjs');
const orchestratorMod = demo ? null : await load('orchestrator/index.mjs');

const backend = await backendMod.createBackend({
  root,
  dataDir: join(root, 'data'),
  officeDir: join(root, 'office'),
  host: '127.0.0.1',
  port: Number(process.env.COMPANY_PORT || 4317),
  demo,
  mapHook: integrationMod?.mapHook ?? null,
});
await backend.start();

let orchestrator = null;
if (orchestratorMod && !backend.agentToken) {
  console.error('Backend chưa có agentToken (F-02): không chạy orchestrator để agent không nhận token Chủ tịch.');
} else if (orchestratorMod) {
  orchestrator = orchestratorMod.createOrchestrator({
    root,
    store: backend.store,
    bus: backend.bus,
    // Agent chỉ nhận token agent (F-02). Backend cũ chưa có agentToken thì dừng hẳn, không dùng token Chủ tịch.
    token: backend.agentToken,
    port: backend.port,
  });
  await orchestrator.start();
}

console.log(`Văn phòng: http://127.0.0.1:${backend.port}/?token=${backend.token}`);
if (demo) console.log('Chế độ demo: không gọi Claude.');
else if (!orchestrator) console.log('Chưa có orchestrator/index.mjs (phase P2): chỉ xem văn phòng.');

const shutdown = async () => {
  await orchestrator?.stop();
  await backend.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
