// Cảnh 3D: sàn, bàn, nhân vật, vòng trạng thái, phong bì bay. Chỉ chạy trong trình duyệt.
import * as THREE from '../vendor/three.module.js';
import { layoutDesks, floorSize } from './layout.mjs';
import { statusInfo } from './status.mjs';

// Vừa chữ vào khung: giảm cỡ chữ cho đến khi vừa; vẫn dài quá thì cắt và thêm "…".
function fitText(g, text, font, maxW, size, minSize) {
  let px = size;
  for (; px > minSize; px -= 2) { g.font = font(px); if (g.measureText(text).width <= maxW) return { text, px }; }
  g.font = font(minSize);
  let t = text;
  while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return { text: t === text ? t : t.trimEnd() + '…', px: minSize };
}

function labelSprite(text, sub) {
  const W = 640, H = 128, PAD = 28;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(15,23,42,.82)';
  g.beginPath(); g.roundRect(4, 4, W - 8, H - 8, 24); g.fill();
  g.textAlign = 'center';
  const maxW = W - PAD * 2;
  const name = fitText(g, text, (px) => `bold ${px}px "Segoe UI", sans-serif`, maxW, 46, 26);
  g.fillStyle = '#fff'; g.font = `bold ${name.px}px "Segoe UI", sans-serif`;
  g.fillText(name.text, W / 2, 58);
  const sb = fitText(g, sub ?? '', (px) => `${px}px "Segoe UI", sans-serif`, maxW, 30, 20);
  g.fillStyle = '#cbd5e1'; g.font = `${sb.px}px "Segoe UI", sans-serif`;
  g.fillText(sb.text, W / 2, 100);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(2.9, 0.58, 1);
  sp.renderOrder = 10;
  return sp;
}

