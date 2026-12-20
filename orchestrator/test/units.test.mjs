import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectRateLimit, isRateLimit, parseResetAt, DEFAULT_PAUSE_MS } from '../rate-limit.mjs';
import { cannotFinish, extractJson, mentionsExitCode, needsCommands, pushProofFile, unmeasurable, parseQa, validatePlan, waitsForApproval } from '../plan.mjs';
import { ceoPrompt, fileList, qaPrompt, resumePrompt, workerPrompt } from '../prompts.mjs';
import { countWords, measureFacts } from '../facts.mjs';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { goalRemoteUrl, prepareWorkspace } from '../workspace.mjs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildArgs, childEnv, cmdlineLength, permissionRoot, parseCommand, resolveCommand, resolveWindowsClaude, scriptFromCmdShim } from '../runner.mjs';

const DEPS = ['rnd', 'sales', 'engineering'];
const t = (key, department, depends_on = []) => ({ key, title: key, department, brief: 'b', done_when: 'd', depends_on });

test('isRateLimit nhận các mẫu đã biết, bỏ qua chữ thường', () => {
  for (const s of ['Claude AI usage limit reached|1766300000', '5-hour limit reached ∙ resets 3pm',
    "You've hit your limit · resets 3pm (Asia/Ho_Chi_Minh)", 'API Error: 429 rate_limit_error']) {
    assert.ok(isRateLimit(s), s);
  }
  assert.ok(!isRateLimit('Đã viết báo cáo xong'));
  assert.ok(!isRateLimit('Max turns limit reached'));
});

test('parseResetAt đọc epoch và giờ trong ngày', () => {
  assert.equal(parseResetAt('usage limit reached|1766300000').getTime(), 1766300000 * 1000);
  const now = new Date(2026, 11, 20, 10, 0, 0).getTime();
  const d = parseResetAt('resets 3pm', now);
  assert.equal(d.getHours(), 15);
  assert.equal(d.getDate(), 20);
  const d2 = parseResetAt('resets at 9:30am', now);
  assert.equal(d2.getDate(), 21); // đã qua thì sang ngày mai
  assert.equal(d2.getMinutes(), 30);
  assert.equal(parseResetAt('không có giờ', now), null);
});

test('detectRateLimit: không đọc được giờ thì +30 phút; sự kiện rejected có resetsAt', () => {
  const now = Date.now();
  assert.equal(detectRateLimit({ text: 'rate_limit_error', now }).resetAt.getTime(), now + DEFAULT_PAUSE_MS);
  const r = detectRateLimit({ event: { status: 'rejected', resetsAt: Math.floor(now / 1000) + 600 }, now });
  assert.equal(r.resetAt.getTime(), (Math.floor(now / 1000) + 600) * 1000);
  assert.equal(detectRateLimit({ event: { status: 'allowed' }, text: '', now }), null);
  assert.equal(detectRateLimit({ event: { status: 'allowed_warning' }, text: '', now }), null);
  assert.ok(isRateLimit('', { status: 'limited' }));
  assert.ok(!isRateLimit('', { status: 'allowed' }));
  assert.equal(detectRateLimit({ text: '', now }), null);
});

