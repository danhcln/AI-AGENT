// Chạy một lượt `claude -p` (hoặc claude giả lập), đọc stream-json theo dòng, dừng cả cây tiến trình khi quá giờ.
// Chủ sở hữu: Orchestrator. Không bao giờ dùng shell, --bare hay --dangerously-skip-permissions.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { detectRateLimit, isAllowed } from './rate-limit.mjs';

const FORBIDDEN_FLAGS = ['--bare', '--dangerously-skip-permissions'];
const STDERR_KEEP = 8 * 1024;

// "node C:\a b\fake.mjs" hoặc '"C:\Program Files\x.exe" --flag' -> ['node', 'C:\a b\fake.mjs'] ...
// Mảng thì dùng nguyên. Chuỗi trỏ đúng một file có thật (kể cả có dấu cách) thì không tách.
export function parseCommand(bin) {
  if (Array.isArray(bin)) {
    if (bin.length === 0) throw new Error('claudeBin rỗng');
    return bin.map(String);
  }
  const s = String(bin ?? '').trim();
  if (!s) throw new Error('claudeBin rỗng');
  if (existsSync(s)) return [s];
  const out = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(s))) out.push(m[1] ?? m[2]);
  return out;
}

// Windows: Node không cho spawn file .cmd khi không có shell (CVE-2024-27980), nên:
// claude.exe (bản cài native) chạy thẳng; claude.cmd (bản npm) thì đọc file .cmd tìm script .js và chạy bằng node.
export function resolveWindowsClaude(name = 'claude', { where = defaultWhere, nodePath = process.execPath } = {}) {
  const found = where(name);
  const exe = found.find((p) => extname(p).toLowerCase() === '.exe');
  if (exe) return [exe];
  const cmd = found.find((p) => extname(p).toLowerCase() === '.cmd');
  if (cmd) {
    const js = scriptFromCmdShim(readFileSync(cmd, 'utf8'), dirname(cmd));
    if (js && existsSync(js)) return [nodePath, js];
    throw new Error(`Tìm thấy ${cmd} nhưng không đọc được script bên trong. Hãy đặt CLAUDE_BIN trỏ tới claude.exe.`);
  }
  throw new Error(`Không tìm thấy ${name}.exe hay ${name}.cmd trong PATH. Hãy cài Claude Code hoặc đặt CLAUDE_BIN.`);
}

