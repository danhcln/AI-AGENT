import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check, assertValid, fingerprint, TASK_STATUSES, AGENT_STATUSES } from '../index.mjs';

const ex = JSON.parse(readFileSync(new URL('../examples.json', import.meta.url), 'utf8'));

for (const [name, sample] of Object.entries(ex)) {
  test(`ví dụ ${name} hợp lệ`, () => assert.deepEqual(check(name, sample), []));
}

test('task: trạng thái lạ và trường thừa bị từ chối', () => {
  const bad = { ...ex.task, status: 'finished', extra: 1 };
  const errs = check('task', bad);
  assert.ok(errs.some((e) => e.includes('status')));
  assert.ok(errs.some((e) => e.includes('extra')));
});

test('task: thiếu trường bắt buộc', () => {
  const { done_when, ...bad } = ex.task;
  assert.throws(() => assertValid('task', bad), /done_when/);
});

test('approval: fingerprint sai định dạng', () => {
  const bad = structuredClone(ex.approval);
  bad.action.fingerprint = 'abc';
  assert.ok(check('approval', bad).length > 0);
});

test('plan: tối đa 8 việc', () => {
  const t = ex.plan.tasks[0];
  const bad = { ...ex.plan, tasks: Array.from({ length: 9 }, (_, i) => ({ ...t, key: `t${i}` })) };
  assert.ok(check('plan', bad).some((e) => e.includes('8')));
});

test('status event: date-time sai', () => {
  assert.ok(check('agent-status-event', { ...ex['agent-status-event'], ts: '20/12/2026' }).length > 0);
});

test('danh sách trạng thái đúng như tài liệu 03', () => {
  assert.equal(TASK_STATUSES.length, 10);
  assert.equal(AGENT_STATUSES.length, 9);
});

test('fingerprint ổn định, bỏ qua mô tả và khoảng trắng', () => {
  const a = fingerprint('Bash', { command: 'git  push origin main', description: 'x' });
  const b = fingerprint('Bash', { command: ' git push origin main ', description: 'y', timeout: 5 });
  assert.equal(a, b);
  assert.match(a, /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(a, fingerprint('Bash', { command: 'git push origin dev' }));
});

test('fingerprint: Write theo đường dẫn, không phân biệt \\ và hoa thường', () => {
  assert.equal(
    fingerprint('Write', { file_path: 'E:\\AI_AGENT\\x.txt', content: '1' }),
    fingerprint('Write', { file_path: 'e:/ai_agent/x.txt', content: '2' }),
  );
});

test('fingerprint: thứ tự khóa không ảnh hưởng', () => {
  assert.equal(fingerprint('mcp__x__send', { a: 1, b: { c: 2, d: 3 } }), fingerprint('mcp__x__send', { b: { d: 3, c: 2 }, a: 1 }));
});
