// Văn phòng 3D v2: bố cục (máy dựng Hermes) và ánh xạ trạng thái thật -> hoạt động trong cảnh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  ROOMS, DESKS, DEPARTMENT_ROOMS, DEPARTMENT_IDS, FOOTPRINTS, IDLE_SPOTS, MEETING_ROOMS, ROOM_PLAQUES, DOOR,
  layoutConflicts, deskSeatWorld, visitorSpot, roomById, assignDesks,
} from '../js/engine/layout.js';
import { blocked, routeBetween, BODY_R } from '../js/engine/nav.js';
import { worldFromState, engineStatus, STATUS_TO_ENGINE, activeAgents, qaVisits, MAX_AGENTS } from '../js/world.mjs';
import { createState, loadSnapshot, applyEvent } from '../js/state.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const mockState = JSON.parse(readFileSync(join(here, '../mock/state.json'), 'utf8'));
const realRoster = JSON.parse(readFileSync(join(root, 'company/roster.json'), 'utf8'));
const deptIds = readdirSync(join(root, 'company/departments')).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
const statusEnum = JSON.parse(readFileSync(join(root, 'contracts/agent-status-event.schema.json'), 'utf8')).properties.status.enum;
const inside = (r, x, z) => x > r.x1 && x < r.x2 && z > r.z1 && z < r.z2;

test('bố cục không có vật chồng lên nhau (layoutConflicts rỗng)', () => {
  assert.deepEqual(layoutConflicts(), []);
});

test('mỗi phòng ban của công ty có một phòng, nhãn tiếng Việt, ít nhất 2 bàn trong phòng', () => {
  assert.deepEqual([...DEPARTMENT_IDS].sort(), [...deptIds].sort());
  for (const d of DEPARTMENT_ROOMS) {
    const r = roomById(d.id);
    assert.ok(r, d.id);
    assert.match(r.label, /\p{L}/u);
    const desks = DESKS.filter((k) => k.division === d.id);
    assert.ok(desks.length >= 2, d.id);
    for (const k of desks) {
      assert.equal(k.level, r.level, `bàn ${k.index} cùng tầng với phòng`);
      assert.ok(inside(r, k.x, k.z), `bàn ${k.index} nằm trong phòng ${d.id}`);
    }
    assert.ok(ROOM_PLAQUES.some((p) => p.id === d.id && p.text === r.label), `biển tên ${d.id}`);
  }
  assert.ok(DESKS.length >= MAX_AGENTS, 'đủ bàn cho 30 agent');
});

test('có phòng Chủ tịch, phòng họp, sảnh, pantry, khu nghỉ', () => {
  for (const id of ['chairman', 'meeting', 'lobby', 'pantry', 'leisure', 'courtyard']) assert.ok(roomById(id), id);
  assert.equal(roomById('chairman').label, 'PHÒNG CHỦ TỊCH');
  assert.equal(roomById('executive').label, 'PHÒNG CEO');
  assert.ok(MEETING_ROOMS.meeting.seats.length >= 11, 'đủ ghế cho CEO + 10 trưởng phòng');
  // Không phòng ban nào nằm dưới sàn tầng 1 (camera nhìn từ trên không thấy).
  for (const d of DEPARTMENT_ROOMS.filter((x) => x.level === 0)) assert.ok(roomById(d.id).z1 >= -9 - 1e-9, d.id);
});

test('mọi ghế bàn, chỗ đứng của QA và ghế họp đi tới được từ cửa chính, không xuyên tường', () => {
  const from = { x: DOOR.x, z: DOOR.z - 1.2, level: 0 };
  for (const d of DESKS) {
    const seat = deskSeatWorld(d);
    const path = routeBetween(from, { x: seat.x, z: seat.z, level: d.level });
    assert.ok(path.length > 0, `bàn ${d.index}`);
    const v = visitorSpot(d);
    assert.equal(blocked(v.x, v.z, BODY_R, { level: d.level }), false, `chỗ QA đứng ở bàn ${d.index}`);
    assert.ok(routeBetween(from, { ...v, level: d.level }).length > 0);
    // Điểm áp chót của đường đi phải nằm trong phòng của bàn (không đi tắt qua tường).
    const r = roomById(d.division);
    const prev = path.filter((p) => p.level === d.level).slice(-2)[0];
    assert.ok(inside({ x1: r.x1 - 1.5, x2: r.x2 + 1.5, z1: r.z1 - 1.5, z2: r.z2 + 1.5 }, prev.x, prev.z), `đường tới bàn ${d.index}`);
  }
  for (const s of MEETING_ROOMS.meeting.seats) assert.ok(routeBetween(from, { ...s, level: 1 }).length > 0);
  for (const p of IDLE_SPOTS) {
    assert.equal(blocked(p.x, p.z, BODY_R, { allowSeat: p.seated, settling: p.seated || p.bench, allowWater: p.water, level: p.level }), false);
  }
  assert.ok(FOOTPRINTS.every((f) => f.level === 0 || f.level === 1));
});

