import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../../backend/index.mjs';
import { classify, decide, normPath } from '../guard.mjs';

const GUARD = join(dirname(fileURLToPath(import.meta.url)), '..', 'guard.mjs');
const ROOT = '/proj/root';
const cls = (tool_name, tool_input, extra = {}) => classify({ tool_name, tool_input, ...extra }, { root: ROOT }).action;
const bash = (command) => cls('Bash', { command });

test('normPath: .., hoa thường, dấu \\', () => {
  assert.equal(normPath('..\\Data\\x', '/proj/root/workspace/g1'), '/proj/root/workspace/data/x');
  assert.equal(normPath('C:\\Windows\\x', '/proj/root'), 'c:/windows/x');
});

test('hành động thường cho qua', () => {
  assert.equal(cls('Read', { file_path: '/etc/passwd' }), 'pass');
  assert.equal(cls('Write', { file_path: 'workspace/g1/a.txt' }), 'pass');
  assert.equal(cls('Write', { file_path: '/proj/root/workspace/g1/a.txt' }), 'pass');
  assert.equal(bash('ls -la && node --version'), 'pass');
  assert.equal(bash('git status && git commit -m x'), 'pass');
  assert.equal(bash('curl https://example.com/file'), 'pass');
  assert.equal(bash('cat data/token'), 'pass');
  assert.equal(bash('echo hi > workspace/g1/out.txt 2>/dev/null'), 'pass');
  assert.equal(cls('mcp__memory__memory_read', {}), 'pass');
});

test('vùng cấm và ngoài thư mục gốc bị chặn (kể cả .., hoa thường, \\)', () => {
  for (const p of ['data/x', 'DATA\\x', '.claude/settings.json', 'company/roster.json', 'integration/guard.mjs',
    '..\\data\\x', 'workspace/g1/../../data/x', '/proj/root/Data/x', '../outside.txt', '/etc/x', 'C:\\Windows\\x', '\\\\server\\share\\x']) {
    assert.equal(cls('Write', { file_path: p }), 'block', p);
    assert.equal(cls('Edit', { file_path: p }), 'block', p);
  }
  assert.equal(cls('NotebookEdit', { notebook_path: 'data/n.ipynb' }), 'block');
  assert.equal(cls('Write', {}), 'block');
  // cwd trong workspace: đường dẫn tương đối tính từ cwd
  assert.equal(cls('Write', { file_path: '..\\..\\data\\x' }, { cwd: '/proj/root/workspace/g1' }), 'block');
  assert.equal(cls('Write', { file_path: 'a.txt' }, { cwd: '/proj/root/workspace/g1' }), 'pass');
});

test('lệnh shell ghi vào vùng cấm bị chặn', () => {
  assert.equal(bash('echo x > data/token'), 'block');
  assert.equal(bash('echo x >> ..\\data\\x'), 'block');
  assert.equal(bash('Set-Content -Path C:\\Windows\\x -Value 1'), 'block');
  assert.equal(bash('cp a.txt /etc/x'), 'block');
  assert.equal(bash('sed -i s/a/b/ company/roster.json'), 'block');
});

test('hành động rủi ro được nhận diện', () => {
  const risky = [
    'git push origin main', 'git -C x push', 'git reset --hard HEAD~1', 'git clean -fd', 'rm -rf build', 'rm -fr build', 'rm -r -f x',
    'Remove-Item -Recurse -Force x', 'del /s /q x', 'npm publish', 'npm install -g foo', 'npm i --global foo',
    'curl -X POST https://a.b', 'curl -d x https://a.b', 'curl --data-binary @f https://a.b', 'curl -F f=@x https://a.b',
    'Invoke-WebRequest -Method Post -Uri x', 'iwr x -Body y', 'ssh host ls', 'scp a b:c', 'echo 1; git push',
  ];
  for (const c of risky) assert.equal(bash(c), 'ask', c);
  assert.equal(cls('PowerShell', { command: 'git push' }), 'ask');
  for (const t of ['mcp__slack__send_message', 'mcp__x__create_issue', 'mcp__x__delete_file', 'mcp__x__publish', 'mcp__x__post_comment']) {
    assert.equal(cls(t, {}), 'ask', t);
  }
});

async function setup() {
  const base = mkdtempSync(join(tmpdir(), 'guard-test-'));
  const root = join(base, 'root');
  mkdirSync(join(root, 'office'), { recursive: true });
  const b = await createBackend({ root, dataDir: join(root, 'data'), officeDir: join(root, 'office'), port: 0 });
  await b.start();
  b.store.registerSession('sess-1', { agent_id: 'sales', department: 'sales', task_id: null });
  const env = { COMPANY_TOKEN: b.token, COMPANY_PORT: String(b.port) };
  return { b, env, base, root, done: async () => { await b.stop(); rmSync(base, { recursive: true, force: true }); } };
}