function defaultWhere(name) {
  try {
    return execFileSync('where', [name], { encoding: 'utf8', windowsHide: true })
      .split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

// Shim của npm có dạng: "%_prog%"  "%dp0%\node_modules\@anthropic-ai\claude-code\cli.js" %*
export function scriptFromCmdShim(text, dir) {
  const m = text.match(/"%~?dp0%?\\([^"]+\.(?:c|m)?js)"/i);
  if (!m) return null;
  return join(dir, ...m[1].split('\\'));
}

export function resolveCommand(claudeBin, platform = process.platform) {
  const parts = parseCommand(claudeBin);
  if (platform === 'win32' && parts.length === 1 && /^claude(\.cmd|\.exe)?$/i.test(parts[0])) {
    return resolveWindowsClaude('claude');
  }
  return parts;
}

// Các cờ theo contracts/interfaces.md mục 2. `resume` thay cho `--session-id`.
export const MAX_CMDLINE = 30_000; // giới hạn CreateProcess là 32 767 ký tự; chừa chỗ cho đường dẫn node/cli

// Dạng đường dẫn tuyệt đối trong quy tắc quyền của Claude Code: E:\AI_AGENT -> //e/AI_AGENT, /home/x -> //home/x.
export function permissionRoot(root) {
  const s = String(root).replace(/\\/g, '/');
  const m = s.match(/^([A-Za-z]):\/?(.*)$/);
  const body = m ? `${m[1].toLowerCase()}/${m[2]}` : s.replace(/^\/+/, '');
  return `//${body.replace(/\/+$/, '')}`;
}

// Quy tắc chặn tuyệt đối thêm cho mọi phòng (O-6, F-13): không đụng data/, không gọi agent con.
export function extraDeny(root) {
  if (!root) return ['Agent', 'Task'];
  const d = `${permissionRoot(root)}/data/**`;
  return [`Write(${d})`, `Edit(${d})`, `Read(${d})`, 'Agent', 'Task'];
}

// settingsFile: đường dẫn tuyệt đối <COMPANY_ROOT>/.claude/settings.json. Theo interfaces.md mục 2 (chốt sau L0):
// `--setting-sources project --settings <file> --strict-mcp-config` (không nạp connector MCP vào agent).
// promptVia 'stdin' (mặc định, F-07): `-p` không kèm prompt, prompt ghi vào stdin. 'arg': prompt là đối số sau `-p`.
export function buildArgs({ prompt, dept, sessionId, resume, settingsFile = null, root = null, promptVia = 'stdin' }) {
  const args = ['-p'];
  if (promptVia === 'arg') args.push(prompt);
  args.push('--agent', dept.agent, '--model', dept.model, '--max-turns', String(dept.max_turns),
    '--output-format', 'stream-json', '--verbose');
  if (resume) args.push('--resume', resume);
  else args.push('--session-id', sessionId);
  if (dept.tools?.length) args.push('--allowedTools', dept.tools.join(','));
  const deny = [...new Set([...(dept.deny ?? []), ...extraDeny(root)])];
  if (deny.length) args.push('--disallowedTools', deny.join(','));
  if (settingsFile) args.push('--setting-sources', 'project', '--settings', settingsFile, '--strict-mcp-config');
  for (const a of args) {
    if (FORBIDDEN_FLAGS.includes(a)) throw new Error(`Cờ bị cấm: ${a}`);
  }
  return args;
}

// Độ dài dòng lệnh Windows ước tính (mỗi đối số trong ngoặc kép, cách nhau một dấu cách).
export function cmdlineLength(parts) {
  return parts.reduce((n, a) => n + String(a).length + 3, 0);
}

// Môi trường tiến trình con theo DANH SÁCH CHO PHÉP (F-06, docs/security-review.md), rồi thêm biến COMPANY_*.
// Mọi biến khác (GITHUB_TOKEN, AWS_*, CLAUDE*, ANTHROPIC*...) bị bỏ. `keep`: tên biến được giữ thêm (lối thoát cho L2).
export const ENV_ALLOW_WIN = ['PATH', 'PATHEXT', 'SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'TEMP', 'TMP',
  'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'LANG'];
export const ENV_ALLOW_POSIX = [...ENV_ALLOW_WIN, 'HOME', 'USER', 'SHELL', 'TMPDIR'];

export function childEnv(base, extra, keep = [], platform = process.platform) {
  const allow = new Set([...(platform === 'win32' ? ENV_ALLOW_WIN : ENV_ALLOW_POSIX), ...keep].map((k) => k.toUpperCase()));
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (allow.has(k.toUpperCase()) && v !== undefined) env[k] = v; // Windows: tên biến không phân biệt hoa thường
  }
  return { ...env, ...extra };
}

export function killTree(child, platform = process.platform) {
  if (!child?.pid) return;
  try {
    if (platform === 'win32') {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      process.kill(-child.pid, 'SIGKILL');
    }
  } catch {
    try { child.kill('SIGKILL'); } catch { /* đã dừng */ }
  }
}

function textOfAssistant(ev) {
  const c = ev?.message?.content;
  if (!Array.isArray(c)) return '';
  return c.filter((x) => x?.type === 'text' && typeof x.text === 'string').map((x) => x.text).join('\n');
}

// Chạy một lượt. Trả về Promise kết quả; `.child` và `.kill()` gắn trên đối tượng trả về.
// Kết quả: { ok, exitCode, signal, timedOut, killed, sessionId, resultText, isError, rateLimit, stderr, events, toolUses, usage, rateEvent }
// onEvent(ev): gọi với mỗi dòng stream-json đã đọc (dùng cho nhật ký realtime).
// input: chữ ghi vào stdin rồi đóng (prompt khi promptVia 'stdin'); không có thì đóng stdin ngay.
export function runClaude({ command, args, cwd, env, timeoutMs, input = null, platform = process.platform, now = () => Date.now(), onEvent = null }) {
  const [cmd, ...pre] = command;
  const isWin = platform === 'win32';
  const child = spawn(cmd, [...pre, ...args], {
    cwd, env, shell: false, windowsHide: true, detached: !isWin, stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stdin?.on('error', () => { /* tiến trình con thoát trước khi đọc hết stdin */ });
  child.stdin?.end(input ?? undefined, 'utf8');
  const state = {
    sessionId: null, resultText: null, isError: false, lastAssistant: '', rateEvent: null,
    stderr: '', events: 0, timedOut: false, killed: false, toolUses: 0, usage: null,
  };
  let buf = '';
  const onLine = (line) => {
    const t = line.trim();
    if (!t) return;
    let ev;
    try { ev = JSON.parse(t); } catch { return; }
    state.events++;
    if (onEvent) { try { onEvent(ev); } catch { /* nhật ký không được làm hỏng lượt chạy */ } }
    if (typeof ev.session_id === 'string' && ev.session_id) state.sessionId = ev.session_id;
    if (ev.type === 'assistant') {
      const c = ev?.message?.content;
      if (Array.isArray(c)) state.toolUses += c.filter((x) => x?.type === 'tool_use').length;
      const tx = textOfAssistant(ev);
      if (tx) state.lastAssistant = tx;
    } else if (ev.type === 'result') {
      state.resultText = typeof ev.result === 'string' ? ev.result : state.lastAssistant;
      state.isError = ev.is_error === true || (typeof ev.subtype === 'string' && ev.subtype !== 'success');
      if (ev.usage && typeof ev.usage === 'object') state.usage = ev.usage;
    } else if (ev.type === 'rate_limit_event' || ev.rate_limit_info) {
      const info = ev.rate_limit_info ?? ev;
      // Giữ sự kiện "bị giới hạn" đầu tiên; sự kiện "allowed" sau đó không xóa nó.
      if (!state.rateEvent || isAllowed(state.rateEvent)) state.rateEvent = info;
    }
  };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      onLine(buf.slice(0, i));
      buf = buf.slice(i + 1);
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => {
    state.stderr = (state.stderr + d).slice(-STDERR_KEEP);
  });

  let timer = null;
  const promise = new Promise((resolve) => {
    let spawnError = null;
    child.on('error', (e) => { spawnError = e; });
    if (timeoutMs > 0) {
      timer = setTimeout(() => { state.timedOut = true; killTree(child, platform); }, timeoutMs);
    }
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (buf) onLine(buf);
      const resultText = state.resultText ?? state.lastAssistant ?? '';
      const ok = !spawnError && !state.timedOut && !state.killed && code === 0 && !state.isError
        && state.resultText !== null;
      // Chỉ đọc chữ khi lượt chạy thất bại, để agent viết về "rate limit" trong bài không bị hiểu nhầm.
      const rateLimit = detectRateLimit({
        text: ok ? '' : `${resultText}\n${state.stderr}`, event: state.rateEvent, now: now(),
      });
      resolve({
        ok, exitCode: code, signal, timedOut: state.timedOut, killed: state.killed,
        sessionId: state.sessionId, resultText, isError: state.isError,
        rateLimit: state.timedOut || state.killed ? null : rateLimit,
        stderr: spawnError ? `${spawnError.message}\n${state.stderr}` : state.stderr, events: state.events,
        toolUses: state.toolUses, pid: child.pid ?? null, usage: state.usage, rateEvent: state.rateEvent,
      });
    });
  });
  promise.child = child;
  promise.kill = () => { state.killed = true; clearTimeout(timer); killTree(child, platform); };
  return promise;
}