test('xếp bàn: trưởng phòng ngồi bàn đầu, phòng đầy thì sang bàn trống, tối đa 30 agent', () => {
  const m = assignDesks([
    { name: 'b', division: 'engineering', order: 2 }, { name: 'a', division: 'engineering', lead: true, order: 9 },
    { name: 'x', division: 'phong-la' },
  ]);
  const eng = DESKS.filter((d) => d.division === 'engineering');
  assert.equal(m.get('a'), eng[0].index);
  assert.equal(m.get('b'), eng[1].index);
  assert.notEqual(m.get('x'), null);
  const many = Array.from({ length: 40 }, (_, i) => ({ agent_id: `e${i}`, department: 'engineering', display_name: `E${i}` }));
  const w = worldFromState(loadSnapshot(createState(), { roster: { company: 'X', agents: many } }));
  assert.equal(w.agents.length, MAX_AGENTS);
  const idx = w.agents.map((a) => a.deskIndex);
  assert.equal(new Set(idx).size, MAX_AGENTS);
  assert.ok(idx.every((i) => i !== null));
});

test('roster thật: mỗi agent ngồi phòng của mình; agent nghỉ việc (enabled:false) không có trong cảnh', () => {
  const roster = { ...realRoster, agents: [...realRoster.agents, { agent_id: 'old', department: 'sales', display_name: 'Cũ', enabled: false }] };
  const w = worldFromState(loadSnapshot(createState(), { roster }));
  assert.equal(w.agents.length, realRoster.agents.length);
  for (const a of w.agents) {
    const d = DESKS.find((k) => k.index === a.deskIndex);
    assert.equal(d.division, a.division, a.name);
  }
  assert.equal(w.agents.find((a) => a.name === 'ceo').role, 'ceo');
  assert.equal(activeAgents(roster).some((a) => a.agent_id === 'old'), false);
});

test('ánh xạ trạng thái: đủ 9 trạng thái; làm việc thì ngồi bàn, rảnh thì đi nghỉ, chờ duyệt/lỗi/hết hạn mức có biểu tượng', () => {
  assert.deepEqual(Object.keys(STATUS_TO_ENGINE).sort(), [...statusEnum].sort());
  assert.equal(engineStatus('working').engine, 'working');
  assert.equal(engineStatus('idle').engine, 'idle');
  assert.equal(engineStatus('done').engine, 'idle');
  for (const s of ['waiting_approval', 'rate_limited', 'error', 'qa_review']) {
    assert.equal(engineStatus(s).engine, 'blocked', s);
    assert.ok(engineStatus(s).icon?.text, s);
  }
  assert.equal(engineStatus('lạ').engine, 'idle');
  const w = worldFromState(loadSnapshot(createState(), mockState));
  const by = Object.fromEntries(w.agents.map((a) => [a.name, a]));
  assert.equal(by.engineering.officeStatus, 'waiting_approval'); // Approval pending thắng sự kiện idle
  assert.equal(w.icons.engineering.kind, 'approval');
  assert.equal(w.icons.finance.kind, 'approval');
  assert.equal(w.icons.marketing.kind, 'error');
  assert.equal(w.icons.hr, null);
  assert.equal(by.hr.status, 'working');
});

