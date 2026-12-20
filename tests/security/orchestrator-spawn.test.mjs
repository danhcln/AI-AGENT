// Rà bảo mật cách orchestrator gọi claude: không shell, không cờ cấm, lọc biến môi trường, giới hạn dòng lệnh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { buildArgs, childEnv, runClaude, parseCommand } from '../../orchestrator/runner.mjs';
import { workerPrompt } from '../../orchestrator/prompts.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const FAKE = join(HERE, 'fixtures', 'echo-argv.mjs');
const dept = { id: 'engineering', name: 'Kỹ thuật', agent: 'engineering', model: 'sonnet', max_turns: 5, max_minutes: 1,
  tools: ['Read', 'Write'], deny: ['WebFetch'], quality_gate: ['chạy được'] };

test('buildArgs không bao giờ chứa --bare hay --dangerously-skip-permissions', () => {
  const args = buildArgs({ prompt: 'x', dept, sessionId: 's', settingsFile: 'E:\\AI_AGENT\\.claude\\settings.json' });
  assert.ok(!args.includes('--bare') && !args.includes('--dangerously-skip-permissions'));
  assert.ok(args.includes('--strict-mcp-config'));
  assert.equal(args[args.indexOf('--setting-sources') + 1], 'project');
  assert.throws(() => buildArgs({ prompt: 'x', dept: { ...dept, agent: '--dangerously-skip-permissions' }, sessionId: 's' }));
});

test('không có file nào trong orchestrator/ dùng shell: true hay exec()', () => {
  const dir = join(ROOT, 'orchestrator');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
    const src = readFileSync(join(dir, f), 'utf8');
    assert.ok(!/shell:\s*true/.test(src), `${f} dùng shell: true`);
    const imp = src.match(/import\s*{([^}]*)}\s*from\s*'node:child_process'/)?.[1] ?? '';
    assert.ok(!/\bexec(Sync)?\b/.test(imp), `${f} nhập exec/execSync (chạy qua shell)`);
  }
});

test('prompt chứa ký tự đặc biệt của cmd/bash đến tiến trình con nguyên vẹn (không chèn lệnh)', async () => {
  const evil = 'a & calc.exe | whoami > x; $(id) `id` %PATH% ^& "quoted" \'s\' \\" !x! \n dòng 2';
  const res = await runClaude({ command: [process.execPath, FAKE], args: ['-p', evil], cwd: tmpdir(), env: process.env, timeoutMs: 10000 });
  assert.equal(res.ok, true, res.stderr);
  const out = JSON.parse(res.resultText);
  assert.deepEqual(out.argv, ['-p', evil]);
});

test('childEnv bỏ CLAUDE*/ANTHROPIC*, giữ COMPANY_*', async () => {
  const base = { PATH: process.env.PATH, ANTHROPIC_API_KEY: 'sk', CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', claude_x: '1', anthropic_base_url: 'u' };
  const env = childEnv(base, { COMPANY_TOKEN: 't', COMPANY_TASK_ID: 'T-1' });
  assert.deepEqual(Object.keys(env).sort(), ['COMPANY_TASK_ID', 'COMPANY_TOKEN', 'PATH']);
  const res = await runClaude({ command: [process.execPath, FAKE], args: [], cwd: tmpdir(), env, timeoutMs: 10000 });
  assert.deepEqual(JSON.parse(res.resultText).env, ['COMPANY_TASK_ID', 'COMPANY_TOKEN']);
});

test('parseCommand không tách đường dẫn có dấu cách khi file tồn tại', () => {
  assert.deepEqual(parseCommand(FAKE), [FAKE]);
  assert.deepEqual(parseCommand(`"${process.execPath}" "${FAKE}"`), [process.execPath, FAKE]);
});

test('quá giờ thì dừng tiến trình con', async () => {
  const res = await runClaude({ command: [process.execPath, '-e', 'setInterval(()=>{},1000)'], args: [], cwd: tmpdir(), env: process.env, timeoutMs: 300 });
  assert.equal(res.timedOut, true);
  assert.equal(res.ok, false);
});

// ---- Lỗ hổng còn mở ----

test('F-06: bí mật khác (GITHUB_TOKEN, AWS_*, NPM_TOKEN) không lọt sang agent', { todo: 'F-06 nên dùng danh sách cho phép' }, () => {
  const env = childEnv({ PATH: 'p', GITHUB_TOKEN: 'g', AWS_SECRET_ACCESS_KEY: 'a', NPM_TOKEN: 'n', OPENAI_API_KEY: 'o' }, {});
  for (const k of ['GITHUB_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'NPM_TOKEN', 'OPENAI_API_KEY']) assert.ok(!(k in env), k);
});

test('F-07: prompt người làm vừa giới hạn dòng lệnh Windows (32 767 ký tự)', { todo: 'F-07 truyền prompt qua stdin hoặc cắt danh sách file' }, () => {
  const cwd = 'E:\\AI_AGENT\\workspace\\G-20261220-01';
  const files = Array.from({ length: 500 }, (_, i) => `src/components/module-${i}/index-${i}.js`);
  const deps = [1, 2, 3].map((n) => ({ task: { id: `T-20261220-00${n}`, title: 't', department: 'engineering', deliverables: files }, excerpt: 'x'.repeat(1500) }));
  const prompt = workerPrompt({ task: { id: 'T-20261220-004', title: 't', brief: 'b'.repeat(4000), done_when: 'd', qa: {} }, dept, deps, memory: 'm'.repeat(8192), cwd });
  const args = buildArgs({ prompt, dept, sessionId: 's', settingsFile: 'E:\\AI_AGENT\\.claude\\settings.json' });
  const cmdline = ['C:\\Program Files\\nodejs\\node.exe', 'C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js', ...args]
    .map((a) => `"${a}"`).join(' ');
  assert.ok(cmdline.length < 32767, `dòng lệnh dài ${cmdline.length}`);
});

test('F-13: mọi phòng ban chặn Agent/Task (agent con tốn hạn mức, ngoài kiểm soát)', { todo: 'F-13 (Agent Designer)' }, () => {
  const dir = join(ROOT, 'company', 'departments');
  for (const f of readdirSync(dir)) {
    const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    assert.ok(d.deny.includes('Agent') || d.deny.includes('Task'), d.id);
  }
});
