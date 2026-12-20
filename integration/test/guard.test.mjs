import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBackend } from '../../backend/index.mjs';
import { classify, decide, normPath } from '../guard.mjs';

const GUARD = join(dirname(fileURLToPath(import.meta.url)), '..', 'guard.mjs');
const ROOT = '/proj/root';
const cls = (tool_name, tool_input, extra = {}) => classify({ tool_name, tool_input, ...extra }, { root: ROOT }).action;
const WS = '/proj/root/workspace/g1';
const bash = (command) => cls('Bash', { command }, { cwd: WS });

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
  assert.equal(cls('Bash', { command: 'echo x > data/token' }), 'block', 'cwd ở thư mục gốc, ngoài workspace/');
  assert.equal(bash('echo x > data/token'), 'pass', 'data/ tương đối trong workspace là của mục tiêu');
  assert.equal(bash('echo x >> ..\\..\\..\\data\\x'), 'block');
  assert.equal(bash('Set-Content -Path C:\\Windows\\x -Value 1'), 'block');
  assert.equal(bash('cp a.txt /etc/x'), 'block');
  assert.equal(bash('sed -i s/a/b/ ../../../company/roster.json'), 'block');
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
  // không có COMPANY_TASK_ID nhưng có COMPANY_TOKEN: chỉ ghi được trong workspace/ (F-05)
  assert.equal(cls('Write', { file_path: 'backend/x.mjs' }), 'block');
  assert.equal(cls('Write', { file_path: 'workspace/g9/x.mjs' }), 'pass');
});