test('QA đi tới bàn người có việc đang chờ QA', () => {
  const s = loadSnapshot(createState(), mockState);
  const w = worldFromState(s);
  const sol = w.agents.find((a) => a.name === 'solutions');
  assert.deepEqual(w.work.a2a, [{ agent: 'qa', peer: 'solutions', peerDesk: sol.deskIndex }]);
  // QA rảnh thì không đi
  const s2 = applyEvent(s, { type: 'status', payload: { ...mockState.agents.qa, status: 'idle' } }).state;
  assert.deepEqual(worldFromState(s2).work.a2a, []);
  assert.deepEqual(qaVisits(s, []), []);
});

test('mục tiêu đang lập kế hoạch: CEO và trưởng phòng rảnh vào phòng họp; xong thì giải tán', () => {
  let s = loadSnapshot(createState(), mockState);
  assert.equal(worldFromState(s).meeting, null);
  const g = { id: 'G-20261220-09', text: 'x', status: 'planning', task_ids: [], summary: null, error: null, created_at: '2026-12-20T10:00:00Z', updated_at: '2026-12-20T10:00:00Z' };
  s = applyEvent(s, { type: 'goal', payload: g }).state;
  const m = worldFromState(s).meeting;
  assert.equal(m.participants[0], 'ceo');
  assert.equal(m.currentSpeaker, 'ceo');
  assert.ok(m.participants.includes('rnd')); // ngoại tuyến -> rảnh, vào họp
  assert.ok(m.participants.includes('customer-success'));
  assert.ok(!m.participants.includes('hr')); // đang làm thì ở lại bàn
  assert.ok(!m.participants.includes('engineering')); // đang chờ duyệt
  assert.ok(!m.participants.includes('marketing')); // đang lỗi, ở bàn
  assert.ok(!m.participants.includes('sales-2')); // nhân viên, không phải trưởng phòng
  s = applyEvent(s, { type: 'goal', payload: { ...g, status: 'running' } }).state;
  assert.equal(worldFromState(s).meeting, null);
});

test('mã 3D chỉ import đường dẫn tương đối, không CDN, không importmap', () => {
  const files = ['js/scene.js', 'js/world.mjs', 'js/main.js', ...readdirSync(join(here, '../js/engine')).map((f) => `js/engine/${f}`)];
  for (const f of files) {
    const src = readFileSync(join(here, '..', f), 'utf8');
    for (const m of src.matchAll(/(?:from|import)\s*['"]([^'"]+)['"]/g)) assert.match(m[1], /^\.\.?\//, `${f}: ${m[1]}`);
    assert.equal(/https?:\/\/(?!www\.w3\.org)/.test(src.replace(/\/\/.*$/gm, '')), false, f);
  }
  const html = readFileSync(join(here, '../index.html'), 'utf8');
  assert.equal(/importmap/.test(html), false);
});

test('hiệu năng: pixel ratio ≤ 1.5, dừng vẽ khi tab ẩn, hạ chất lượng khi < 30 khung hình/giây', () => {
  const eng = readFileSync(join(here, '../js/engine/scene.js'), 'utf8');
  const wrap = readFileSync(join(here, '../js/scene.js'), 'utf8');
  assert.match(eng, /setPixelRatio\(Math\.min\(devicePixelRatio \|\| 1, 1\.5\)\)/);
  assert.doesNotMatch(eng, /Math\.min\(devicePixelRatio[^)]*, 2\)/);
  assert.match(eng, /stats\.fps < 30/);
  assert.match(wrap, /document\.hidden\) engine\.stop\(\)/);
});

test('holdMeeting: giữ phòng họp tối thiểu 25 giây và tới khi mọi người đã tới ghế', async () => {
  const { holdMeeting } = await import('../js/world.mjs');
  const m = { state: 'running', participants: ['ceo', 'a'], currentSpeaker: 'ceo' };
  let r = holdMeeting(null, m, 1000);
  assert.equal(r.meeting, m);
  r = holdMeeting(r.hold, null, 10000, () => true); // goal sang running sau 9 giây
  assert.equal(r.meeting, m);
  r = holdMeeting(r.hold, null, 27000, () => false); // đủ 25 giây nhưng chưa tới đủ
  assert.equal(r.meeting, m);
  r = holdMeeting(r.hold, null, 28000, () => true);
  assert.equal(r.meeting, null);
  assert.equal(r.hold, null);
});
