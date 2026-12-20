// `claude` giả lập cho kiểm thử trên cloud. Không gọi mạng ngoài, không gọi Claude thật.
// FAKE_CLAUDE_SCENARIO: file JSON { "<agent>": [bước, ...] }; lần gọi thứ n của agent dùng bước thứ n (hết thì dùng bước cuối).
// FAKE_CLAUDE_LOG: file JSONL ghi mỗi lần gọi (tham số, pid, session, quyết định guard).
// Một bước: { result, isError, exit, noResult, sessionId: "new", rateLimit: "<chữ>", rateEvent: {...},
//             usage: { input_tokens, output_tokens, cache_read_input_tokens }, toolName, toolInput, toolError,
//             hang: true, writeFiles: { "<đường dẫn>": "<nội dung>" }, guard: { tool_name, tool_input }, guards: [...],
//             delayMs, stderr, noHook: true, noGuard: true, noTools: true }
// Prompt đọc từ stdin khi `-p` không kèm giá trị (F-07). Mặc định giả lập ghi dấu vết guard
// <COMPANY_ROOT>/data/guard-seen/<session_id> (như integration/guard.mjs) và in một khối tool_use.
// Mặc định giả lập gửi POST /hook (UserPromptSubmit) như hook http của .claude/settings.json; noHook: true để thử thiếu hook.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { request } from 'node:http';

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : null;
};
for (const bad of ['--bare', '--dangerously-skip-permissions']) {
  if (argv.includes(bad)) { console.error(`fake-claude: cờ bị cấm ${bad}`); process.exit(97); }
}
const agent = opt('--agent') ?? 'unknown';
const resume = opt('--resume');
let sessionId = resume ?? opt('--session-id') ?? randomUUID();
const logFile = process.env.FAKE_CLAUDE_LOG;
const scenario = JSON.parse(readFileSync(process.env.FAKE_CLAUDE_SCENARIO, 'utf8'));

const previous = logFile && existsSync(logFile)
  ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.agent === agent).length
  : 0;
const steps = scenario[agent] ?? [{ result: 'ok' }];
const step = steps[Math.min(previous, steps.length - 1)];
if (step.sessionId === 'new') sessionId = randomUUID();

const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function post(path, body) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const req = request({
      host: '127.0.0.1', port: Number(process.env.COMPANY_PORT), method: 'POST', path,
      headers: { authorization: `Bearer ${process.env.COMPANY_TOKEN}`, 'content-type': 'application/json' },
    }, (res) => {
      let t = '';
      res.on('data', (c) => { t += c; });
      res.on('end', () => { try { resolve(JSON.parse(t)); } catch { resolve({ decision: 'deny', reason: t }); } });
    });
    req.on('error', (e) => resolve({ decision: 'deny', reason: e.message }));
    req.end(data);
  });
}

const entry = {
  agent, n: previous, args: argv, pid: process.pid, session_id: sessionId, resume, cwd: process.cwd(),
  task_id: process.env.COMPANY_TASK_ID ?? null, env_keys: Object.keys(process.env).sort(), company_root: process.env.COMPANY_ROOT ?? null,
  leaked_env: Object.keys(process.env).filter((k) => /^(CLAUDE|ANTHROPIC|GITHUB_TOKEN|AWS_|NPM_TOKEN)/i.test(k)), has_token: Boolean(process.env.COMPANY_TOKEN),
  token: process.env.COMPANY_TOKEN ?? null, prompt: promptArg(),
};

function promptArg() {
  const v = opt('-p');
  if (v !== null && !v.startsWith('--')) return v;
  try { return readFileSync(0, 'utf8'); } catch { return ''; }
}

let grandchild = null;
if (step.hang) {
  grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  entry.grandchild_pid = grandchild.pid;
}
if (!step.noGuard && process.env.COMPANY_ROOT && process.env.COMPANY_TOKEN) {
  const dir = join(process.env.COMPANY_ROOT, 'data', 'guard-seen');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, sessionId), '');
}
if (!step.noHook) {
  entry.hook = await post('/hook', { hook_event_name: 'UserPromptSubmit', session_id: sessionId, cwd: process.cwd(), prompt: 'x' });
}
// guard: một hành động; guards: nhiều hành động trong cùng lượt (mỗi cái gọi /api/guard/check một lần).
const guards = step.guards ?? (step.guard ? [step.guard] : []);
for (const g of guards) {
  const r = await post('/api/guard/check', { session_id: sessionId, tool_name: g.tool_name, tool_input: g.tool_input });
  entry.guards = [...(entry.guards ?? []), r];
  entry.guard ??= r;
}
if (logFile) appendFileSync(logFile, `${JSON.stringify(entry)}\n`);

out({ type: 'system', subtype: 'init', session_id: sessionId, cwd: process.cwd(), tools: [], model: opt('--model') });
for (const [p, content] of Object.entries(step.writeFiles ?? {})) {
  const full = join(process.cwd(), p);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}
if (step.delayMs) await sleep(step.delayMs);
if (step.hang) {
  out({ type: 'assistant', session_id: sessionId, message: { content: [{ type: 'text', text: 'Đang làm...' }] } });
  setInterval(() => {}, 1000);
} else {
  if (step.stderr) process.stderr.write(step.stderr);
  if (step.rateEvent) out({ type: 'rate_limit_event', session_id: sessionId, rate_limit_info: step.rateEvent });
  if (step.rateLimit) {
    out({ type: 'result', subtype: 'success', is_error: true, result: step.rateLimit, session_id: sessionId });
    process.exit(step.exit ?? 1);
  }
  const text = typeof step.result === 'string' ? step.result : JSON.stringify(step.result ?? 'ok');
  if (!step.noTools) {
    out({ type: 'assistant', session_id: sessionId, message: { content: [{ type: 'tool_use', id: 't1', name: step.toolName ?? 'Read', input: step.toolInput ?? {} }] } });
    if (step.toolError) {
      out({ type: 'user', session_id: sessionId, message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: step.toolError }] } });
    }
  }
  out({ type: 'assistant', session_id: sessionId, message: { content: [{ type: 'text', text }] } });
  if (!step.noResult) {
    out({ type: 'result', subtype: step.isError ? 'error_during_execution' : 'success', is_error: Boolean(step.isError),
      result: text, session_id: sessionId, num_turns: 1, ...(step.usage ? { usage: step.usage } : {}) });
  }
  process.exit(step.exit ?? 0);
}
