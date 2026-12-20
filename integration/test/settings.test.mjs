import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const s = JSON.parse(readFileSync(fileURLToPath(new URL('../../.claude/settings.json', import.meta.url)), 'utf8'));

test('settings.json: đủ 9 sự kiện, hook http có token, guard cho PreToolUse', () => {
  for (const ev of ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PermissionRequest', 'PermissionDenied', 'SubagentStart', 'SubagentStop', 'Stop', 'StopFailure']) {
    assert.ok(s.hooks[ev]?.length, ev);
  }
  const all = Object.values(s.hooks).flat().flatMap((g) => g.hooks);
  for (const h of all.filter((x) => x.type === 'http')) {
    assert.equal(h.url, 'http://127.0.0.1:4317/hook');
    assert.equal(h.headers.Authorization, 'Bearer $COMPANY_TOKEN');
    assert.deepEqual(h.allowedEnvVars, ['COMPANY_TOKEN']);
  }
  assert.ok(s.hooks.PreToolUse.some((g) => g.hooks.some((h) => h.type === 'command' && h.command.includes('/integration/guard.mjs'))));
  assert.equal(s.permissions, undefined, 'deny tương đối không có hiệu lực khi nạp bằng --settings; orchestrator truyền --disallowedTools tuyệt đối');
  const cmd = s.hooks.PreToolUse.flatMap((g) => g.hooks).find((h) => h.type === 'command').command;
  assert.equal(cmd, '[ -z "$COMPANY_TOKEN" ] && exit 0; node "$COMPANY_ROOT/integration/guard.mjs" || exit 2');
  assert.ok(!JSON.stringify(s).includes('dangerously'));
});

import { spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

test('lệnh guard: không COMPANY_TOKEN → thoát 0; có token mà guard không chạy được → thoát 2 (fail closed)', { skip: process.platform === 'win32' }, () => {
  const cmd = s.hooks.PreToolUse.flatMap((g) => g.hooks).find((h) => h.type === 'command').command;
  const run = (env) => spawnSync('sh', ['-c', cmd], { env: { PATH: process.env.PATH, ...env }, input: '{}', encoding: 'utf8' });
  assert.equal(run({}).status, 0);
  assert.equal(run({ COMPANY_TOKEN: 't', COMPANY_ROOT: mkdtempSync(`${tmpdir()}/nogu-`) }).status, 2);
  assert.equal(run({ COMPANY_TOKEN: 't' }).status, 2);
});

test('start.ps1 có BOM UTF-8 (PowerShell 5.1 cần để đọc tiếng Việt)', () => {
  const b = readFileSync(fileURLToPath(new URL('../windows/start.ps1', import.meta.url)));
  assert.deepEqual([...b.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
});
