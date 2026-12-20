// Văn phòng 3D v2: bọc máy dựng Hermes (office/js/engine/) cho dữ liệu thật của công ty.
// Chỉ chạy trong trình duyệt. Ánh xạ trạng thái ở world.mjs (hàm thuần, có kiểm thử).
import { createScene as createEngine } from './engine/scene.js';
import { deskByIndex, deskSeatWorld, ROOMS, LEVEL_H } from './engine/layout.js';
import { CSS2DObject } from '../vendor/addons/renderers/CSS2DRenderer.js';
import { worldFromState, holdMeeting } from './world.mjs';
import { statusInfo } from './status.mjs';

export function createScene(canvas, labelHost, { onSelect, onRoom, officeName } = {}) {
  const engine = createEngine(canvas, labelHost, {
    officeName,
    onAvatarClick: (name) => onSelect?.(name),
  });
  let selected = null;
  let spawned = new Set();
  let lastIcons = {};
  let lastMeetingKey = '';

  // Khung nhìn mặc định: thấy trọn tòa nhà (cánh tây 6 phòng ban, tầng 1, sân, pantry); màn hẹp thì lùi xa hơn.
  const TARGET = [-2, 0, -1], OFFSET = [6, 44, 41];
  let userMoved = false;
  engine.controls.addEventListener('start', () => { userMoved = true; });
  function frameAll() {
    const aspect = engine.camera.aspect || 1.6;
    const k = Math.max(0.92, Math.min(1.9, 1.6 / aspect));
    engine.controls.target.set(...TARGET);
    engine.camera.position.set(TARGET[0] + OFFSET[0] * k, TARGET[1] + OFFSET[1] * k, TARGET[2] + OFFSET[2] * k);
    engine.controls.update();
  }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    engine.resize(w, h);
    if (!userMoved) frameAll();
  }
  window.addEventListener('resize', resize);
  resize();

  // Tên phòng nổi trên sàn (biển gắn tường nhỏ, khó đọc khi nhìn toàn cảnh).
  const ROOM_TAGS = new Set(['lobby', 'pantry', 'leisure', 'chairman', 'meeting', 'courtyard']);
  for (const r of ROOMS) {
    if (!r.department && !ROOM_TAGS.has(r.id)) continue;
    const el = document.createElement('div');
    el.className = 'vp-room';
    el.dataset.room = r.id;
    el.textContent = r.label;
    el.addEventListener('click', () => onRoom?.(r.id));
    const tag = new CSS2DObject(el);
    const SPOT = { leisure: -4, courtyard: 12.5, pantry: 13, lobby: 17.4 };
    const z = SPOT[r.id] ?? (r.level === 0 ? r.z1 + 0.55 : r.z2 - 0.7);
    tag.position.set((r.x1 + r.x2) / 2, r.level * LEVEL_H + 0.05, z);
    engine.scene.add(tag);
  }

  // Dừng vẽ khi tab ẩn, chạy lại khi hiện.
  function onVisibility() { if (document.hidden) engine.stop(); else engine.start(); }
  document.addEventListener('visibilitychange', onVisibility);
  if (!document.hidden) engine.start();

  // Agent mới lần đầu: đặt sẵn ở ghế bàn mình (khỏi dồn cả đội ở cửa khi mở trang).
  function rowsFor(agents) {
    const rows = [];
    for (const a of agents) {
      if (spawned.has(a.name)) continue;
      const desk = a.deskIndex != null ? deskByIndex(a.deskIndex) : null;
      if (!desk) continue;
      const seat = deskSeatWorld(desk);
      rows.push({ avatarId: `agent:${a.name}`, name: a.name, division: a.division, kind: 'agent', x: seat.x, z: seat.z,
        level: desk.level, activity: 'idle', facing: seat.facing, spawned: true, anchored: false, updatedAt: new Date().toISOString() });
    }
    return rows;
  }

  let meetingHold = null, lastState = null;
  const arrived = (ids) => ids.every((id) => { const av = engine.byName.get(id); return !av || (av.activity === 'meeting' && av.walking < 0.5); });
  function applyMeeting(meeting) {
    const h = holdMeeting(meetingHold, meeting, performance.now(), arrived);
    meetingHold = h.hold;
    const mKey = h.meeting ? h.meeting.participants.join(',') : '';
    if (mKey !== lastMeetingKey) { lastMeetingKey = mKey; engine.setMeeting(h.meeting); }
  }
  setInterval(() => { if (meetingHold && lastState) applyMeeting(worldFromState(lastState).meeting); }, 1000);

  function update(state) {
    lastState = state;
    const w = worldFromState(state);
    const first = spawned.size === 0;
    engine.syncAvatars(first ? rowsFor(w.agents) : [], w.agents);
    spawned = new Set(w.agents.map((a) => a.name));
    engine.setWork(w.work);
    applyMeeting(w.meeting);
    for (const a of w.agents) {
      const icon = w.icons[a.name];
      const key = icon ? `${icon.kind}:${icon.text}` : '';
      if (lastIcons[a.name] !== key) engine.setIcon(a.name, icon?.text ?? '', icon?.kind ?? '');
      lastIcons[a.name] = key;
      const av = engine.byName.get(a.name);
      if (av) {
        const el = av.label.element;
        el.dataset.ost = a.officeStatus;
        el.style.setProperty('--st', statusInfo(a.officeStatus).color);
        el.classList.toggle('sel', a.name === selected);
      }
    }
  }

  function select(id) {
    selected = id;
    for (const [name, av] of engine.byName) av.label.element.classList.toggle('sel', name === id);
  }

  // Bàn giao giữa hai agent: bong bóng ngắn trên đầu người gửi.
  function sendEnvelope(from, to) {
    const target = engine.byName.get(to)?.data.displayName ?? to;
    engine.say(from, `✉ → ${target}`, 4000);
  }

  return { update, select, sendEnvelope, resize, frameAll, engine };
}
