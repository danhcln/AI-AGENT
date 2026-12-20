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
  assert.deepEqual(s.permissions.deny, ['Write(data/**)', 'Edit(data/**)']);
  const cmd = s.hooks.PreToolUse.flatMap((g) => g.hooks).find((h) => h.type === 'command').command;
  assert.equal(cmd, 'node "${COMPANY_ROOT:-$CLAUDE_PROJECT_DIR}/integration/guard.mjs"');
  assert.ok(!JSON.stringify(s).includes('dangerously'));
});