test('decide: COMPANY_TASK_ID bật chế độ workspace', async () => {
  const env = { COMPANY_TOKEN: 't', COMPANY_PORT: '1', COMPANY_TASK_ID: 'T-1', COMPANY_ROOT: ROOT };
  const r = await decide({ tool_name: 'Write', tool_input: { file_path: '../../backend/x' }, cwd: `${ROOT}/workspace/g1` }, { env });
  assert.equal(r.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(await decide({ tool_name: 'Write', tool_input: { file_path: 'ok.txt' }, cwd: `${ROOT}/workspace/g1` }, { env }), null);
});

// ---- P3: F-01, F-03, F-04, F-05, F-08, F-13 ----
const sc = (tool, input, cwd = WS) => classify({ tool_name: tool, tool_input: input, cwd }, { root: ROOT, taskScoped: true }).action;
const scBash = (command) => sc('Bash', { command });

test('F-01/F-03: danh sách cho phép cho agent công ty', () => {
  for (const c of ['node --test', 'node build.mjs --x', 'npm test', 'npm ci', 'npm run build', 'git status', 'git add . && git commit -m "xong; ok"',
    'ls -la', 'dir', 'cat a.md', 'type a.md', 'head -n 3 a', 'tail a', 'mkdir out', 'echo hi > out.txt 2>&1', 'python3 tool.py', 'git diff | head -n 5', 'cat a.md\nls']) {
    assert.equal(scBash(c), 'pass', c);
  }
  for (const c of ['curl https://e.com', 'git push', 'rm file', 'git -C x checkout .', 'npm install foo', 'ls && curl x', 'echo a; wget x', 'node', 'env FOO=1 node a.mjs', 'git checkout .']) {
    assert.equal(scBash(c), 'ask', c);
  }
});

test('F-01: cd, interpreter nội tuyến, liên kết, thay thế lệnh luôn bị chặn', () => {
  for (const c of ['cd .. && ls', 'pushd x', 'Set-Location ..', 'sl x', 'cd $COMPANY_ROOT && cp e integration/guard.mjs',
    'node -e "1"', 'node --eval 1', 'node -p 1', 'python -c "1"', 'powershell -c x', 'pwsh -Command x', 'powershell -EncodedCommand AA', 'bash -c ls', 'sh -c ls', 'cmd /c dir',
    'ln -s a b', 'mklink /J a b', 'New-Item -ItemType Junction -Path l -Target t', 'echo `id`', 'echo $(id)', 'cat <(ls)']) {
    assert.equal(scBash(c), 'block', c);
  }
});

test('F-01: token ~ $ % và .. bị coi là ngoài workspace, kiểm cho mọi lệnh', () => {
  for (const c of ['cat ~/.ssh/id', 'cat $HOME/x', 'cat %USERPROFILE%\\x', 'echo $env:APPDATA', 'cat ${X}', 'ls ../g2', 'cat /etc/passwd', 'type C:\\Windows\\win.ini', 'cat ..\\..\\data\\token']) {
    assert.equal(scBash(c), 'block', c);
  }
  assert.equal(scBash('cat sub/a.md'), 'pass');
  assert.equal(scBash(`cat ${WS}/a.md`), 'pass');
});

test('F-05: đoạn đường dẫn kết thúc bằng dấu chấm/dấu cách, 8.3, luồng NTFS', () => {
  for (const p of ['data./x', 'data /x', 'workspace/g1/sub./x', 'workspace/g1/DATA~1/x', 'workspace/g1/a.txt:evil']) {
    assert.equal(cls('Write', { file_path: p }), 'block', p);
  }
});

test('F-04: symlink trong workspace trỏ ra ngoài bị chặn khi Write/Edit', () => {
  const base = mkdtempSync(join(tmpdir(), 'guard-link-'));
  try {
    const root = join(base, 'root');
    const ws = join(root, 'workspace', 'g1');
    mkdirSync(ws, { recursive: true });
    mkdirSync(join(root, 'backend'));
    try { symlinkSync(join(root, 'backend'), join(ws, 'lnk'), 'junction'); } catch { return; }
    const w = (file_path, taskScoped) => classify({ tool_name: 'Write', tool_input: { file_path }, cwd: ws }, { root, taskScoped }).action;
    for (const scoped of [true, false]) {
      assert.equal(w('lnk/server.mjs', scoped), 'block');
      assert.equal(w(join(ws, 'lnk', 'new', 'x.mjs'), scoped), 'block');
      assert.equal(w('ok/x.mjs', scoped), 'pass');
    }
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test('F-13/L4: agent công ty chỉ đọc trong workspace của mục tiêu, không dùng Agent/Task', () => {
  for (const p of ['/etc/passwd', 'C:\\Windows\\win.ini', '~/.ssh/id_rsa', '../../../x', '/proj/root/data/token', '..\\..\\data\\token', '$HOME/x',
    '/proj/root/docs/x.md', '/proj/root/office/mock/state.json', '/proj/root/company/roster.json', '/proj/root/backend/server.mjs',
    '/proj/root/workspace/g2/a.md', '../g2/a.md']) {
    assert.equal(sc('Read', { file_path: p }), 'block', p);
  }
  assert.equal(sc('Read', { file_path: `${WS}/sub/a.md` }), 'pass');
  assert.equal(sc('Read', { file_path: '.claude/skills/x/SKILL.md' }), 'pass', 'skill đã chép vào workspace');
  assert.equal(sc('Read', { file_path: 'a.md' }), 'pass');
  assert.equal(sc('Read', {}), 'block');
  assert.equal(sc('Read', { file_path: 'a.md' }, '/proj/root/docs'), 'block', 'cwd không phải workspace thì không đọc gì');
  assert.equal(sc('Grep', { pattern: 'x', path: '/proj/root/docs' }), 'block');
  assert.equal(sc('Glob', { pattern: '/proj/root/office/**' }), 'block');
  assert.equal(sc('Glob', { pattern: '../../docs/**' }), 'block');
  assert.equal(sc('Grep', { pattern: 'x', path: '/etc' }), 'block');
  assert.equal(sc('Grep', { pattern: 'x' }), 'pass');
  assert.equal(sc('Glob', { pattern: '/etc/**' }), 'block');
  assert.equal(sc('Glob', { pattern: '**/*.md' }), 'pass');
  assert.equal(sc('Agent', { subagent_type: 'qa' }), 'block');
  assert.equal(sc('Task', {}), 'block');
  assert.equal(cls('Read', { file_path: '/etc/passwd' }), 'pass');
});

test('F-08: guard tạo dấu vết data/guard-seen/<session_id>, session_id lạ thì bỏ qua', async () => {
  const base = mkdtempSync(join(tmpdir(), 'guard-seen-'));
  try {
    const env = { COMPANY_TOKEN: 't', COMPANY_ROOT: base };
    await decide({ session_id: 'sess-abc', tool_name: 'Read', tool_input: { file_path: 'a' } }, { env });
    assert.ok(existsSync(join(base, 'data', 'guard-seen', 'sess-abc')));
    await decide({ session_id: '../evil', tool_name: 'Read', tool_input: {} }, { env });
    assert.ok(!existsSync(join(base, 'data', 'evil')));
    // không có token: không tạo gì
    await decide({ session_id: 'khac', tool_name: 'Read', tool_input: {} }, { env: {}, root: base });
    assert.ok(!existsSync(join(base, 'data', 'guard-seen', 'khac')));
  } finally { rmSync(base, { recursive: true, force: true }); }
});

// ---- L2: refspec git, danh sách cho phép rộng hơn, cd vào chính workspace ----
test('L2: refspec của git push không bị coi là luồng NTFS, và hỏi duyệt', () => {
  for (const c of ['git push origin HEAD:refs/heads/ban-thu-nghiem', 'git push origin main:main', 'git push origin HEAD', 'git push origin master', 'git push']) {
    assert.equal(scBash(c), 'ask', c);
  }
  assert.equal(scBash('git diff HEAD:refs/x'), 'pass');
  assert.equal(scBash('git add e:foo'), 'block', 'ổ đĩa tương đối vẫn chặn');
  assert.equal(scBash('cat a.txt:evil && cat b/c:evil'), 'block', 'luồng NTFS ngoài git vẫn chặn');
  assert.equal(cls('Bash', { command: 'git push origin HEAD:refs/heads/x' }, { cwd: WS }), 'ask');
});

test('L2: lệnh vô hại trong workspace của chính việc được cho qua', () => {
  for (const c of [`node "${WS}/demo.mjs"`, 'node "demo.mjs"', "node 'sub dir/demo.mjs'", 'node --version', 'node -v', 'npm --version', 'git remote -v',
    'git branch --show-current', 'git rev-parse HEAD', `git -C "${WS}" status`, 'git -C sub log', 'echo $?', 'node a.mjs; echo $?',
    `cd "${WS}" && node a.mjs`, `cd '${WS}' && ls`, `cd /d "${WS}" && dir`, 'cd . && ls']) {
    assert.equal(scBash(c), 'pass', c);
  }
});

test('L2: cd sang nơi khác, git -C ra ngoài, $VAR vẫn bị chặn (F-01 giữ nguyên)', () => {
  for (const c of ['cd "/proj/root" && ls', 'cd /proj/root/workspace/g2 && ls', 'cd .. && ls', 'cd ~', 'cd', 'cd $COMPANY_ROOT && cp a b',
    `cd "${WS}/sub" && ls`, `git -C "/proj/root/backend" status`, 'git -C .. status', 'git -C $HOME status', 'echo $HOME', 'echo $(pwd)', 'node -e 1']) {
    assert.equal(scBash(c), 'block', c);
  }
  assert.equal(scBash('git remote add x y'), 'ask');
  assert.equal(scBash('git branch -D x'), 'ask');
});

// ---- L3: scoped_allow phân biệt hoa thường, mở rộng lệnh git/pwd/wc, thư mục .git/.claude ----
test('L3: git -c không lọt qua mẫu -C (phân biệt hoa thường)', () => {
  for (const c of ['git -c diff.external=calc diff', 'git -c core.sshCommand=calc commit -m x', 'git -c core.fsmonitor=calc status',
    'git -c user.name=a -c core.hooksPath=x commit -m y', 'git -c user.name=a diff', 'git -c alias.x=!calc x', 'git -c user.name=a status',
    'git -C . -c diff.external=calc diff', 'GIT -C x status', 'git STATUS']) {
    assert.equal(scBash(c), 'ask', c);
  }
  assert.equal(scBash('git -C . status'), 'pass');
  assert.equal(scBash('GIT -C x status'), 'ask');
});

test('L3: lệnh vô hại được cho qua (pwd, wc, git đọc, checkout -b, commit có -c user.*)', () => {
  for (const c of ['pwd', 'PWD', 'wc -l a.md', 'git ls-files', 'git show HEAD', 'git blame a.md', 'git check-ignore -v x', 'git describe --tags',
    'git branch', 'git branch -a', 'git branch -vv', 'git branch --list', 'git ls-remote origin', 'git ls-remote --heads origin main',
    'git checkout -b ban-moi', 'git switch -c feature/x', 'git checkout -b x origin/main', `git -C "${WS}" checkout -b y`,
    'git -c user.name=An -c user.email=an@x.vn commit -m "xong"', 'git -c user.name="An B" -c user.email=a@b.c commit -am x',
    'LS', 'Dir', 'Echo hi']) {
    assert.equal(scBash(c), 'pass', c);
  }
  for (const c of ['git ls-remote https://evil.example/x.git', 'git ls-remote git@evil:x', 'git checkout main', 'git checkout -b', 'git checkout -b --detach',
    'git switch main', 'git branch -D x', 'git branch newname', 'git grep -O x', 'git config user.name x', 'git ls-remote']) {
    assert.notEqual(scBash(c), 'pass', c);
  }
});

test('L3: agent công ty không ghi vào .git/ hay .claude/ trong workspace (hook/cấu hình chạy chương trình)', () => {
  for (const p of ['.git/hooks/pre-commit', '.git/config', '.claude/settings.json', `${WS}/.claude/agents/x.md`, 'sub/.git/config']) {
    assert.equal(sc('Write', { file_path: p }), 'block', p);
    assert.equal(sc('Edit', { file_path: p }), 'block', p);
  }
  assert.equal(sc('Write', { file_path: '.gitignore' }), 'pass');
  assert.equal(sc('Write', { file_path: 'docs/.gitkeep' }), 'pass');
  for (const c of ['echo x > .git/hooks/pre-commit', 'cat .git/config', 'mkdir .claude', 'echo {} > .claude/settings.json', 'git add .git/x']) {
    assert.equal(scBash(c), 'block', c);
  }
  assert.equal(scBash('cat .gitignore'), 'pass');
  assert.equal(scBash('git add . && git commit -m x'), 'pass');
});

test('L4: lệnh đọc trong workspace: grep, cmp, diff, git checkout -q -b, git config user.*; không find', () => {
  for (const c of ['grep -rn "TODO" .', 'grep -E "a|b" a.md', 'GREP x a.md', 'cmp a.txt b.txt', 'diff a.txt sub/b.txt', 'diff -u a b',
    'git checkout -q -b ban-moi', 'git checkout --quiet -b x origin/main', 'git switch -q -c y', 'git config user.name', 'git config --get user.email',
    'git -C . config user.name']) {
    assert.equal(scBash(c), 'pass', c);
  }
  for (const c of ['grep -r x ..', 'grep -r x /etc', 'grep -r x /proj/root/docs', 'cmp a ../../docs/x.md', 'diff a /proj/root/office/mock/state.json',
    'cat /proj/root/docs/x.md', 'cat /proj/root/office/mock/state.json', 'ls /proj/root/company', 'grep x ~/.ssh/id', 'cat $HOME/x']) {
    assert.equal(scBash(c), 'block', c);
  }
  for (const c of ['find . -name x', 'find . -exec rm {} ;', 'find . -delete', 'git config user.name Hacker', 'git config --global user.name x',
    'git config core.hooksPath x', 'git config --get core.sshCommand', 'git checkout -q main']) {
    assert.equal(scBash(c), 'ask', c);
  }
});

// ---- L6: chỉ `cd <cwd>` ở đoạn đầu; printf/tee trong workspace ----
test('L6: cd <cwd> đứng đầu thì bỏ qua, mọi cd khác vẫn bị chặn', () => {
  assert.equal(scBash(`cd "${WS}" && git add .`), 'pass');
  assert.equal(scBash(`cd ${WS}`), 'pass');
  for (const c of [`cd "${WS}/.." && ls`, `cd "${WS}" && cd ..`, `ls && cd "${WS}"`, `cd "${WS}" && cd "${WS}" && ls`, 'cd ~', 'cd %USERPROFILE%',
    'cd "$HOME"', `cd "${WS}\u0000x" && ls`, `cd "${WS}"; cd /tmp`, `cd "${WS}" && rm -rf x`]) {
    assert.notEqual(scBash(c), 'pass', c);
  }
  for (const c of ['cd ~', 'cd %USERPROFILE%', `cd "${WS}/.." && ls`, `cd "${WS}" && cd ..`]) assert.equal(scBash(c), 'block', c);
});

test('L6: printf/tee ghi trong workspace được cho qua, ra ngoài thì chặn', () => {
  for (const c of ['printf "a\\n" > out.txt', 'echo hi | tee out.txt', 'echo hi | tee -a sub/out.txt', `printf x | tee "${WS}/o.txt"`]) assert.equal(scBash(c), 'pass', c);
  for (const c of ['printf x > ../o.txt', 'echo x | tee ../o.txt', 'echo x | tee /etc/x', 'printf x > ~/x', 'echo x | tee .claude/settings.json']) assert.equal(scBash(c), 'block', c);
});
