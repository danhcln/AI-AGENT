// Chạy mọi file *.test.mjs trong các thư mục được truyền vào bằng node --test.
// Thư mục chưa tồn tại hoặc chưa có bài kiểm thử thì bỏ qua, để khung repo luôn chạy được.
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const SKIP = new Set(['node_modules', 'research', 'data', 'workspace', '.git']);
function collect(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) collect(p, out);
    else if (name.endsWith('.test.mjs')) out.push(p);
  }
  return out;
}

const dirs = process.argv.slice(2);
const files = dirs.filter((d) => existsSync(d)).flatMap((d) => collect(d, []));
if (files.length === 0) {
  console.log(`Không có bài kiểm thử trong: ${dirs.join(', ')}`);
  process.exit(0);
}
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