export function createScene(canvas, { onSelect } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dfe5ee');
  scene.fog = new THREE.Fog('#dfe5ee', 28, 60);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
  scene.add(new THREE.HemisphereLight('#ffffff', '#9aa6b8', 1.5));
  const sun = new THREE.DirectionalLight('#ffffff', 1.6);
  sun.position.set(8, 16, 10);
  scene.add(sun);

  const world = new THREE.Group();
  scene.add(world);
  const actors = new Map(); // agent_id -> { group, ring, head, desk, base }
  const envelopes = [];
  let floorDims = { w: 12, d: 10 };
  const orbit = { yaw: 0.0, pitch: 0.95, dist: 22, target: new THREE.Vector3(0, 0, 0) };

  function placeCamera() {
    const { yaw, pitch, dist, target } = orbit;
    camera.position.set(
      target.x + dist * Math.sin(yaw) * Math.cos(pitch),
      target.y + dist * Math.sin(pitch),
      target.z + dist * Math.cos(yaw) * Math.cos(pitch));
    camera.lookAt(target);
  }

  // Khoảng cách camera vừa đủ để thấy cả bề rộng sàn (kể cả nhãn ở bàn rìa) theo tỉ lệ khung hình.
  let userZoomed = false;
  function fitDistance() {
    const halfW = floorDims.w / 2 + 2.2;
    const halfD = floorDims.d / 2 + 2;
    const tanV = Math.tan((camera.fov * Math.PI) / 360);
    const tanH = tanV * camera.aspect;
    return Math.max(10, (halfW / tanH) * 1.05, (halfD / tanV) * 0.9);
  }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!userZoomed) { orbit.dist = fitDistance(); placeCamera(); }
  }

  function clearWorld() {
    for (const o of [...world.children]) {
      world.remove(o);
      o.traverse((n) => { n.geometry?.dispose?.(); if (n.material) { n.material.map?.dispose?.(); n.material.dispose?.(); } });
    }
    actors.clear();
  }

  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

  function buildDesk(d) {
    const g = new THREE.Group();
    g.position.set(d.x, 0, d.z);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 1.2), std('#c9a37a'));
    top.position.y = 0.85; g.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), std('#64748b'));
      leg.position.set(sx * 1, 0.42, sz * 0.5); g.add(leg);
    }
    const mon = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.06), std('#0f172a'));
    mon.position.set(0, 1.28, -0.3); g.add(mon);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.46), new THREE.MeshBasicMaterial({ color: d.color }));
    screen.position.set(0, 1.28, -0.265); g.add(screen);
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 0.6), std('#334155'));
    chair.position.set(0, 0.5, 1.1); g.add(chair);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.08), std('#334155'));
    back.position.set(0, 0.85, 1.4); g.add(back);

    const person = new THREE.Group();
    person.position.set(0, 0, 1.05);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.8, 20), std(d.color));
    body.position.y = 0.95; person.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 20, 16), std('#f2d3b3'));
    head.position.y = 1.62; person.add(head);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 32), new THREE.MeshBasicMaterial({ color: '#94a3b8' }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1.98; person.add(ring);
    g.add(person);

    const label = labelSprite(d.display_name, d.title || d.department);
    label.position.set(0, 3.3 + (d.desk % 2 ? 0.65 : 0), 1.4);
    g.add(label);
    for (const m of [body, head, top]) m.userData.agent_id = d.agent_id;
    world.add(g);
    actors.set(d.agent_id, { group: g, person, ring, head, body, d, status: 'offline', phase: Math.random() * 6 });
  }

  function setRoster(roster) {
    clearWorld();
    const desks = layoutDesks(roster);
    floorDims = floorSize(desks);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(floorDims.w + 2, 0.2, floorDims.d + 2), std('#eef1f6'));
    floor.position.y = -0.1; world.add(floor);
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(floorDims.w, floorDims.d), std('#cdd6e4'));
    rug.rotation.x = -Math.PI / 2; rug.position.y = 0.005; world.add(rug);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(floorDims.w + 2, 4, 0.2), std('#f8fafc'));
    wall.position.set(0, 2, -(floorDims.d / 2 + 1)); world.add(wall);
    for (const d of desks) buildDesk(d);
    userZoomed = false;
    orbit.dist = fitDistance();
    placeCamera();
  }

  function setStatus(agentId, status) {
    const a = actors.get(agentId);
    if (!a) return;
    a.status = status;
    a.ring.material.color.set(statusInfo(status).color);
  }

  function sendEnvelope(fromId, toId) {
    const a = actors.get(fromId), b = actors.get(toId);
    if (!a || !b) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.34), new THREE.MeshBasicMaterial({ color: '#fde68a' }));
    mesh.add(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: '#b45309' })));
    mesh.position.copy(a.group.position); mesh.position.y = 2.2;
    scene.add(mesh);
    envelopes.push({ mesh, from: a.group.position.clone(), to: b.group.position.clone(), t: 0 });
  }

  let selected = null;
  function select(agentId) {
    selected = agentId;
    for (const [id, a] of actors) a.body.scale.setScalar(id === agentId ? 1.18 : 1);
  }

  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
    orbit.yaw -= dx * 0.005;
    orbit.pitch = Math.min(1.4, Math.max(0.3, orbit.pitch + dy * 0.004));
    drag.x = e.clientX; drag.y = e.clientY;
    placeCamera();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag && !drag.moved) {
      const r = canvas.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(world.children, true).find((h) => h.object.userData.agent_id);
      const id = hit?.object.userData.agent_id ?? null;
      select(id); onSelect?.(id);
    }
    drag = null;
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    userZoomed = true;
    orbit.dist = Math.min(50, Math.max(8, orbit.dist * (1 + Math.sign(e.deltaY) * 0.08)));
    placeCamera();
  }, { passive: false });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const a of actors.values()) {
      a.phase += dt;
      const s = a.status;
      a.person.position.x = s === 'error' ? Math.sin(a.phase * 40) * 0.04 : 0;
      a.head.position.y = 1.62 + (s === 'working' || s === 'qa_review' ? Math.abs(Math.sin(a.phase * 6)) * 0.05 : 0);
      const pulse = s === 'waiting_approval' || s === 'blocked' || s === 'rate_limited';
      a.ring.scale.setScalar(pulse ? 1 + Math.sin(a.phase * 5) * 0.15 : 1);
      a.ring.position.y = 1.98 + (s === 'done' ? Math.sin(a.phase * 3) * 0.06 : 0);
      a.person.scale.y = s === 'offline' ? 0.9 : 1;
    }
    for (let i = envelopes.length - 1; i >= 0; i--) {
      const e = envelopes[i];
      e.t += dt / 1.6;
      if (e.t >= 1) { scene.remove(e.mesh); envelopes.splice(i, 1); continue; }
      e.mesh.position.lerpVectors(e.from, e.to, e.t);
      e.mesh.position.y = 2.2 + Math.sin(e.t * Math.PI) * 1.6;
      e.mesh.rotation.y += dt * 4;
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize);
  resize(); placeCamera();
  requestAnimationFrame(frame);

  return { setRoster, setStatus, sendEnvelope, select, get selected() { return selected; }, deskCount: () => actors.size };
}
