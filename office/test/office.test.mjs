import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { STATUSES, STATUS_KEYS, statusInfo } from '../js/status.mjs';
import { layoutDesks, deskPosition } from '../js/layout.mjs';
import { createState, loadSnapshot, applyEvent, pendingApprovals, tasksByGoal, agentStatus, statusCounts } from '../js/state.mjs';
import { resolveToken, parseQuery, reconnectDelay, TOKEN_KEY } from '../js/config.mjs';
import { check } from '../../contracts/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const mockState = JSON.parse(readFileSync(join(here, '../mock/state.json'), 'utf8'));
const mockEvents = JSON.parse(readFileSync(join(here, '../mock/events.json'), 'utf8'));
const schemaEnum = JSON.parse(readFileSync(join(here, '../../contracts/agent-status-event.schema.json'), 'utf8')).properties.status.enum;

test('9 trạng thái đều có màu và nhãn, khớp schema', () => {
  assert.deepEqual([...STATUS_KEYS].sort(), [...schemaEnum].sort());
  for (const k of STATUS_KEYS) {
    assert.match(STATUSES[k].color, /^#[0-9a-f]{6}$/);
    assert.ok(STATUSES[k].label.length > 0);
  }
  assert.equal(statusInfo('không-biết').label, STATUSES.offline.label);
});

test('xếp bàn: 10 bàn không trùng vị trí, trùng số bàn được dời', () => {
  const desks = layoutDesks(mockState.roster);
  assert.equal(desks.length, 10);
  assert.equal(new Set(desks.map((d) => `${d.x},${d.z}`)).size, 10);
  const dup = layoutDesks({ agents: [{ agent_id: 'a', desk: 3 }, { agent_id: 'b', desk: 3 }] });
  assert.notEqual(dup[0].desk, dup[1].desk);
  assert.equal(layoutDesks({ agents: Array.from({ length: 40 }, (_, i) => ({ agent_id: `a${i}`, desk: i % 30 })) }).length, 30);
  assert.notDeepEqual(deskPosition(0), deskPosition(1));
});

test('mock đúng schema', () => {
  assert.deepEqual(check('roster', mockState.roster), []);
  for (const a of Object.values(mockState.agents)) assert.deepEqual(check('agent-status-event', a), [], JSON.stringify(a));
  for (const e of mockEvents) assert.deepEqual(check('agent-status-event', e.payload), []);
  for (const g of mockState.goals) assert.deepEqual(check('goal', g), []);
  for (const t of mockState.tasks) assert.deepEqual(check('task', t), []);
  for (const a of mockState.approvals) assert.deepEqual(check('approval', a), []);
});

test('snapshot và sự kiện', () => {
  let s = loadSnapshot(createState(), mockState);
  assert.equal(pendingApprovals(s).length, 2);
  assert.equal(tasksByGoal(s, mockState.goals[0].id).length, 2);
  assert.equal(agentStatus(s, 'ceo'), 'working');
  const r = applyEvent(s, mockEvents[0]);
  assert.deepEqual(r.effects, [{ kind: 'envelope', from: 'ceo', to: 'engineering', linkKind: 'handoff' }]);
  s = r.state;
  const r2 = applyEvent(s, { type: 'status', payload: { ...mockEvents[1].payload, status: 'error' } });
  assert.equal(agentStatus(r2.state, 'engineering'), 'error');
  assert.equal(r2.effects.length, 0);
  assert.equal(agentStatus(s, 'nobody'), 'offline');
  const a = pendingApprovals(s)[0];
  const r3 = applyEvent(s, { type: 'approval', payload: { ...a, status: 'approved' } });
  assert.equal(pendingApprovals(r3.state).length, 1);
  assert.equal(applyEvent(s, { type: 'lạ', payload: {} }).state, s);
  assert.equal(applyEvent(s, { type: 'status', payload: null }).state, s);
  const c = statusCounts(s);
  assert.equal(Object.values(c).reduce((x, y) => x + y, 0), 10);
});

test('token: ?token= được lưu, lần sau lấy từ sessionStorage', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(resolveToken('', storage), null);
  assert.equal(resolveToken('?token=abc', storage), 'abc');
  assert.equal(store.get(TOKEN_KEY), 'abc');
  assert.equal(resolveToken('', storage), 'abc');
  assert.equal(parseQuery('?mock=1').mock, true);
  assert.equal(parseQuery('').mock, false);
});

test('nối lại SSE tăng dần, tối đa 15 giây', () => {
  assert.deepEqual([0, 1, 2, 3, 10].map(reconnectDelay), [1000, 2000, 4000, 8000, 15000]);
});

test('index.html không dùng CDN', () => {
  const html = readFileSync(join(here, '../index.html'), 'utf8');
  assert.equal(/https?:\/\//.test(html), false);
});