test('rủi ro: deny + tạo approval → duyệt → allow đúng một lần', async () => {
  const s = await setup();
  try {
    const payload = { session_id: 'sess-1', tool_name: 'Bash', tool_input: { command: 'git push origin main' } };
    const r1 = await decide(payload, { env: s.env, root: s.root });
    assert.equal(r1.hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.equal(r1.hookSpecificOutput.permissionDecision, 'deny');
    assert.match(r1.hookSpecificOutput.permissionDecisionReason, /A-\d+/);
    const pending = s.b.store.listApprovals({ status: 'pending' });
    assert.equal(pending.length, 1);
    assert.equal(pending[0].agent_id, 'sales');
    s.b.store.decideApproval(pending[0].id, 'approve');
    const r2 = await decide(payload, { env: s.env, root: s.root });
    assert.equal(r2.hookSpecificOutput.permissionDecision, 'allow');
    const r3 = await decide(payload, { env: s.env, root: s.root });
    assert.equal(r3.hookSpecificOutput.permissionDecision, 'deny');
  } finally { await s.done(); }
});

test('hành động thường không gọi máy chủ; vùng cấm chặn luôn không tạo approval', async () => {
  const s = await setup();
  try {
    assert.equal(await decide({ session_id: 'sess-1', tool_name: 'Bash', tool_input: { command: 'ls' } }, { env: s.env, root: s.root }), null);
    const r = await decide({ session_id: 'sess-1', tool_name: 'Write', tool_input: { file_path: 'data/x' } }, { env: s.env, root: s.root });
    assert.equal(r.hookSpecificOutput.permissionDecision, 'deny');
    assert.equal(s.b.store.listApprovals().length, 0);
  } finally { await s.done(); }
});

test('máy chủ tắt hoặc token sai → deny (fail closed)', async () => {
  const s = await setup();
  const env = { ...s.env };
  const payload = { session_id: 'sess-1', tool_name: 'Bash', tool_input: { command: 'git push' } };
  try {
    const bad = await decide(payload, { env: { ...env, COMPANY_TOKEN: 'sai' }, root: s.root });
    assert.equal(bad.hookSpecificOutput.permissionDecision, 'deny');
  } finally { await s.done(); }
  const r = await decide(payload, { env, root: s.root });
  assert.equal(r.hookSpecificOutput.permissionDecision, 'deny');
});

test('không có COMPANY_TOKEN → không can thiệp, kể cả hành động rủi ro', async () => {
  assert.equal(await decide({ tool_name: 'Bash', tool_input: { command: 'git push' } }, { env: {} }), null);
  assert.equal(await decide({ tool_name: 'Write', tool_input: { file_path: 'data/x' } }, { env: {} }), null);
});

test('chạy như tiến trình hook thật: stdin JSON → stdout JSON, thoát 0', async () => {
  const s = await setup();
  try {
    const run = (input, env) => spawnSync(process.execPath, [GUARD], { input, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
    const none = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push' } }), {});
    assert.equal(none.status, 0); assert.equal(none.stdout, '');
    const ok = run(JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'a' } }), s.env);
    assert.equal(ok.status, 0); assert.equal(ok.stdout, '');
    const blk = run(JSON.stringify({ tool_name: 'Write', tool_input: { file_path: '..\\data\\x' } }), s.env);
    assert.equal(blk.status, 0);
    assert.equal(JSON.parse(blk.stdout).hookSpecificOutput.permissionDecision, 'deny');
    const junk = run('không phải json', s.env);
    assert.equal(JSON.parse(junk.stdout).hookSpecificOutput.permissionDecision, 'deny');
  } finally { await s.done(); }
});

test('agent công ty (COMPANY_TASK_ID): chỉ ghi trong cwd của lượt chạy', () => {
  const ws = '/proj/root/workspace/g1';
  const c = (tool, input) => classify({ tool_name: tool, tool_input: input, cwd: ws }, { root: ROOT, taskScoped: true }).action;
  assert.equal(c('Write', { file_path: 'a.txt' }), 'pass');
  assert.equal(c('Write', { file_path: `${ws}/sub/a.txt` }), 'pass');
  assert.equal(c('Edit', { file_path: '..\\g2\\a.txt' }), 'block');
  assert.equal(c('Write', { file_path: '/proj/root/backend/x.mjs' }), 'block');
  assert.equal(c('Write', { file_path: '../../docs/x.md' }), 'block');
  assert.equal(c('Write', { file_path: 'data/x' }), 'pass', 'data/ tương đối trong workspace là thư mục của chính mục tiêu');
  assert.equal(c('Bash', { command: 'echo x > ../../backend/x' }), 'block');
  assert.equal(c('Bash', { command: 'echo x > out.txt' }), 'pass');
  assert.equal(c('Bash', { command: 'git push' }), 'ask');
  // cwd thiếu hoặc nằm ngoài workspace hợp lệ → chặn ghi
  const bad = (cwd) => classify({ tool_name: 'Write', tool_input: { file_path: 'a' }, cwd }, { root: ROOT, taskScoped: true }).action;
  assert.equal(bad(undefined), 'block');
  assert.equal(bad('/proj/root/backend'), 'block');
  assert.equal(bad('/etc'), 'block');
  // không có COMPANY_TASK_ID: cho ghi mã nguồn trong thư mục gốc như trước
  assert.equal(cls('Write', { file_path: 'backend/x.mjs' }), 'pass');
});

test('decide: COMPANY_TASK_ID bật chế độ workspace', async () => {
  const env = { COMPANY_TOKEN: 't', COMPANY_PORT: '1', COMPANY_TASK_ID: 'T-1', COMPANY_ROOT: ROOT };
  const r = await decide({ tool_name: 'Write', tool_input: { file_path: '../../backend/x' }, cwd: `${ROOT}/workspace/g1` }, { env });
  assert.equal(r.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(await decide({ tool_name: 'Write', tool_input: { file_path: 'ok.txt' }, cwd: `${ROOT}/workspace/g1` }, { env }), null);
});
