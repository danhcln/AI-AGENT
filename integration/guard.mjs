// Hook PreToolUse (kiểu command): chặn vùng cấm, xin Chủ tịch duyệt hành động rủi ro. Fail closed.
// Phiên Claude Code của chính Chủ tịch (không có COMPANY_TOKEN) thì không can thiệp.
// Regex không phải sandbox: với agent công ty (COMPANY_TASK_ID) lệnh shell theo DANH SÁCH CHO PHÉP (F-01/F-03).
import { readFileSync, realpathSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = dirname(HERE);
const TIMEOUT_MS = 3000;

const compile = (list) => list.map((r) => ({ ...r, re: new RegExp(r.pattern, r.flags ?? '') }));

export function loadRules(file = join(HERE, 'risky-actions.json')) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  return {
    ...raw,
    shellRules: compile(raw.shell_patterns),
    scopedBlock: compile(raw.scoped_block ?? []),
    // Chuỗi: phân biệt hoa thường (L3: cờ `i` làm `-C` khớp cả `-c`). Đối tượng {pattern, flags}: chỉ cho lệnh đơn giản.
    scopedAllow: (raw.scoped_allow ?? []).map((e) => (typeof e === 'string' ? new RegExp(e) : new RegExp(e.pattern, e.flags ?? ''))),
    protectedDirs: (raw.scoped_protected_dirs ?? []).map((x) => x.toLowerCase()),
    scopedBlockAny: new RegExp(raw.scoped_block_any ?? '(?!)'),
    writeVerbs: new RegExp(raw.write_verbs_pattern, 'i'),
  };
}

// --- Chuẩn hóa đường dẫn, không phụ thuộc hệ điều hành: `\` = `/`, không phân biệt hoa thường. ---
const isAbs = (p) => p.startsWith('/') || /^[a-z]:(\/|$)/.test(p);
const slashLow = (p) => String(p ?? '').replace(/\\/g, '/').toLowerCase();

export function normPath(p, base) {
  let s = slashLow(p);
  if (!isAbs(s)) s = `${base ?? ''}/${s}`;
  let prefix = '/';
  const drive = s.match(/^([a-z]:)(?:\/|$)/);
  if (drive) { prefix = `${drive[1]}/`; s = s.slice(2); }
  const out = [];
  for (const seg of s.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop(); else out.push(seg);
  }
  return prefix + out.join('/');
}

function zoneOf(target, root, forbidden = []) {
  const r = root.replace(/\/$/, '');
  if (target !== r && !target.startsWith(`${r}/`)) return 'outside';
  const top = target.slice(r.length + 1).split('/')[0];
  return forbidden.includes(top) ? `forbidden:${top}` : 'ok';
}

const explain = (zone, shown, verb = 'ghi') => {
  if (zone === 'outside') return `Bị chặn: ${verb} ngoài vùng được phép (${shown})`;
  if (zone.startsWith('bad:')) return `Bị chặn: đường dẫn không hợp lệ, ${zone.slice(4)} (${shown})`;
  return `Bị chặn: không được ${verb} ${zone.slice(10)}/ (${shown})`;
};

// Token bắt đầu bằng ~ $ % hoặc chứa $env: ${ %VAR% : shell sẽ nới ra thành đường dẫn khác, coi là ngoài vùng.
const BAD_TOKEN = /^[~$%]|\$env:|\$\{|%[^%\s]+%/i;

// Đoạn đường dẫn kết thúc bằng dấu chấm/dấu cách (Windows bỏ đi), tên 8.3 (~1), luồng NTFS (:), và `..` khi `noDotDot`.
function segmentProblem(low, noDotDot, allowColon = false, protectedDirs = []) {
  const segs = low.replace(/^[a-z]:(?=\/|$)/, '').split('/');
  for (const seg of segs) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { if (noDotDot) return 'có ..'; continue; }
    if (protectedDirs.includes(seg)) return `thư mục ${seg} (hook/cấu hình chạy được chương trình)`;
    if (/[. ]$/.test(seg)) return 'đoạn kết thúc bằng dấu chấm hoặc dấu cách';
    if (/~\d/.test(seg)) return 'tên rút gọn 8.3';
    if (seg.includes(':')) {
      // Lệnh git: `HEAD:refs/heads/x` là refspec, không phải luồng NTFS; nhưng `e:foo` (ổ đĩa tương đối) vẫn chặn.
      if (!allowColon) return 'luồng dữ liệu NTFS';
      if (/^[a-z]:/.test(seg)) return 'ổ đĩa tương đối';
    }
  }
  return null;
}

