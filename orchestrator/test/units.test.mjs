import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectRateLimit, isRateLimit, parseResetAt, DEFAULT_PAUSE_MS } from '../rate-limit.mjs';
import { extractJson, parseQa, validatePlan } from '../plan.mjs';
import { buildArgs, childEnv, parseCommand, resolveCommand, resolveWindowsClaude, scriptFromCmdShim } from '../runner.mjs';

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
  const a = buildArgs({ prompt: 'p', dept, sessionId: 'S', settingsFile: 'X/settings.json' });
  assert.deepEqual(a.slice(0, 2), ['-p', 'p']);
  assert.equal(a[a.indexOf('--session-id') + 1], 'S');
  assert.equal(a[a.indexOf('--allowedTools') + 1], 'Read,Bash(git log:*)');
  assert.ok(!a.includes('--disallowedTools'));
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

test('childEnv bỏ CLAUDE*/ANTHROPIC*, thêm COMPANY_*', () => {
  const env = childEnv({ PATH: 'p', CLAUDECODE: '1', ANTHROPIC_API_KEY: 'k', CLAUDE_CODE_ENTRYPOINT: 'cli' }, { COMPANY_ROOT: 'R' });
  assert.deepEqual(env, { PATH: 'p', COMPANY_ROOT: 'R' });
  assert.equal(childEnv({ CLAUDE_X: 'v' }, {}, ['CLAUDE_X']).CLAUDE_X, 'v');
});
