// Hook PreToolUse (kiểu command): chặn vùng cấm, xin Chủ tịch duyệt hành động rủi ro. Fail closed.
// Phiên Claude Code của chính Chủ tịch (không có COMPANY_TOKEN) thì không can thiệp.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = dirname(HERE);
const TIMEOUT_MS = 3000;

export function loadRules(file = join(HERE, 'risky-actions.json')) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  return {
    ...raw,
    shellRules: raw.shell_patterns.map((r) => ({ ...r, re: new RegExp(r.pattern, r.flags ?? '') })),
    writeVerbs: new RegExp(raw.write_verbs_pattern, 'i'),
  };
}

// --- Chuẩn hóa đường dẫn, không phụ thuộc hệ điều hành: `\` = `/`, không phân biệt hoa thường. ---
const isAbs = (p) => p.startsWith('/') || /^[a-z]:(\/|$)/.test(p);

export function normPath(p, base) {
  let s = String(p ?? '').replace(/\\/g, '/').toLowerCase();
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

function zoneOf(target, root, forbidden) {
  const r = root.replace(/\/$/, '');
  if (target !== r && !target.startsWith(`${r}/`)) return 'outside';
  const rel = target.slice(r.length + 1);
  const top = rel.split('/')[0];
  return forbidden.includes(top) ? `forbidden:${top}` : 'ok';
}

const explain = (zone, shown) => (zone === 'outside'
  ? `Bị chặn: ghi ngoài vùng được phép (${shown})`
  : `Bị chặn: không được ghi vào ${zone.slice(10)}/ (${shown})`);

// Lệnh shell: nếu có động từ ghi, mọi đối số trông như đường dẫn phải nằm trong vùng cho phép (làm hết sức, không hoàn hảo).
function shellPathViolation(command, root, cwd, rules, scoped = false) {
  if (!rules.writeVerbs.test(command)) return null;
  const forbidden = scoped ? [] : rules.forbidden_dirs.map((d) => d.toLowerCase());
  if (!root) return 'Bị chặn: không xác định được workspace của lượt chạy';
  const tokens = command.split(/[\s"'`;|&<>()=,]+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok.startsWith('-') || tok.includes('://') || /^\/[a-z]$/i.test(tok)) continue;
    const low = tok.replace(/\\/g, '/').toLowerCase();
    if (low === '/dev/null' || low === 'nul' || low === '/dev/stdout' || low === '/dev/stderr') continue;
    const head = low.replace(/^\.\//, '').split('/')[0];
    const pathLike = low.includes('/') || low.includes('..') || /^[a-z]:/.test(low) || forbidden.includes(low);
    if (!pathLike) continue;
    if (!isAbs(low) && !low.includes('..') && !forbidden.includes(head)) continue;
    const zone = zoneOf(normPath(tok, cwd), root, forbidden);
    if (zone !== 'ok') return explain(zone, tok.slice(0, 60));
  }
  return null;
}

// -> { action: 'pass' } | { action: 'block', reason } | { action: 'ask', reason }
export function classify(payload, { root = DEFAULT_ROOT, rules = loadRules(), taskScoped = false } = {}) {
  const tool = String(payload.tool_name ?? '');
  const input = payload.tool_input && typeof payload.tool_input === 'object' ? payload.tool_input : {};
  const normRoot = normPath(root, '');
  const cwd = typeof payload.cwd === 'string' && isAbs(payload.cwd.replace(/\\/g, '/').toLowerCase()) ? normPath(payload.cwd, '') : normRoot;
  const forbidden = rules.forbidden_dirs.map((d) => d.toLowerCase());
  // Agent của công ty (có COMPANY_TASK_ID): chỉ được ghi trong cwd của lượt chạy (workspace/<goal_id>/).
  let scope = normRoot;
  if (taskScoped) {
    const c = typeof payload.cwd === 'string' ? payload.cwd.replace(/\\/g, '/').toLowerCase() : '';
    if (!isAbs(c) || !normPath(c, '').startsWith(`${normRoot.replace(/\/$/, '')}/workspace/`)) {
      if (rules.write_tools.includes(tool)) return { action: 'block', reason: 'Bị chặn: không xác định được workspace của lượt chạy' };
      scope = null;
    } else scope = normPath(c, '');
  }
  const zoneFor = (p) => (scope ? zoneOf(normPath(p, cwd), scope, taskScoped ? [] : forbidden) : 'outside');

  if (rules.write_tools.includes(tool)) {
    const p = input.file_path ?? input.notebook_path;
    if (typeof p !== 'string' || !p) return { action: 'block', reason: 'Bị chặn: lệnh ghi file không có đường dẫn hợp lệ' };
    const zone = zoneFor(p);
    if (zone !== 'ok') return { action: 'block', reason: explain(zone, p.slice(0, 80)) };
    return { action: 'pass' };
  }
  if (rules.shell_tools.includes(tool)) {
    const command = String(input.command ?? '');
    const bad = shellPathViolation(command, scope, cwd, rules, taskScoped);
    if (bad) return { action: 'block', reason: bad };
    const hit = rules.shellRules.find((r) => r.re.test(command));
    if (hit) return { action: 'ask', reason: hit.reason };
    return { action: 'pass' };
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

// -> null (không can thiệp) | đối tượng JSON in ra cho Claude Code
export async function decide(payload, { env = process.env, root = DEFAULT_ROOT, rules } = {}) {
  if (!env.COMPANY_TOKEN) return null;
  const out = (decision, reason) => ({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason },
  });
  let verdict;
  try { verdict = classify(payload ?? {}, { root: env.COMPANY_ROOT || root, rules, taskScoped: Boolean(env.COMPANY_TASK_ID) }); }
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