// Đường dẫn thật (theo symlink/junction): thư mục cha gần nhất đang tồn tại -> realpath, rồi nối phần còn lại (F-04).
function realOf(abs) {
  let head = abs;
  const tail = [];
  for (let i = 0; i < 64; i++) {
    try {
      const r = realpathSync.native(head);
      return tail.length ? join(r, ...tail.reverse()) : r;
    } catch { /* chưa tồn tại: lên một cấp */ }
    const parent = dirname(head);
    if (parent === head) return null;
    tail.push(basename(head));
    head = parent;
  }
  return null;
}

// ctx: { cwdNorm, cwdOrig, region, regionOrig }. -> 'ok' | mã vùng để `explain`.
function checkPath(p, ctx, { forbidden = [], noDotDot = false, allowColon = false, protectedDirs = [] } = {}) {
  const low = slashLow(p);
  if (BAD_TOKEN.test(low)) return 'outside';
  const prob = segmentProblem(low, noDotDot, allowColon, protectedDirs);
  if (prob) return `bad:${prob}`;
  const zone = zoneOf(normPath(p, ctx.cwdNorm), ctx.region, forbidden);
  if (zone !== 'ok') return zone;
  if (ctx.regionOrig && isAbsolute(ctx.regionOrig)) {
    const abs = isAbsolute(p) ? String(p) : (ctx.cwdOrig && isAbsolute(ctx.cwdOrig) ? resolvePath(ctx.cwdOrig, String(p)) : null);
    const realRegion = realOf(ctx.regionOrig);
    const real = abs ? realOf(abs) : null;
    if (real && realRegion) {
      const z2 = zoneOf(normPath(real, ''), normPath(realRegion, ''), forbidden);
      if (z2 !== 'ok') return z2;
    }
  }
  return 'ok';
}

// Tách lệnh theo && || ; | & và xuống dòng, bỏ qua dấu tách nằm trong chuỗi có nháy.
function splitSegments(command) {
  const cleaned = command.replace(/\d?>&(?:\d|-)?/g, ' ').replace(/&>>?/g, '>');
  const masked = cleaned.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (m) => `"${'x'.repeat(Math.max(0, m.length - 2))}"`);
  const out = [];
  let last = 0;
  const re = /&&|\|\||[;|&\r\n]/g;
  let m;
  while ((m = re.exec(masked))) {
    out.push(cleaned.slice(last, m.index));
    last = m.index + m[0].length;
  }
  out.push(cleaned.slice(last));
  return out.map((s) => s.trim()).filter(Boolean);
}

