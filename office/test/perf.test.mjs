// Hiệu năng văn phòng 3D (sau L6): gộp mesh tĩnh, màn hình dạng instance, ít đèn điểm, tên phòng ban đúng.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as THREE from '../vendor/three.module.js';
import { batchStatic, materialKey, instanceMonitors } from '../js/engine/batch.js';
import { departmentLabel, DEPARTMENT_NAMES } from '../js/panels.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
const box = (mat, x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat); m.position.set(x, 0.5, 0); return m; };
const meshes = (g) => { const out = []; g.traverse((o) => { if (o.isMesh) out.push(o); }); return out; };

test('materialKey: giống hệt thì cùng khóa, khác màu/kết cấu thì khác; omitColor bỏ qua màu', () => {
  assert.equal(materialKey(std(0xff0000)), materialKey(std(0xff0000)));
  assert.notEqual(materialKey(std(0xff0000)), materialKey(std(0x00ff00)));
  assert.equal(materialKey(std(0xff0000), true), materialKey(std(0x00ff00), true));
  assert.notEqual(materialKey(std(0xff0000, { emissive: 0x111111 })), materialKey(std(0xff0000)));
  const t = new THREE.Texture();
  assert.notEqual(materialKey(std(0xffffff, { map: t })), materialKey(std(0xffffff)));
});

test('batchStatic: gộp mesh tĩnh, giữ vật động, giữ nguyên vị trí và màu', () => {
  const group = new THREE.Group();
  group.position.set(5, 0, 0);
  for (let i = 0; i < 10; i++) group.add(box(std(i % 2 ? 0xff0000 : 0x0000ff), i * 2));
  const moving = box(std(0xff0000), 40);
  const picked = box(std(0xff0000), 44);
  picked.userData = { kind: 'monitor' };
  const hidden = box(std(0xff0000), 48);
  hidden.visible = false;
  group.add(moving, picked, hidden);
  const before = new THREE.Box3().setFromObject(group);
  const info = batchStatic(group, [moving]);
  const after = meshes(group);
  assert.ok(after.includes(moving) && after.includes(picked) && after.includes(hidden), 'vật động, vật bấm chọn, vật ẩn giữ nguyên');
  const batches = after.filter((m) => m.name === 'static-batch');
  assert.equal(batches.length, 1, 'hai màu cùng loại vật liệu thành một khối có màu đỉnh');
  assert.equal(info.merged, 10);
  assert.ok(batches[0].material.vertexColors);
  const colors = batches[0].geometry.attributes.color;
  const seen = new Set();
  for (let i = 0; i < colors.count; i++) seen.add(`${colors.getX(i).toFixed(3)},${colors.getZ(i).toFixed(3)}`);
  assert.equal(seen.size, 2, 'giữ đúng hai màu');
  const box2 = new THREE.Box3().setFromObject(group);
  assert.ok(box2.min.distanceTo(before.min) < 1e-6 && box2.max.distanceTo(before.max) < 1e-6, 'khung bao không đổi');
});

test('batchStatic: vật liệu bị đổi lúc chạy (dùng chung với vật động) không bị gộp vào bản khác', () => {
  const group = new THREE.Group();
  const live = std(0x00ff00);
  const moving = box(live, 0);
  const twin = box(std(0x00ff00), 2); // giống hệt vật liệu live nhưng là bản riêng
  const other = box(std(0x00ff00), 4);
  group.add(moving, twin, other);
  batchStatic(group, [moving]);
  assert.equal(moving.material, live);
  const batch = meshes(group).find((m) => m.name === 'static-batch');
  assert.ok(batch && batch.material !== live);
});

test('batchStatic: nhóm lồng nhau và tỉ lệ âm vẫn đúng hướng mặt', () => {
  const group = new THREE.Group();
  const inner = new THREE.Group();
  inner.position.set(0, 3, 0);
  inner.scale.set(-1, 1, 1);
  inner.add(box(std(0xffffff), 1), box(std(0xffffff), 3));
  group.add(inner);
  const before = new THREE.Box3().setFromObject(group);
  batchStatic(group);
  const after = new THREE.Box3().setFromObject(group);
  assert.ok(after.min.distanceTo(before.min) < 1e-6 && after.max.distanceTo(before.max) < 1e-6);
  assert.equal(group.children.length, 1, 'nhóm rỗng còn lại bị bỏ');
  const g = group.children[0].geometry;
  // Pháp tuyến mặt (từ thứ tự đỉnh) phải cùng chiều pháp tuyến lưu sẵn.
  const p = g.attributes.position, n = g.attributes.normal, idx = g.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(p, idx.getX(i)); b.fromBufferAttribute(p, idx.getX(i + 1)); c.fromBufferAttribute(p, idx.getX(i + 2));
    const face = b.sub(a).cross(c.sub(a));
    nn.fromBufferAttribute(n, idx.getX(i));
    assert.ok(face.dot(nn) > 0);
  }
});

test('instanceMonitors: một InstancedMesh, độ sáng từng bàn, bấm ra đúng bàn', () => {
  const group = new THREE.Group();
  const monitors = [];
  for (const i of [0, 2, 5]) {
    const m = box(std(0x24343c, { emissive: 0x1d3b4a, emissiveIntensity: 0.55 }), i);
    group.add(m);
    monitors[i] = m;
  }
  const bank = instanceMonitors(group, monitors);
  assert.equal(meshes(group).length, 1);
  assert.equal(bank.mesh.count, 3);
  assert.equal(bank.get(5), Math.fround(0.55));
  bank.set(5, 1.9);
  assert.equal(bank.get(5), Math.fround(1.9));
  assert.ok(bank.has(2) && !bank.has(1));
  assert.equal(bank.deskAt(1), 2);
});

test('cảnh: chỉ còn ít đèn điểm và không dùng transmission (vẽ lại cả cảnh mỗi khung)', () => {
  const build = readFileSync(join(here, '../js/engine/build.js'), 'utf8');
  const mats = readFileSync(join(here, '../js/engine/materials.js'), 'utf8');
  assert.ok((build.match(/new THREE\.PointLight\(/g) ?? []).length <= 2);
  assert.ok(!/transmission\s*:/.test(build + mats));
});

test('tên phòng ban ở KPI/Kanban đúng name trong company/departments', () => {
  const dir = join(root, 'company/departments');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    assert.equal(DEPARTMENT_NAMES[d.id], d.name, d.id);
    assert.equal(departmentLabel(d.id), d.name);
  }
  assert.equal(departmentLabel('qa'), 'QA và Bảo mật');
});