test('extractJson / validatePlan / parseQa', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```').value, { a: 1 });
  assert.deepEqual(extractJson('Kế hoạch: {"a":1} xong').value, { a: 1 });
  assert.ok(extractJson('không có').error);
  const ok = validatePlan(JSON.stringify({ goal_summary: 's', tasks: [t('b', 'sales', ['a']), t('a', 'rnd')] }), DEPS);
  assert.deepEqual(ok.order, ['a', 'b']);
  const cyc = validatePlan(JSON.stringify({ goal_summary: 's', tasks: [t('a', 'rnd', ['b']), t('b', 'rnd', ['a'])] }), DEPS);
  assert.match(cyc.errors[0], /vòng/);
  const bad = validatePlan(JSON.stringify({ goal_summary: 's', tasks: [t('a', 'xx', ['z']), t('a', 'rnd')] }), DEPS);
  assert.ok(bad.errors.some((e) => /trùng/.test(e)) && bad.errors.some((e) => /xx/.test(e)) && bad.errors.some((e) => /"z"/.test(e)));
  assert.ok(validatePlan(JSON.stringify({ goal_summary: 's', tasks: [] }), DEPS).errors.length);
  assert.deepEqual(parseQa('{"verdict":"pass","notes":"ok"}'), { verdict: 'pass', notes: 'ok' });
  assert.ok(parseQa('{"verdict":"ok"}').error);
});

test('buildArgs: cờ đúng hợp đồng, không có cờ bị cấm', () => {
  const dept = { agent: 'rnd', model: 'sonnet', max_turns: 5, tools: ['Read', 'Bash(git log:*)'], deny: [] };
  const a = buildArgs({ prompt: 'p', dept, sessionId: 'S', settingsFile: 'X/settings.json', promptVia: 'arg' });
  assert.deepEqual(a.slice(0, 2), ['-p', 'p']);
  const st = buildArgs({ prompt: 'p', dept, sessionId: 'S', root: 'E:\\AI_AGENT' });
  assert.deepEqual(st.slice(0, 2), ['-p', '--agent']); // mặc định prompt qua stdin
  assert.equal(st[st.indexOf('--disallowedTools') + 1],
    'Write(//e/AI_AGENT/data/**),Edit(//e/AI_AGENT/data/**),Read(//e/AI_AGENT/data/**),Agent,Task');
  assert.equal(a[a.indexOf('--session-id') + 1], 'S');
  assert.equal(a[a.indexOf('--allowedTools') + 1], 'Read,Bash(git log:*)');
  assert.equal(a[a.indexOf('--disallowedTools') + 1], 'Agent,Task');
  assert.deepEqual(a.slice(-5), ['--setting-sources', 'project', '--settings', 'X/settings.json', '--strict-mcp-config']);
  const r = buildArgs({ prompt: 'p', dept, resume: 'R' });
  assert.equal(r[r.indexOf('--resume') + 1], 'R');
  assert.ok(!r.includes('--session-id') && !r.includes('--settings'));
});

test('parseCommand và tìm claude trên Windows', () => {
  assert.deepEqual(parseCommand('node "C:\\a b\\fake.mjs"'), ['node', 'C:\\a b\\fake.mjs']);
  assert.deepEqual(parseCommand(['node', 'x']), ['node', 'x']);
  assert.deepEqual(resolveCommand('claude', 'linux'), ['claude']);
  assert.deepEqual(resolveWindowsClaude('claude', { where: () => ['C:\\x\\claude.cmd', 'C:\\y\\claude.exe'] }), ['C:\\y\\claude.exe']);
  const shim = '@ECHO off\r\n"%_prog%"  "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n';
  assert.equal(scriptFromCmdShim(shim, 'D'), join('D', 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'));
  const dir = mkdtempSync(join(tmpdir(), 'orch-shim-'));
  mkdirSync(join(dir, 'node_modules', '@anthropic-ai', 'claude-code'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'), '');
  writeFileSync(join(dir, 'claude.cmd'), shim);
  assert.deepEqual(resolveWindowsClaude('claude', { where: () => [join(dir, 'claude.cmd')], nodePath: 'NODE' }),
    ['NODE', join(dir, 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js')]);
  assert.throws(() => resolveWindowsClaude('claude', { where: () => [] }), /Không tìm thấy/);
});

test('childEnv: danh sách cho phép, thêm COMPANY_*, keepEnv', () => {
  const base = { PATH: 'p', HOME: 'h', CLAUDECODE: '1', ANTHROPIC_API_KEY: 'k', GITHUB_TOKEN: 'g', AWS_SECRET_ACCESS_KEY: 'a' };
  assert.deepEqual(childEnv(base, { COMPANY_ROOT: 'R' }, [], 'linux'), { PATH: 'p', HOME: 'h', COMPANY_ROOT: 'R' });
  // Windows: không có HOME trong danh sách; tên biến không phân biệt hoa thường
  assert.deepEqual(childEnv({ Path: 'p', HOME: 'h', SystemRoot: 'C:\\Windows', userprofile: 'u' }, {}, [], 'win32'),
    { Path: 'p', SystemRoot: 'C:\\Windows', userprofile: 'u' });
  assert.equal(childEnv({ CLAUDE_X: 'v' }, {}, ['CLAUDE_X']).CLAUDE_X, 'v');
});

test('permissionRoot, fileList, cmdlineLength', () => {
  assert.equal(permissionRoot('E:\\AI_AGENT'), '//e/AI_AGENT');
  assert.equal(permissionRoot('/home/u/AI-AGENT/'), '//home/u/AI-AGENT');
  const files = Array.from({ length: 45 }, (_, i) => `f${i}.md`);
  const l = fileList('W', files);
  assert.equal(l.length, 31);
  assert.match(l[30], /và 15 file khác trong W/);
  assert.equal(cmdlineLength(['ab', 'c']), 9);
});

test('waitsForApproval nhận điều kiện chờ duyệt (O-1), bỏ qua chữ thường', () => {
  for (const t of ['chỉ push sau khi Chủ tịch xác nhận', 'Ghi CHỜ DUYỆT PUSH', 'chờ Chủ tịch đồng ý rồi gửi', 'push once approved',
    'gửi khi Chủ tịch cho phép']) {
    assert.ok(waitsForApproval(t), t);
  }
  for (const t of ['git push origin main', 'File README có mục Duyệt', 'Có bằng chứng push thành công']) assert.ok(!waitsForApproval(t), t);
  const p = (n) => JSON.stringify({ goal_summary: 's', tasks: Array.from({ length: n }, (_, i) => t(`k${i}`, 'rnd')) });
  assert.match(validatePlan(p(6), DEPS, { maxTasks: 5 }).errors[0], /tối đa 5/);
  assert.ok(validatePlan(p(5), DEPS, { maxTasks: 5 }).plan);
});

test('workerPrompt cắt danh sách file của việc phụ thuộc còn 30 mục (F-07)', () => {
  const files = Array.from({ length: 500 }, (_, i) => `src/m${i}.js`);
  const dept = { id: 'engineering', name: 'Kỹ thuật', quality_gate: ['x'] };
  const prompt = workerPrompt({ task: { id: 'T', title: 't', brief: 'b', done_when: 'd', qa: {} }, dept,
    deps: [{ task: { id: 'T0', title: 't0', department: 'rnd', deliverables: files }, excerpt: '' }], memory: '', cwd: 'W' });
  assert.match(prompt, /và 470 file khác trong W/);
  assert.ok(!prompt.includes('m31.js'));
});

test('orchestrator không đọc data/token (F-02)', () => {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
    assert.ok(!/['"]token['"]/.test(readFileSync(join(dir, f), 'utf8')), f);
  }
});

test('L2: done_when dựa vào mã thoát bị từ chối; resumePrompt nêu mọi quyết định', () => {
  for (const x of ['Lệnh push trả mã thoát 0', 'exit code 0', 'echo $? in ra 0']) assert.ok(mentionsExitCode(x), x);
  assert.ok(!mentionsExitCode('Đầu ra git push có dòng main -> main'));
  const bad = JSON.stringify({ goal_summary: 's', tasks: [{ ...t('a', 'rnd'), done_when: 'git push có exit code 0' }] });
  assert.match(validatePlan(bad, DEPS).errors[0], /mã thoát/);
  const a = (id, status, command) => ({ id, status, action: { tool_name: 'Bash', summary: command } });
  const p = resumePrompt([a('A-1', 'approved', 'git push'), a('A-2', 'approved', 'git tag'), a('A-3', 'rejected', 'npm publish')]);
  assert.match(p, /DUYỆT 2 hành động/);
  assert.ok(p.includes('A-1') && p.includes('A-2') && p.includes('A-3'));
  assert.match(p, /TỪ CHỐI 1 hành động/);
  assert.match(resumePrompt(a('A-9', 'approved', 'x')), /A-9/); // vẫn nhận một đối tượng
});

test('L3: cannotFinish chỉ nhận khi câu trả lời bắt đầu bằng mã', () => {
  assert.ok(cannotFinish('KHONG_THE_HOAN_THANH: cần push'));
  assert.ok(cannotFinish('  **KHONG_THE_HOAN_THANH** vì bị từ chối'));
  assert.ok(!cannotFinish('Đã xong. Tôi không dùng mã KHONG_THE_HOAN_THANH vì hoàn thành được.'));
  assert.ok(!cannotFinish(''));
});

test('L3: validatePlan từ chối phòng chỉ đọc với lý do rõ', () => {
  const p = JSON.stringify({ goal_summary: 's', tasks: [t('a', 'qa')] });
  assert.match(validatePlan(p, DEPS, { readOnly: ['qa'] }).errors[0], /chỉ đọc/);
});

test('L3: prepareWorkspace tạo kho git riêng trong kho công ty, remote cấu hình được, chép agents/skills', () => {
  const root = mkdtempSync(join(tmpdir(), 'orch-ws-'));
  const g = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();
  g('init', '-q', root); // kho của công ty
  const companyHead = g('-C', root, 'symbolic-ref', 'HEAD');
  mkdirSync(join(root, '.claude', 'agents'), { recursive: true });
  writeFileSync(join(root, '.claude', 'agents', 'ceo.md'), 'ceo');
  mkdirSync(join(root, '.claude', 'skills', 'handoff'), { recursive: true });
  writeFileSync(join(root, '.claude', 'skills', 'handoff', 'SKILL.md'), 's');
  const dir = join(root, 'workspace', 'G-20261220-01');
  const dataDir = join(root, 'data');
  const r = prepareWorkspace({ root, dir, goalId: 'G-20261220-01', dataDir, gitIdentity: { name: 'A', email: 'a@b' } });
  assert.equal(r.error, null);
  assert.equal(realpathSync(g('-C', dir, 'rev-parse', '--show-toplevel')), realpathSync(dir));
  assert.equal(g('-C', dir, 'symbolic-ref', '--short', 'HEAD'), 'main');
  assert.equal(r.remote, join(dataDir, 'remotes', 'G-20261220-01.git'));
  assert.equal(g('--git-dir', r.remote, 'rev-parse', '--is-bare-repository'), 'true');
  assert.ok(existsSync(join(dir, '.claude', 'agents', 'ceo.md')) && existsSync(join(dir, '.claude', 'skills', 'handoff', 'SKILL.md')));
  // gọi lại (mỗi lượt chạy) không lỗi; đổi cấu hình remote thì origin đổi theo, không tạo kho bare
  const r2 = prepareWorkspace({ root, dir, goalId: 'G-20261220-01', dataDir, goalRemote: 'https://example.invalid/{goal_id}.git' });
  assert.equal(r2.error, null);
  assert.equal(g('-C', dir, 'remote', 'get-url', 'origin'), 'https://example.invalid/G-20261220-01.git');
  assert.equal(goalRemoteUrl((id) => `x/${id}`, 'G', 'D'), 'x/G');
  g('-C', dir, 'checkout', '-q', '-b', 'nhanh-thu'); // agent đổi nhánh trong workspace
  assert.equal(g('-C', root, 'symbolic-ref', 'HEAD'), companyHead); // kho công ty không bị đổi nhánh
});

test('L4: needsCommands, unmeasurable, validatePlan với noShell', () => {
  for (const x of ['commit file lên kho', 'git push origin main', 'chạy kiểm thử npm test', 'kết quả git ls-remote']) assert.ok(needsCommands(x), x);
  for (const x of ['Có file bao-gia.md với 5 dòng', 'Bảng có cột Tổng']) assert.ok(!needsCommands(x), x);
  assert.equal(unmeasurable('in vừa 1 trang A4'), 'vừa 1 trang');
  assert.equal(unmeasurable('Có 3 mục'), null);
  const p = JSON.stringify({ goal_summary: 's', tasks: [{ ...t('a', 'sales'), done_when: 'Có a.md đã commit' }, t('b', 'engineering')] });
  const r = validatePlan(p, DEPS, { noShell: ['sales'] });
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /"sales" không chạy được lệnh/);
  assert.ok(validatePlan(JSON.stringify({ goal_summary: 's', tasks: [{ ...t('b', 'engineering'), done_when: 'Nhánh main có trên remote sau git push' }] }),
    DEPS, { noShell: ['sales'] }).plan);
});

test('L4: ceoPrompt gắn nhãn phòng chạy được lệnh, số việc nhất quán với maxTasks', () => {
  const deps = [{ id: 'engineering', name: 'Kỹ thuật', role: 'r', runs_commands: true }, { id: 'sales', name: 'KD', role: 'r', runs_commands: false }];
  const p = ceoPrompt({ id: 'G', text: 'x' }, deps, { maxTasks: 5 });
  assert.match(p, /- engineering: Kỹ thuật\. r \[CHẠY ĐƯỢC LỆNH/);
  assert.match(p, /- sales: KD\. r \[chỉ đọc và ghi file/);
  assert.match(p, /Tối đa 5 việc/);
  assert.match(p, /chia 3 đến 5 việc cho ít nhất 3 phòng/);
  assert.match(ceoPrompt({ id: 'G', text: 'x' }, deps, { maxTasks: 2 }), /chia 2 đến 2 việc cho ít nhất 2 phòng/);
});

test('L4: measureFacts đo phê duyệt, remote, số từ; qaPrompt đưa dữ kiện vào', () => {
  assert.equal(countWords('Xin chào   thế giới - 2026 —'), 5);
  const root = mkdtempSync(join(tmpdir(), 'orch-facts-'));
  const dir = join(root, 'workspace', 'G-1');
  prepareWorkspace({ root, dir, goalId: 'G-1', dataDir: join(root, 'data'), gitIdentity: { name: 'A', email: 'a@b' } });
  writeFileSync(join(dir, 'bao-cao.md'), 'Một hai ba bốn năm\nsáu');
  const g = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' });
  g('add', 'bao-cao.md');
  g('commit', '-q', '-m', 'Báo cáo');
  g('push', '-q', 'origin', 'main');
  const approvals = [
    { id: 'A-1', status: 'consumed', action: { tool_name: 'Bash', summary: 'git push origin main' } },
    { id: 'A-2', status: 'rejected', action: { tool_name: 'Bash', summary: 'npm publish' } },
  ];
  const facts = measureFacts({ cwd: dir, approvals, files: ['bao-cao.md', 'x.bin'] });
  assert.ok(facts.includes('Phê duyệt A-1 (đã duyệt và ĐÃ CHẠY): git push origin main'));
  assert.ok(facts.includes('Phê duyệt A-2 (bị từ chối): npm publish'));
  assert.ok(facts.some((f) => /^git ls-remote origin: [0-9a-f]{40} refs\/heads\/main$/.test(f)), facts.join('\n'));
  assert.ok(facts.some((f) => /^git log cục bộ .*Báo cáo/.test(f)));
  assert.ok(facts.includes('Số từ của bao-cao.md: 6 (số dòng: 2)'));
  assert.ok(!facts.some((f) => f.includes('x.bin')));
  const q = qaPrompt({ task: { id: 'T', title: 't', done_when: 'd', brief: 'b' }, dept: { name: 'n', quality_gate: ['q'] }, files: ['bao-cao.md'], cwd: dir, facts });
  assert.match(q, /- Phê duyệt A-1 \(đã duyệt và ĐÃ CHẠY\)/);
  assert.match(q, /Không đi tìm trạng thái phê duyệt/);
});

test('L5 G-02: done_when không đòi lưu ls-remote/đầu ra push vào file', () => {
  for (const x of [
    'File remote.txt chứa kết quả git ls-remote có nhánh main',
    'Lưu đầu ra git ls-remote origin vào push-proof.md',
    'docs/push.log có đầu ra của lệnh git push',
  ]) assert.ok(pushProofFile(x), x);
  for (const x of [
    'Nhánh main có trên remote origin',
    'Nhánh main có trên remote (git ls-remote)',
    'File README.md có mục ## Cài đặt; nhánh main có trên remote origin',
    'File test-output.txt chứa đầu ra npm test',
  ]) assert.ok(!pushProofFile(x), x);
  const plan = JSON.stringify({ goal_summary: 'g', tasks: [{ key: 'a', title: 't', department: 'engineering', brief: 'Push mã',
    done_when: 'File push-log.txt chứa kết quả git ls-remote có nhánh main', depends_on: [] }] });
  const r = validatePlan(plan, ['engineering']);
  assert.ok(r.errors?.some((e) => /ls-remote/.test(e)), JSON.stringify(r));
  const ok = validatePlan(plan.replace('File push-log.txt chứa kết quả git ls-remote có nhánh main', 'Nhánh main có trên remote origin'), ['engineering']);
  assert.equal(ok.errors, undefined, JSON.stringify(ok));
});

test('L5: prompt nói push một lần, không đòi lưu ls-remote vào file', () => {
  const src = readFileSync(new URL('../prompts.mjs', import.meta.url), 'utf8');
  assert.match(src, /push MỘT lần/);
  assert.match(src, /KHÔNG đòi lưu kết quả git ls-remote/);
});

test('workerPrompt: git và quy tắc không cd chỉ cho phòng có Bash', () => {
  const task = { id: 'T', title: 't', brief: 'b', done_when: 'd', qa: {} };
  const base = { id: 'x', name: 'X', quality_gate: ['x'] };
  const withBash = workerPrompt({ task, dept: { ...base, tools: ['Read', 'Bash'] }, deps: [], memory: '', cwd: 'W' });
  assert.match(withBash, /dùng git ngay tại đây/);
  assert.match(withBash, /Không dùng `cd`/);
  assert.match(withBash, /không `\| tee`/);
  const noBash = workerPrompt({ task, dept: { ...base, tools: ['Read', 'Write', 'Edit'] }, deps: [], memory: '', cwd: 'W' });
  assert.match(noBash, /chỉ dùng Write, Edit, Read/);
  assert.ok(!/dùng git ngay|git push:|`cd`/.test(noBash));
});
