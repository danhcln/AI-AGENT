// Chuyển máy dựng văn phòng của Hermes Virtual Office (MIT) sang JS thuần chạy thẳng trong trình duyệt,
// và chép ba addon của three.js 0.187.0 cần dùng. Không sửa logic: chỉ bỏ kiểu TypeScript và đổi đường import.
// Chủ sở hữu: Architect. 3D Dev chạy một lần, rồi chỉnh tiếp trong office/js/engine/ (file đã thuộc office/).
//
// Dùng:
//   sh scripts/fetch-research.sh hermes-virtual-office     (Windows: scripts\fetch-research.ps1 hermes-virtual-office)
//   node scripts/port-engine.mjs --three <thư mục gói npm three 0.187.0> [--out office/js/engine]
// Cần Node có module.stripTypeScriptTypes (Node 22.13+ hoặc 24).
import { stripTypeScriptTypes } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };

const SRC = resolve(ROOT, opt('--src', join('research', 'hermes-virtual-office', 'src', 'lib', 'office')));
const OUT = resolve(ROOT, opt('--out', join('office', 'js', 'engine')));
const THREE_PKG = opt('--three', null);
const VENDOR = resolve(ROOT, 'office', 'vendor');
const HERMES_COMMIT = '1d23350d7df734b551bea52167d02aeaf23158e2';

// db.ts (node:sqlite) và dummy-roster.ts là phần máy chủ / dữ liệu mẫu, không dùng.
const SKIP = new Set(['db.ts', 'dummy-roster.ts']);
const ADDONS = ['controls/OrbitControls.js', 'renderers/CSS2DRenderer.js', 'geometries/RoundedBoxGeometry.js'];

if (!existsSync(SRC)) { console.error(`Không thấy ${SRC}. Chạy fetch-research trước.`); process.exit(1); }
mkdirSync(OUT, { recursive: true });

function rewrite(code, depthToVendor) {
  return code
    .replace(/from 'three'/g, `from '${depthToVendor}three.module.js'`)
    .replace(/from 'three\/examples\/jsm\/([\w/]+)\.js'/g, `from '${depthToVendor}addons/$1.js'`)
    .replace(/from '\.\/([\w-]+)'/g, "from './$1.js'")
    .replace(/^import type .*$/gm, '');
}

const vendorFromOut = '../../vendor/'; // office/js/engine -> office/vendor
let n = 0;
for (const f of readdirSync(SRC).filter((f) => f.endsWith('.ts') && !SKIP.has(f))) {
  const ts = readFileSync(join(SRC, f), 'utf8');
  let js = stripTypeScriptTypes(ts, { mode: 'transform' });
  js = rewrite(js, vendorFromOut);
  const head = `// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/${f} @ ${HERMES_COMMIT}\n// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.\n`;
  writeFileSync(join(OUT, f.replace(/\.ts$/, '.js')), head + js);
  n++;
}
console.log(`engine: ${n} file -> ${OUT}`);

if (THREE_PKG) {
  for (const a of ADDONS) {
    const src = resolve(THREE_PKG, 'examples', 'jsm', a);
    const dst = join(VENDOR, 'addons', a);
    mkdirSync(dirname(dst), { recursive: true });
    const code = readFileSync(src, 'utf8').replace(/from 'three'/g, `from '${'../'.repeat(a.split('/').length)}three.module.js'`);
    writeFileSync(dst, code);
  }
  console.log(`addons: ${ADDONS.length} file -> ${join(VENDOR, 'addons')}`);
}