const tokensOf = (command) => command.split(/[\s"'`;|&<>()=,]+/).filter(Boolean);

// Kiểm đường dẫn của lệnh shell. scoped: kiểm mọi lệnh; không: chỉ lệnh có động từ ghi.
function shellPathViolation(command, ctx, rules, scoped) {
  const allowColon = /^git(?:\.exe)?\s/i.test(command.trim());
  for (const tok of tokensOf(command)) {
    if (tok === '$?') continue; // mã thoát của lệnh trước, vô hại
    if (tok.startsWith('-') || tok.includes('://') || /^\/[a-z]$/i.test(tok)) continue;
    const low = slashLow(tok);
    if (low === '/dev/null' || low === 'nul' || low === '/dev/stdout' || low === '/dev/stderr') continue;
    const bad = BAD_TOKEN.test(low);
    const pathLike = bad || low.includes('/') || low.includes('..') || /^[a-z]:/.test(low) || (scoped && rules.protectedDirs.includes(low));
    if (!pathLike) continue;
    const zone = checkPath(tok, ctx, { noDotDot: scoped, allowColon, protectedDirs: scoped ? rules.protectedDirs : [] });
    if (zone !== 'ok') return explain(zone, tok.slice(0, 60));
  }
  return null;
}

// `cd "<workspace của chính lượt chạy>"` là không làm gì (cwd đã là đó), nên cho qua; đích khác vẫn bị chặn (F-01).
const CD_RE = /^(?:cd|chdir|set-location|sl)\s+(?:\/d\s+)?(?:-(?:path|literalpath)\s+)?(?:"([^"]*)"|'([^']*)'|([^\s"']+))\s*$/i;
function isSelfCd(seg, ctx) {
  const m = CD_RE.exec(seg);
  if (!m || !ctx.region) return false;
  const target = m[1] ?? m[2] ?? m[3];
  if (!target || checkPath(target, ctx, { noDotDot: true }) !== 'ok') return false;
  if (normPath(target, ctx.cwdNorm) !== ctx.region) return false;
  // realpath: đường dẫn phải trỏ đúng vào cwd thật (symlink/junction khác thì không coi là không làm gì).
  if (ctx.cwdOrig && isAbsolute(ctx.cwdOrig) && isAbsolute(target)) {
    const a = realOf(target); const b = realOf(ctx.cwdOrig);
    if (a && b && normPath(a, '') !== normPath(b, '')) return false;
  }
  return true;
}

function classifyShell(command, ctx, rules, taskScoped) {
  const askRule = () => rules.shellRules.find((r) => r.re.test(command));
  if (!taskScoped) {
    if (rules.writeVerbs.test(command)) {
      if (!ctx.cwdInRegion) return { action: 'block', reason: 'Bị chặn: lệnh ghi khi thư mục làm việc nằm ngoài workspace/' };
      for (const seg of splitSegments(command)) {
        const bad = shellPathViolation(seg, ctx, rules, false);
        if (bad) return { action: 'block', reason: bad };
      }
    }
    const hit = askRule();
    return hit ? { action: 'ask', reason: hit.reason } : { action: 'pass' };
  }
  // Agent công ty: danh sách cho phép.
  if (rules.scopedBlockAny.test(command)) return { action: 'block', reason: 'Bị chặn: thay thế lệnh (`…`, $(…)) không được phép' };
  const segments = splitSegments(command);
  // Chỉ đoạn ĐẦU TIÊN mới được là `cd <cwd>`; mọi cd khác bị chặn như F-01.
  const selfCd = segments.length > 0 && isSelfCd(segments[0], ctx);
  const effective = selfCd ? segments.slice(1) : segments;
  if (effective.length === 0) return { action: 'pass' };
  for (const seg of effective) {
    const hit = rules.scopedBlock.find((r) => r.re.test(seg));
    if (hit) return { action: 'block', reason: `Bị chặn: ${hit.reason}` };
  }
  for (const seg of effective) {
    const bad = shellPathViolation(seg, ctx, rules, true);
    if (bad) return { action: 'block', reason: bad };
  }
  const allowed = effective.every((seg) => rules.scopedAllow.some((re) => re.test(seg)));
  if (allowed) return { action: 'pass' };
  const hit = askRule();
  return { action: 'ask', reason: hit ? hit.reason : 'Lệnh ngoài danh sách cho phép của agent' };
}

// -> { action: 'pass' } | { action: 'block', reason } | { action: 'ask', reason }
export function classify(payload, { root = DEFAULT_ROOT, rules = loadRules(), taskScoped = false } = {}) {
  const tool = String(payload.tool_name ?? '');
  const input = payload.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  const normRoot = normPath(root, '').replace(/\/$/, '');
  const cwdLow = typeof payload.cwd === 'string' ? slashLow(payload.cwd) : '';
  const cwdNorm = isAbs(cwdLow) ? normPath(payload.cwd, '') : normRoot;
  const wsRoot = `${normRoot}/workspace`;
  const inWorkspace = isAbs(cwdLow) && (cwdNorm === wsRoot || cwdNorm.startsWith(`${wsRoot}/`)) && cwdNorm !== wsRoot;

  // Vùng được ghi: agent công ty = cwd của lượt chạy (workspace/<goal>/); còn lại có COMPANY_TOKEN = workspace/ (F-05).
  let region = null;
  let regionOrig = null;
  if (taskScoped) {
    if (inWorkspace) { region = cwdNorm; regionOrig = payload.cwd; }
  } else { region = wsRoot; regionOrig = join(String(root), 'workspace'); }
  const ctx = { cwdNorm, cwdOrig: typeof payload.cwd === 'string' ? payload.cwd : null, region, regionOrig, cwdInRegion: Boolean(region) && (cwdNorm === region || cwdNorm.startsWith(`${region}/`)) };

  if (taskScoped && rules.scoped_denied_tools.includes(tool)) {
    return { action: 'block', reason: `Bị chặn: agent công ty không được dùng ${tool} (agent con tốn hạn mức)` };
  }
  if (rules.write_tools.includes(tool)) {
    const p = input.file_path ?? input.notebook_path;
    if (typeof p !== 'string' || !p) return { action: 'block', reason: 'Bị chặn: lệnh ghi file không có đường dẫn hợp lệ' };
    if (!region) return { action: 'block', reason: 'Bị chặn: không xác định được workspace của lượt chạy' };
    const zone = checkPath(p, ctx, { noDotDot: true, protectedDirs: taskScoped ? rules.protectedDirs : [] });
    if (zone !== 'ok') return { action: 'block', reason: explain(zone, p.slice(0, 80)) };
    return { action: 'pass' };
  }
  if (taskScoped && rules.read_tools.includes(tool)) {
    // L4: agent công ty chỉ đọc trong workspace của mục tiêu (không đọc docs/, office/mock/, mã nguồn, kho remote trong data/).
    if (!region) return { action: 'block', reason: 'Bị chặn: không xác định được workspace của lượt chạy' };
    const readCtx = ctx;
    const forbidden = rules.read_forbidden_dirs.map((d) => d.toLowerCase());
    const targets = [];
    if (tool === 'Read') targets.push(input.file_path ?? input.notebook_path);
    else {
      if (input.path !== undefined) targets.push(input.path);
      if (tool === 'Glob' && typeof input.pattern === 'string') targets.push(input.pattern.split(/[*?[{]/)[0] || '.');
    }
    for (const p of targets) {
      if (typeof p !== 'string' || !p) { if (tool === 'Read') return { action: 'block', reason: 'Bị chặn: Read không có đường dẫn hợp lệ' }; continue; }
      const zone = checkPath(p, readCtx, { forbidden });
      if (zone !== 'ok') return { action: 'block', reason: explain(zone, p.slice(0, 80), 'đọc') };
    }
    return { action: 'pass' };
  }
  if (rules.shell_tools.includes(tool)) {
    if (taskScoped && !region) return { action: 'block', reason: 'Bị chặn: không xác định được workspace của lượt chạy' };
    return classifyShell(String(input.command ?? ''), ctx, rules, taskScoped);
  }
  if (tool.startsWith(rules.mcp_tool_prefix)) {
    const name = tool.slice(rules.mcp_tool_prefix.length).toLowerCase();
    const word = rules.mcp_risky_words.find((w) => name.includes(w));
    if (word) return { action: 'ask', reason: `Công cụ ngoài (${tool.slice(0, 80)}) có thể tác động ra bên ngoài` };
  }
  return { action: 'pass' };
}

async function askBackend(payload, reason, env) {
  const port = env.COMPANY_PORT || '4317';
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/guard/check`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.COMPANY_TOKEN}` },
      body: JSON.stringify({
        session_id: payload.session_id, tool_name: payload.tool_name, tool_input: payload.tool_input ?? {}, reason,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { decision: 'deny', reason: `Máy chủ công ty trả lỗi ${res.status}, tạm chặn` };
    const body = await res.json();
    if (body?.decision === 'allow') return { decision: 'allow', reason: String(body.reason ?? 'Đã được duyệt') };
    return { decision: 'deny', reason: String(body?.reason ?? 'Chưa được duyệt') };
  } catch {
    return { decision: 'deny', reason: 'Không liên lạc được máy chủ công ty (hết 3 giây hoặc lỗi), tạm chặn' };
  }
}

// F-08: dấu vết "guard đã chạy trong phiên này". Lỗi ghi thì bỏ qua, quyết định vẫn tiếp tục.
function markSeen(sessionId, root) {
  try {
    if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(sessionId)) return;
    const dir = join(String(root), 'data', 'guard-seen');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, sessionId), '', { flag: 'a' });
  } catch { /* bỏ qua */ }
}

// -> null (không can thiệp) | đối tượng JSON in ra cho Claude Code
export async function decide(payload, { env = process.env, root = DEFAULT_ROOT, rules } = {}) {
  if (!env.COMPANY_TOKEN) return null;
  const projectRoot = env.COMPANY_ROOT || root;
  markSeen(payload?.session_id, projectRoot);
  const out = (decision, reason) => ({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
  });
  let verdict;
  try { verdict = classify(payload ?? {}, { root: projectRoot, rules, taskScoped: Boolean(env.COMPANY_TASK_ID) }); }
  catch (e) { return out('deny', `Guard lỗi nên chặn: ${e.message}`); }
  if (verdict.action === 'pass') return null;
  if (verdict.action === 'block') return out('deny', verdict.reason);
  const r = await askBackend(payload, verdict.reason, env);
  return out(r.decision, r.reason);
}

async function main() {
  if (!process.env.COMPANY_TOKEN) return;
  let payload;
  try { payload = JSON.parse(readFileSync(0, 'utf8')); }
  catch {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Guard không đọc được dữ liệu hook nên chặn' } }));
    return;
  }
  const result = await decide(payload);
  if (result) process.stdout.write(JSON.stringify(result));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
