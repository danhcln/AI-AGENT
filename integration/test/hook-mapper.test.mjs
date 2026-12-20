import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertValid } from '../../contracts/index.mjs';
import { mapHook, describeTool } from '../hook-mapper.mjs';

const lookupSession = (id) => (id === 's1' ? { agent_id: 'sales', department: 'sales', task_id: 'T-1' } : null);
const run = (p) => mapHook(p, { lookupSession });
const one = (p) => { const evs = run(p); assert.equal(evs.length, 1); assertValid('agent-status-event', evs[0]); return evs[0]; };

test('mọi sự kiện cho ra AgentStatusEvent đúng schema, source hook', () => {
  const payloads = [
    { hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt: 'Làm báo giá' },
    { hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Read', tool_input: { file_path: 'C:\\a\\b.txt' } },
    { hook_event_name: 'PostToolUse', session_id: 's1', tool_name: 'Bash', tool_input: { command: 'ls -la' } },
    { hook_event_name: 'PermissionRequest', session_id: 's1', tool_name: 'Bash' },
    { hook_event_name: 'PermissionDenied', session_id: 's1', tool_name: 'Bash' },
    { hook_event_name: 'SubagentStart', session_id: 's1', agent_type: 'qa' },
    { hook_event_name: 'SubagentStop', session_id: 's1', agent_type: 'qa' },
    { hook_event_name: 'Stop', session_id: 's1' },
    { hook_event_name: 'StopFailure', session_id: 's1', error: 'server_error' },
  ];
  for (const p of payloads) {
    const ev = one(p);
    assert.equal(ev.source, 'hook');
    assert.ok(ev.detail.length <= 200);
  }
});

test('ánh xạ trạng thái và agent', () => {
  const e = (p) => one({ session_id: 's1', ...p });
  assert.equal(e({ hook_event_name: 'UserPromptSubmit', prompt: 'x' }).status, 'working');
  assert.equal(e({ hook_event_name: 'PermissionRequest', tool_name: 'Bash' }).status, 'waiting_approval');
  assert.equal(e({ hook_event_name: 'PermissionDenied', tool_name: 'Bash' }).status, 'blocked');
  assert.equal(e({ hook_event_name: 'Stop' }).status, 'done');
  assert.equal(e({ hook_event_name: 'StopFailure', error: 'boom' }).status, 'error');
  assert.equal(e({ hook_event_name: 'StopFailure', error: 'rate_limit' }).status, 'rate_limited');
  const ev = e({ hook_event_name: 'Stop' });
  assert.deepEqual([ev.agent_id, ev.department, ev.task_id, ev.session_id], ['sales', 'sales', 'T-1', 's1']);
});

test('agent: theo session, rồi agent_type, rồi ceo', () => {
  assert.equal(one({ hook_event_name: 'Stop', session_id: 'lạ', agent_type: 'finance' }).agent_id, 'finance');
  const ceo = one({ hook_event_name: 'Stop', session_id: 'lạ' });
  assert.deepEqual([ceo.agent_id, ceo.department], ['ceo', 'executive']);
  assert.equal(one({ hook_event_name: 'Stop' }).session_id, null);
});

test('giao việc: PreToolUse Agent có link handoff; SubagentStop có link report', () => {
  const d = one({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Agent', tool_input: { subagent_type: 'qa', prompt: 'bí mật' } });
  assert.deepEqual(d.link, { kind: 'handoff', from: 'sales', to: 'qa' });
  assert.ok(!d.detail.includes('bí mật'));
  const s = one({ hook_event_name: 'SubagentStop', session_id: 's1', agent_type: 'qa' });
  assert.equal(s.agent_id, 'qa');
  assert.deepEqual(s.link, { kind: 'report', from: 'qa', to: 'sales' });
});

test('không lộ nội dung file hay lệnh dài; detail tối đa 200 ký tự', () => {
  const long = 'x'.repeat(1000);
  const w = one({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: '/a/b/ghi.txt', content: 'MẬT-KHẨU' } });
  assert.equal(w.detail, 'Ghi ghi.txt');
  const b = one({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: `curl -H "Authorization: Bearer abc123" ${long}` } });
  assert.ok(!b.detail.includes('abc123'));
  assert.ok(one({ hook_event_name: 'UserPromptSubmit', prompt: long }).detail.length <= 200);
  assert.ok(describeTool('Write', { file_path: long }).length <= 200);
});

test('sự kiện lạ hoặc payload hỏng → mảng rỗng, không ném lỗi', () => {
  assert.deepEqual(run({ hook_event_name: 'Notification' }), []);
  assert.deepEqual(mapHook(null, {}), []);
  assert.deepEqual(mapHook('x', {}), []);
});

test('task đang waiting_approval: PreToolUse/PostToolUse/Stop không ghi đè trạng thái', () => {
  const getTask = (id) => ({ id, status: id === 'T-1' ? 'waiting_approval' : 'running' });
  const run2 = (p, ctx) => mapHook(p, { lookupSession, ...ctx });
  for (const ev of ['PreToolUse', 'PostToolUse', 'Stop']) {
    assert.deepEqual(run2({ hook_event_name: ev, session_id: 's1', tool_name: 'Bash' }, { getTask }), [], ev);
  }
  // không có getTask, task khác, hoặc sự kiện khác thì vẫn phát
  assert.equal(run2({ hook_event_name: 'Stop', session_id: 's1' }, {}).length, 1);
  assert.equal(run2({ hook_event_name: 'Stop', session_id: 's1' }, { getTask: () => ({ status: 'running' }) }).length, 1);
  assert.equal(run2({ hook_event_name: 'PermissionRequest', session_id: 's1', tool_name: 'Bash' }, { getTask }).length, 1);
  assert.equal(run2({ hook_event_name: 'Stop', session_id: 's1' }, { getTask: () => { throw new Error('x'); } }).length, 1);
});
